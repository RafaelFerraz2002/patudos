import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { COMMON_ERROR_CODES, MEDIA_ERROR_CODES } from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
import { type Prisma } from '../generated/prisma/client.js';
import { photoObjectKeys, toPhotoDto } from '../media/photo.mapper.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ErasureGeoRepository } from './erasure.geo.repository.js';
import { ExportGeoRepository } from './export.geo.repository.js';
import {
  type PrivateUserDto,
  type PublicUserDto,
  type UpdateMeDto,
} from './dto/user.dto.js';

const publicSelect = {
  id: true,
  displayName: true,
  createdAt: true,
  avatarPhoto: { select: { id: true, status: true, variants: true } },
} satisfies Prisma.UserSelect;

type UserWithAvatar = Prisma.UserGetPayload<{ include: { avatarPhoto: true } }>;
type PublicUserRow = Prisma.UserGetPayload<{ select: typeof publicSelect }>;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  /** Include needed by toPrivateDto. */
  readonly privateInclude = { avatarPhoto: true } satisfies Prisma.UserInclude;
  /** Select needed by toPublicDto (embed in other DTOs, e.g. animal.owner). */
  readonly publicSelect = publicSelect;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly exportGeo: ExportGeoRepository,
    private readonly erasureGeo: ErasureGeoRepository,
  ) {}

  toPublicDto(user: PublicUserRow): PublicUserDto {
    return {
      id: user.id,
      displayName: user.displayName,
      avatar: user.avatarPhoto
        ? toPhotoDto(user.avatarPhoto, this.storage)
        : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  toPrivateDto(user: UserWithAvatar): PrivateUserDto {
    return {
      ...this.toPublicDto(user),
      email: user.email,
      phone: user.phone,
      locale: user.locale as PrivateUserDto['locale'],
      role: user.role,
    };
  }

  async getPrivate(userId: string): Promise<PrivateUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: this.privateInclude,
    });
    if (!user)
      throw new AppError(
        COMMON_ERROR_CODES.NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'User not found',
      );
    return this.toPrivateDto(user);
  }

  async updateMe(userId: string, dto: UpdateMeDto): Promise<PrivateUserDto> {
    if (dto.avatarPhotoId) {
      const photo = await this.prisma.photo.findFirst({
        where: { id: dto.avatarPhotoId, ownerId: userId },
        select: { status: true },
      });
      if (!photo)
        throw new AppError(
          MEDIA_ERROR_CODES.PHOTO_NOT_FOUND,
          HttpStatus.NOT_FOUND,
          'Photo not found',
        );
      if (photo.status !== 'READY') {
        throw new AppError(
          MEDIA_ERROR_CODES.PHOTO_NOT_READY,
          HttpStatus.UNPROCESSABLE_ENTITY,
          'Photo not processed yet',
        );
      }
    }
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        displayName: dto.displayName,
        phone: dto.phone,
        locale: dto.locale,
        avatarPhotoId: dto.avatarPhotoId,
      },
      include: this.privateInclude,
    });
    return this.toPrivateDto(user);
  }

  /**
   * GDPR erasure: the user row goes away with everything hanging off it (cascades),
   * then the photo objects are removed from storage. Conversations they own go with them;
   * in conversations they joined, their messages are erased and the owner keeps the
   * conversation with a deleted counterpart (`otherUserId` set null) — PLAN §2. Their
   * sightings and collar-QR finds stay for the animal owner, anonymised (decision 45).
   */
  async deleteAccount(userId: string): Promise<void> {
    const photos = await this.prisma.photo.findMany({
      where: { ownerId: userId },
      select: { variants: true, incomingKey: true },
    });
    await this.prisma.$transaction([
      this.prisma.message.deleteMany({ where: { senderId: userId } }),
      // Recipients' MESSAGE notifications carry the sender's name and a message preview.
      this.prisma.$executeRaw`
        DELETE FROM "Notification"
        WHERE type = 'MESSAGE' AND payload->>'fromUserId' = ${userId}`,
      ...this.erasureGeo.anonymizeLeftovers(userId),
      this.prisma.user.delete({ where: { id: userId } }),
    ]);

    const keys = photos.map(photoObjectKeys);
    const publicKeys = keys.flatMap((k) => k.public);
    const incomingKeys = keys.flatMap((k) => k.incoming);
    try {
      if (publicKeys.length)
        await this.storage.deleteObjects('public', publicKeys);
      if (incomingKeys.length)
        await this.storage.deleteObjects('incoming', incomingKeys);
    } catch (err) {
      // The account is already gone; log so the objects can be cleaned up by hand.
      this.logger.error(
        `orphaned objects after deleting user ${userId}: ${[...publicKeys, ...incomingKeys].join(',')} — ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  /** GDPR portability: every personal data point we hold, as plain JSON. */
  async exportData(userId: string): Promise<Record<string, unknown>> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        avatarPhoto: true,
        photos: true,
        animals: {
          include: {
            breed: true,
            photos: { include: { photo: true }, orderBy: { position: 'asc' } },
          },
        },
        identities: { select: { provider: true, createdAt: true } },
      },
    });
    const [
      alerts,
      foundReports,
      sightings,
      conversations,
      notifications,
      alertZone,
      devices,
      qrScans,
      points,
      posts,
      comments,
      likes,
      follows,
      blocks,
      reports,
    ] = await Promise.all([
      this.prisma.lostAlert.findMany({
        where: { ownerId: userId },
        orderBy: { createdAt: 'asc' },
        include: {
          photos: { select: { photoId: true }, orderBy: { position: 'asc' } },
          sightings: { orderBy: { createdAt: 'asc' } },
        },
      }),
      this.prisma.foundReport.findMany({
        where: { reporterId: userId },
        orderBy: { createdAt: 'asc' },
        include: {
          photos: { select: { photoId: true }, orderBy: { position: 'asc' } },
        },
      }),
      this.prisma.sighting.findMany({
        where: { reporterId: userId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.conversation.findMany({
        where: { OR: [{ ownerId: userId }, { otherUserId: userId }] },
        orderBy: { createdAt: 'asc' },
        include: {
          // Only the user's own messages: the counterpart's are their personal data.
          messages: {
            where: { senderId: userId },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          },
        },
      }),
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.alertZone.findUnique({ where: { userId } }),
      this.prisma.device.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      }),
      // Finds on the user's animals and finds the user sent (collar QR).
      this.prisma.qrScan.findMany({
        where: { OR: [{ animal: { ownerId: userId } }, { scannerId: userId }] },
        orderBy: { createdAt: 'asc' },
      }),
      this.exportGeo.readForUser(userId),
      this.prisma.post.findMany({
        where: { authorId: userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          animals: { select: { animalId: true } },
          photos: { include: { photo: true }, orderBy: { position: 'asc' } },
        },
      }),
      this.prisma.comment.findMany({
        where: { authorId: userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.like.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'asc' }, { postId: 'asc' }],
      }),
      this.prisma.follow.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'asc' }, { animalId: 'asc' }],
      }),
      // Only blocks the user made: being blocked by someone is that person's data.
      this.prisma.block.findMany({
        where: { blockerId: userId },
        orderBy: [{ createdAt: 'asc' }, { blockedId: 'asc' }],
      }),
      this.prisma.report.findMany({
        where: { reporterId: userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const photoUrls = (p: { id: string; status: string; variants: unknown }) =>
      toPhotoDto(p as never, this.storage);
    return {
      exportedAt: new Date().toISOString(),
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        phone: user.phone,
        locale: user.locale,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        avatar: user.avatarPhoto ? photoUrls(user.avatarPhoto) : null,
        linkedAccounts: user.identities,
      },
      animals: user.animals.map((a) => ({
        id: a.id,
        name: a.name,
        species: a.species,
        breed: a.breed?.namePt ?? null,
        sex: a.sex,
        birthDate: a.birthDate,
        birthPrecision: a.birthPrecision,
        size: a.size,
        colors: a.colors,
        distinctiveMarks: a.distinctiveMarks,
        neutered: a.neutered,
        microchip: a.microchip,
        publicSlug: a.publicSlug,
        createdAt: a.createdAt,
        photos: a.photos.map((ap) => photoUrls(ap.photo)).filter(Boolean),
      })),
      photos: user.photos.map((p) => ({
        id: p.id,
        status: p.status,
        createdAt: p.createdAt,
        urls: photoUrls(p),
      })),
      alerts: alerts.map((a) => ({
        id: a.id,
        animalId: a.animalId,
        publicSlug: a.publicSlug,
        status: a.status,
        lastSeenAt: a.lastSeenAt,
        lastSeenLocation: points.alerts.get(a.id) ?? null,
        description: a.description,
        rewardCents: a.rewardCents,
        photoIds: a.photos.map((p) => p.photoId),
        resolvedAt: a.resolvedAt,
        createdAt: a.createdAt,
        // Reports others made about the user's animal (no reporter identity or contact).
        sightings: a.sightings.map((s) => ({
          id: s.id,
          kind: s.kind,
          seenAt: s.seenAt,
          note: s.note,
          createdAt: s.createdAt,
        })),
      })),
      foundReports: foundReports.map((r) => ({
        id: r.id,
        status: r.status,
        species: r.species,
        size: r.size,
        colors: r.colors,
        sex: r.sex,
        custody: r.custody,
        note: r.note,
        location: points.foundReports.get(r.id) ?? null,
        foundAt: r.foundAt,
        photoIds: r.photos.map((p) => p.photoId),
        resolvedAt: r.resolvedAt,
        createdAt: r.createdAt,
      })),
      sightings: sightings.map((s) => ({
        id: s.id,
        alertId: s.alertId,
        kind: s.kind,
        seenAt: s.seenAt,
        location: points.sightings.get(s.id) ?? null,
        note: s.note,
        photoId: s.photoId,
        contactPhone: s.contactPhone,
        createdAt: s.createdAt,
      })),
      conversations: conversations.map((c) => {
        const isOwner = c.ownerId === userId;
        return {
          id: c.id,
          role: isOwner ? 'OWNER' : 'OTHER',
          contextType: c.contextType,
          contextId: c.contextId,
          sharesPhone: isOwner ? c.ownerSharesPhone : c.otherSharesPhone,
          sharesEmail: isOwner ? c.ownerSharesEmail : c.otherSharesEmail,
          createdAt: c.createdAt,
          messages: c.messages.map((m) => ({
            id: m.id,
            body: m.body,
            createdAt: m.createdAt,
          })),
        };
      }),
      qrScans: qrScans.map((q) =>
        q.scannerId === userId
          ? {
              id: q.id,
              role: 'SCANNER',
              animalId: q.animalId,
              message: q.message,
              contactPhone: q.contactPhone,
              location: points.qrScans.get(q.id) ?? null,
              createdAt: q.createdAt,
            }
          : // Finds others sent about the user's animal (no scanner identity or contact).
            {
              id: q.id,
              role: 'OWNER',
              animalId: q.animalId,
              message: q.message,
              sightingId: q.sightingId,
              createdAt: q.createdAt,
            },
      ),
      posts: posts.map((p) => ({
        id: p.id,
        type: p.type,
        caption: p.caption,
        visibility: p.visibility,
        animalIds: p.animals.map((a) => a.animalId),
        photos: p.photos.map((pp) => photoUrls(pp.photo)).filter(Boolean),
        alertId: p.alertId,
        location: points.posts.get(p.id) ?? null,
        hiddenAt: p.hiddenAt,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
      comments: comments.map((c) => ({
        id: c.id,
        postId: c.postId,
        body: c.body,
        hiddenAt: c.hiddenAt,
        createdAt: c.createdAt,
      })),
      likes: likes.map((l) => ({ postId: l.postId, createdAt: l.createdAt })),
      follows: follows.map((f) => ({
        animalId: f.animalId,
        createdAt: f.createdAt,
      })),
      blocks: blocks.map((b) => ({
        blockedUserId: b.blockedId,
        createdAt: b.createdAt,
      })),
      // Reports the user made (the moderator's identity and note stay out).
      reports: reports.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        reason: r.reason,
        details: r.details,
        status: r.status,
        reviewedAt: r.reviewedAt,
        createdAt: r.createdAt,
      })),
      notifications: notifications.map((n) => exportNotification(n)),
      alertZone: alertZone
        ? {
            location: points.alertZone,
            radiusM: alertZone.radiusM,
            enabled: alertZone.enabled,
            updatedAt: alertZone.updatedAt,
          }
        : null,
      devices: devices.map((d) => ({
        expoPushToken: d.expoPushToken,
        platform: d.platform,
        lastSeenAt: d.lastSeenAt,
        createdAt: d.createdAt,
      })),
    };
  }
}

/**
 * One inbox entry for the export. MESSAGE notifications carry the sender's name and the
 * first characters of their message — that is the other person's data (their messages are
 * left out of the conversations too), so only the conversation id stays.
 */
function exportNotification(n: {
  id: string;
  type: string;
  payload: unknown;
  readAt: Date | null;
  createdAt: Date;
}): Record<string, unknown> {
  if (n.type === 'MESSAGE') {
    const payload = (n.payload ?? {}) as { conversationId?: unknown };
    return {
      id: n.id,
      type: n.type,
      conversationId:
        typeof payload.conversationId === 'string'
          ? payload.conversationId
          : null,
      readAt: n.readAt,
      createdAt: n.createdAt,
    };
  }
  return {
    id: n.id,
    type: n.type,
    payload: n.payload,
    readAt: n.readAt,
    createdAt: n.createdAt,
  };
}

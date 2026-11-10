import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type AuthMethod,
  COMMON_ERROR_CODES,
  MEDIA_ERROR_CODES,
} from '@patudos/shared';
import { dbDateToIso } from '../common/calendar.js';
import { AppError } from '../common/errors/app-error.js';
import { type Prisma } from '../generated/prisma/client.js';
import { photoObjectKeys, toPhotoDto } from '../media/photo.mapper.js';
import { toOrgRef } from '../organizations/org-visibility.js';
import { PhotoCleanupService } from '../media/photo-cleanup.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ErasureGeoRepository } from './erasure.geo.repository.js';
import { ExportGeoRepository } from './export.geo.repository.js';
import {
  type PrivateUserDto,
  type PublicUserDto,
  type UpdateMeDto,
} from './dto/user.dto.js';

const photoSelect = { id: true, status: true, variants: true } as const;
/**
 * What `toPublicDto` needs. `status` and the organization decide whether the user is a public
 * organization (org-visibility.ts), whose name and logo then replace the personal ones.
 */
const publicSelect = {
  id: true,
  displayName: true,
  createdAt: true,
  status: true,
  avatarPhoto: { select: photoSelect },
  organization: {
    select: {
      publicSlug: true,
      kind: true,
      name: true,
      verificationStatus: true,
      // When the organization was requested: heldAt only for reports filed since (found.mapper).
      createdAt: true,
      logoPhoto: { select: photoSelect },
    },
  },
} satisfies Prisma.UserSelect;

const privateInclude = {
  avatarPhoto: true,
  organization: { select: publicSelect.organization.select },
  // Only the provider: the Google `sub` never leaves the export (decision 245).
  identities: { select: { provider: true } },
} satisfies Prisma.UserInclude;

type PrivateUserRow = Prisma.UserGetPayload<{
  include: typeof privateInclude;
}>;
export type PublicUserRow = Prisma.UserGetPayload<{
  select: typeof publicSelect;
}>;

/**
 * How the account signs in (decision 244): PASSWORD when it has a hash (null = Google only,
 * decision 242), GOOGLE when a Google identity is linked. The app's delete-account screen
 * picks its confirmation from this.
 */
function authMethodsOf(user: {
  passwordHash: string | null;
  identities: { provider: string }[];
}): AuthMethod[] {
  const methods: AuthMethod[] = [];
  if (user.passwordHash !== null) methods.push('PASSWORD');
  if (user.identities.some((i) => i.provider === 'GOOGLE'))
    methods.push('GOOGLE');
  return methods;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  /** Include needed by toPrivateDto. */
  readonly privateInclude = privateInclude;
  /** Select needed by toPublicDto (embed in other DTOs, e.g. animal.owner). */
  readonly publicSelect = publicSelect;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly exportGeo: ExportGeoRepository,
    private readonly erasureGeo: ErasureGeoRepository,
    private readonly photoCleanup: PhotoCleanupService,
  ) {}

  /**
   * A public organization (decision 69) is shown with its name and logo (the account avatar
   * when it has none) and the `org` badge ref; everyone else with their personal profile.
   */
  toPublicDto(user: PublicUserRow): PublicUserDto {
    const org = toOrgRef(user.organization, user.status);
    const logo =
      org && user.organization?.logoPhoto
        ? toPhotoDto(user.organization.logoPhoto, this.storage)
        : null;
    return {
      id: user.id,
      displayName: org ? org.name : user.displayName,
      avatar:
        logo ??
        (user.avatarPhoto ? toPhotoDto(user.avatarPhoto, this.storage) : null),
      createdAt: user.createdAt.toISOString(),
      org,
    };
  }

  /** `GET /me`: always the personal name and avatar; `org` tells the app it is verified. */
  toPrivateDto(user: PrivateUserRow): PrivateUserDto {
    return {
      id: user.id,
      displayName: user.displayName,
      avatar: user.avatarPhoto
        ? toPhotoDto(user.avatarPhoto, this.storage)
        : null,
      createdAt: user.createdAt.toISOString(),
      org: toOrgRef(user.organization, user.status),
      email: user.email,
      phone: user.phone,
      locale: user.locale as PrivateUserDto['locale'],
      role: user.role,
      accountType: user.accountType,
      healthReminders: user.healthReminders,
      authMethods: authMethodsOf(user),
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
    const previousAvatarId =
      dto.avatarPhotoId === undefined
        ? null
        : ((
            await this.prisma.user.findUnique({
              where: { id: userId },
              select: { avatarPhotoId: true },
            })
          )?.avatarPhotoId ?? null);
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        displayName: dto.displayName,
        phone: dto.phone,
        locale: dto.locale,
        avatarPhotoId: dto.avatarPhotoId,
        healthReminders: dto.healthReminders,
      },
      include: this.privateInclude,
    });
    if (previousAvatarId && previousAvatarId !== dto.avatarPhotoId)
      await this.photoCleanup.deleteIfUnreferenced([previousAvatarId]);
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
            healthEntries: {
              orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
            },
          },
        },
        // The `sub` is data we hold about the person (art. 15); no Google tokens are stored.
        identities: {
          select: { provider: true, subject: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        organization: true,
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
        accountType: user.accountType,
        healthReminders: user.healthReminders,
        termsAcceptedAt: user.termsAcceptedAt,
        termsVersion: user.termsVersion,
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
        // Health booklet, oldest first (the reminder marks are internal; decision 157).
        healthEntries: a.healthEntries.map((e) => ({
          id: e.id,
          type: e.type,
          date: dbDateToIso(e.date),
          title: e.title,
          weightKg: e.weightKg === null ? null : Number(e.weightKg.toFixed(2)),
          notes: e.notes,
          nextDueAt: e.nextDueAt ? dbDateToIso(e.nextDueAt) : null,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
        })),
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
      // Every field, NIF included, but not `verifiedById`: that identifies the admin.
      organization: user.organization
        ? {
            id: user.organization.id,
            kind: user.organization.kind,
            name: user.organization.name,
            publicSlug: user.organization.publicSlug,
            description: user.organization.description,
            addressText: user.organization.addressText,
            location: points.organization,
            phone: user.organization.phone,
            website: user.organization.website,
            contactEmail: user.organization.contactEmail,
            openingHours: user.organization.openingHours,
            logoPhotoId: user.organization.logoPhotoId,
            nif: user.organization.nif,
            verificationStatus: user.organization.verificationStatus,
            rejectionReason: user.organization.rejectionReason,
            submittedAt: user.organization.submittedAt,
            verifiedAt: user.organization.verifiedAt,
            createdAt: user.organization.createdAt,
            updatedAt: user.organization.updatedAt,
          }
        : null,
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

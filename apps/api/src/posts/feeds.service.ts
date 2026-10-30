import { Injectable } from '@nestjs/common';
import { type CursorPage } from '@patudos/shared';
import {
  type CursorQueryDto,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { type NearbyFeedQueryDto, type PostDto } from './dto/post.dto.js';
import { metresToWholeKm } from '../common/geo.js';
import { followedBy } from './post-visibility.js';
import { PostsGeoRepository } from './posts.geo.repository.js';
import { PostsService } from './posts.service.js';

@Injectable()
export class FeedsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blocks: BlocksService,
    private readonly posts: PostsService,
    private readonly geo: PostsGeoRepository,
  ) {}

  /**
   * "A seguir": non-hidden posts by non-hidden authors that tag an animal the viewer
   * follows, or that the viewer wrote. FOLLOWERS-only posts of followed animals pass
   * because the shared visibility rule already accepts them.
   */
  following(
    viewerId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<PostDto>> {
    return this.posts.page(viewerId, query, [
      { hiddenAt: null },
      {
        OR: [
          { authorId: viewerId },
          { animals: { some: { animal: followedBy(viewerId) } } },
        ],
      },
    ]);
  }

  /**
   * "Perto de ti": one raw query picks `limit + 1` ids (+ distance) inside the radius with
   * the keyset applied in SQL; the rows are then hydrated with Prisma in that order.
   */
  async nearby(
    viewerId: string | null,
    query: NearbyFeedQueryDto,
  ): Promise<CursorPage<PostDto>> {
    const hits = await this.geo.nearby({
      point: { lat: query.lat, lng: query.lng },
      radiusKm: query.radiusKm,
      hiddenUserIds: await this.blocks.hiddenUserIds(viewerId),
      cursor: decodeCursor(query.cursor),
      take: query.limit + 1,
    });
    if (hits.length === 0) return { items: [], nextCursor: null };

    const rows = await this.prisma.post.findMany({
      where: { id: { in: hits.map((h) => h.id) } },
      include: this.posts.include,
    });
    const rowById = new Map(rows.map((r) => [r.id, r]));
    const ordered = hits.flatMap((h) => {
      const row = rowById.get(h.id);
      return row ? [{ ...h, row }] : [];
    });
    const distances = new Map(
      ordered.map((h) => [h.id, metresToWholeKm(h.distanceM)]),
    );
    const dtos = await this.posts.toDtos(
      ordered.map((h) => h.row),
      viewerId,
      distances,
    );
    const dtoById = new Map(dtos.map((d) => [d.id, d]));
    return toPage(ordered, query.limit, (h) => dtoById.get(h.id)!);
  }
}

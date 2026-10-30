import { Injectable } from '@nestjs/common';
import { type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Account deletion, the part Prisma cannot express (geography columns). What the user left
 * in other people's records stays — the owner keeps "someone saw / had the animal" — but
 * without anything that identifies or locates them (PLAN §8, decision 45):
 * - Sightings (SEEN and HAVE_IT): note, contact phone and IP hash go; the exact point is
 *   replaced by the already-public fuzzed point.
 * - Collar QR finds: message, contact phone, IP hash and location go.
 * The reporter/scanner FK becomes null afterwards through `onDelete: SetNull`.
 */
@Injectable()
export class ErasureGeoRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Statements to run in the deletion transaction, before the user row goes. */
  anonymizeLeftovers(userId: string): Prisma.PrismaPromise<number>[] {
    return [
      this.prisma.$executeRaw`
        UPDATE "Sighting"
        SET note = NULL, "contactPhone" = NULL, "ipHash" = NULL, location = "publicLocation"
        WHERE "reporterId" = ${userId}::uuid`,
      this.prisma.$executeRaw`
        UPDATE "QrScan"
        SET message = NULL, "contactPhone" = NULL, "ipHash" = NULL, location = NULL
        WHERE "scannerId" = ${userId}::uuid`,
    ];
  }
}

import { type PublicAnimalDto } from '../animals/dto/animal.dto.js';
import { type LatLng } from '../common/geo.js';
import { type Prisma } from '../generated/prisma/client.js';
import { type UsersService } from '../users/users.service.js';
import { type PublicQrAnimalDto, type QrScanDto } from './dto/qr.dto.js';

/** Public web URL of a collar QR (what the QR encodes). */
export function qrWebUrl(webBaseUrl: string, token: string): string {
  return `${webBaseUrl.replace(/\/+$/, '')}/q/${token}`;
}

/** Deep link into the app for signed-in scanners. */
export function qrAppUrl(token: string): string {
  return `patudos://q/${token}`;
}

/** Only the fields the QR page may show (explicit, so new animal fields never leak). */
export function toPublicQrAnimalDto(
  animal: PublicAnimalDto,
): PublicQrAnimalDto {
  return {
    id: animal.id,
    name: animal.name,
    species: animal.species,
    breed: animal.breed,
    sex: animal.sex,
    size: animal.size,
    colors: animal.colors,
    distinctiveMarks: animal.distinctiveMarks,
    photos: animal.photos,
    owner: animal.owner,
  };
}

export function qrScanInclude(users: UsersService) {
  return {
    scanner: { select: users.publicSelect },
  } satisfies Prisma.QrScanInclude;
}

export type QrScanRow = Prisma.QrScanGetPayload<{
  include: ReturnType<typeof qrScanInclude>;
}>;

/** Owner view: exact location and contact phone. Never used for anyone else. */
export function toQrScanDto(
  row: QrScanRow,
  users: UsersService,
  location: LatLng | null,
): QrScanDto {
  return {
    id: row.id,
    animalId: row.animalId,
    scanner: row.scanner ? users.toPublicDto(row.scanner) : null,
    location,
    message: row.message,
    contactPhone: row.contactPhone,
    sightingId: row.sightingId,
    createdAt: row.createdAt.toISOString(),
  };
}

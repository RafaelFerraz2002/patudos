import { type LatLng } from '../common/geo.js';
import { type Prisma } from '../generated/prisma/client.js';
import { toPhotoDto } from '../media/photo.mapper.js';
import { type StorageService } from '../storage/storage.service.js';
import {
  type AdminOrganizationDto,
  type OwnOrganizationDto,
  type PublicOrganizationDto,
} from './dto/organization.dto.js';

/** Include every organization read uses (the user only feeds the admin DTO). */
export const orgInclude = {
  logoPhoto: true,
  user: {
    select: {
      id: true,
      displayName: true,
      email: true,
      status: true,
      createdAt: true,
    },
  },
} satisfies Prisma.OrganizationInclude;

export type OrgRow = Prisma.OrganizationGetPayload<{
  include: typeof orgInclude;
}>;

/** The fields anyone may see. Never the NIF, the user id or email, or the review state. */
export function toPublicOrgDto(
  row: OrgRow,
  location: LatLng,
  storage: StorageService,
): PublicOrganizationDto {
  return {
    id: row.id,
    publicSlug: row.publicSlug,
    kind: row.kind,
    name: row.name,
    description: row.description,
    addressText: row.addressText,
    location: { lat: location.lat, lng: location.lng },
    phone: row.phone,
    website: row.website,
    contactEmail: row.contactEmail,
    openingHours: row.openingHours,
    logo: row.logoPhoto ? toPhotoDto(row.logoPhoto, storage) : null,
    // Public rows are VERIFIED, which always sets verifiedAt; createdAt is only a fallback.
    verifiedAt: (row.verifiedAt ?? row.createdAt).toISOString(),
  };
}

/** Public web page of an organization (`/o/[slug]`). */
export function orgShareUrl(webBaseUrl: string, slug: string): string {
  return `${webBaseUrl.replace(/\/+$/, '')}/o/${slug}`;
}

export function toOwnOrgDto(
  row: OrgRow,
  location: LatLng,
  storage: StorageService,
  webBaseUrl: string,
): OwnOrganizationDto {
  return {
    ...toPublicOrgDto(row, location, storage),
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    nif: row.nif,
    verificationStatus: row.verificationStatus,
    rejectionReason: row.rejectionReason,
    submittedAt: row.submittedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    shareUrl: orgShareUrl(webBaseUrl, row.publicSlug),
  };
}

export function toAdminOrgDto(
  row: OrgRow,
  location: LatLng,
  storage: StorageService,
  webBaseUrl: string,
): AdminOrganizationDto {
  return {
    ...toOwnOrgDto(row, location, storage, webBaseUrl),
    requester: {
      id: row.user.id,
      displayName: row.user.displayName,
      email: row.user.email,
      status: row.user.status,
      createdAt: row.user.createdAt.toISOString(),
    },
    updatedAt: row.updatedAt.toISOString(),
  };
}

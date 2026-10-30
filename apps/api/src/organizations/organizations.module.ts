import { Module } from '@nestjs/common';
import { FoundModule } from '../found/found.module.js';
import { BlocksModule } from '../social/blocks.module.js';
import { AdminOrganizationsController } from './admin-organizations.controller.js';
import { MyOrganizationController } from './my-organization.controller.js';
import { OrganizationReviewService } from './organization-review.service.js';
import { OrganizationsController } from './organizations.controller.js';
import { OrganizationsGeoRepository } from './organizations.geo.repository.js';
import { OrganizationsService } from './organizations.service.js';
import { PublicOrganizationsController } from './public-organizations.controller.js';

/**
 * Organization accounts (shelters, associations, vets, municipal kennels): the request,
 * the admin review, and the public profile, nearby list and web page of verified ones.
 * The badge, the map layer and "Está em" read org-visibility.ts from their own modules.
 */
@Module({
  imports: [FoundModule, BlocksModule],
  controllers: [
    MyOrganizationController,
    OrganizationsController,
    PublicOrganizationsController,
    AdminOrganizationsController,
  ],
  providers: [
    OrganizationsService,
    OrganizationReviewService,
    OrganizationsGeoRepository,
  ],
  // GET /places/nearby merges public organizations with OSM places.
  exports: [OrganizationsService],
})
export class OrganizationsModule {}

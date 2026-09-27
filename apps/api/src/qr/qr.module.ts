import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { AnimalsModule } from '../animals/animals.module.js';
import { PdfModule } from '../pdf/pdf.module.js';
import { UsersModule } from '../users/users.module.js';
import { PublicQrController } from './public-qr.controller.js';
import { QrController } from './qr.controller.js';
import { QrGeoRepository } from './qr.geo.repository.js';
import { QrTagService } from './qr-tag.service.js';
import { QrService } from './qr.service.js';

/** Collar QR: the owner's tag and scans inbox, and the public page the QR opens. */
@Module({
  imports: [UsersModule, AnimalsModule, AlertsModule, PdfModule],
  controllers: [QrController, PublicQrController],
  providers: [QrService, QrGeoRepository, QrTagService],
})
export class QrModule {}

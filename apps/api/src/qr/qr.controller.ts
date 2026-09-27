import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { CursorQueryDto } from '../common/pagination/cursor.js';
import { QrInfoDto, QrScanPageDto } from './dto/qr.dto.js';
import { QrService } from './qr.service.js';

/** The token is a credential for the public page: never cache these responses. */
const NO_STORE = 'private, no-store';

/** The owner's collar QR. Anyone else (or an unknown id) gets 404 ANIMAL_NOT_FOUND. */
@ApiTags('qr')
@ApiBearerAuth()
@Controller('animals')
export class QrController {
  constructor(private readonly qr: QrService) {}

  @Get(':id/qr')
  @ApiOkResponse({ type: QrInfoDto })
  info(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.qr.info(user.id, id);
  }

  @Get(':id/qr.png')
  @ApiProduces('image/png')
  @ApiOkResponse({ description: '1024 px PNG of the QR (public page URL)' })
  async png(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    this.send(res, await this.qr.png(user.id, id), 'image/png');
  }

  @Get(':id/qr.pdf')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: '60 × 90 mm printable collar tag' })
  async pdf(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    this.send(res, await this.qr.pdf(user.id, id), 'application/pdf', {
      'Content-Disposition': 'inline; filename="patudos-qr.pdf"',
    });
  }

  @Post(':id/qr/regenerate')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: QrInfoDto,
    description: 'New token; the old URL is 404 from now on',
  })
  regenerate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.qr.regenerate(user.id, id);
  }

  @Get(':id/qr/scans')
  @ApiOkResponse({ type: QrScanPageDto })
  scans(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: CursorQueryDto,
  ) {
    return this.qr.scans(user.id, id, query);
  }

  private send(
    res: Response,
    body: Buffer,
    contentType: string,
    headers: Record<string, string> = {},
  ): void {
    res
      .status(HttpStatus.OK)
      .set({
        'Content-Type': contentType,
        'Content-Length': String(body.length),
        'Cache-Control': NO_STORE,
        ...headers,
      })
      .end(body);
  }
}

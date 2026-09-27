import {
  Body,
  Controller,
  Get,
  Header,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { type Request, type Response } from 'express';
import { type AuthUser, OptionalUser, Public } from '../common/auth/index.js';
import { clientIp } from '../common/client-ip.js';
import { PublicThrottle } from '../common/throttle.js';
import { type Env } from '../config/env.js';
import {
  PublicQrFoundDto,
  PublicQrPageDto,
  QrScanCreatedDto,
} from './dto/qr.dto.js';
import { QrService } from './qr.service.js';

/**
 * Endpoints behind the public page `/q/:token` the collar QR opens. Anonymous or signed in
 * (a signed-in scanner is recorded on the find). Not cached: a regenerated token must stop
 * working at once.
 */
@ApiTags('public')
@Public()
@Controller('public/qr')
export class PublicQrController {
  constructor(
    private readonly qr: QrService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    type: PublicQrPageDto,
    description:
      'Unknown/regenerated token or suspended owner: 404 QR_NOT_FOUND',
  })
  get(
    @Param('token') token: string,
    // Accepted so the route behaves like the POST; the page is the same for everyone.
    @OptionalUser() _viewer: AuthUser | null,
  ): Promise<PublicQrPageDto> {
    return this.qr.publicPage(token);
  }

  @Post(':token/found')
  @PublicThrottle()
  @ApiCreatedResponse({ type: QrScanCreatedDto })
  @ApiNoContentResponse({ description: 'Honeypot filled: ignored' })
  @ApiTooManyRequestsResponse({ description: 'Per-IP hourly limit' })
  async found(
    @Param('token') token: string,
    @Body() dto: PublicQrFoundDto,
    @OptionalUser() scanner: AuthUser | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<QrScanCreatedDto | undefined> {
    const created = await this.qr.found(
      token,
      dto,
      scanner?.id ?? null,
      clientIp(req, this.config.get('PROXY_SHARED_SECRET', { infer: true })),
    );
    if (!created) {
      res.status(HttpStatus.NO_CONTENT);
      return undefined;
    }
    res.status(HttpStatus.CREATED);
    return created;
  }
}

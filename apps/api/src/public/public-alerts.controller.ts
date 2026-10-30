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
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { type Request, type Response } from 'express';
import { Public } from '../common/auth/index.js';
import { resolveClientIp } from '../common/proxy-ip.js';
import { PublicThrottle } from '../common/throttle.js';
import { type Env } from '../config/env.js';
import {
  PublicAlertDto,
  PublicHaveItDto,
  PublicSightingCreatedDto,
  PublicSightingDto,
} from './dto/public.dto.js';
import { PublicService } from './public.service.js';

/** Shared pages can go viral: let the web server and any CDN reuse a read for a minute. */
const PUBLIC_CACHE = 'public, max-age=60';

/**
 * Endpoints behind the public web page `/a/:slug` (the Next.js server calls them).
 * Always anonymous: a bearer token, if any, is ignored.
 */
@ApiTags('public')
@Public()
@Controller('public/alerts')
export class PublicAlertsController {
  constructor(
    private readonly publicService: PublicService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get(':slug')
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOkResponse({
    type: PublicAlertDto,
    description: 'ACTIVE or FOUND alerts; anything else 404 ALERT_NOT_FOUND',
  })
  get(@Param('slug') slug: string): Promise<PublicAlertDto> {
    return this.publicService.getAlert(slug);
  }

  @Post(':slug/sightings')
  @PublicThrottle()
  @ApiCreatedResponse({ type: PublicSightingCreatedDto })
  @ApiNoContentResponse({ description: 'Honeypot filled: ignored' })
  @ApiTooManyRequestsResponse({ description: 'Per-IP hourly limit' })
  async sighting(
    @Param('slug') slug: string,
    @Body() dto: PublicSightingDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicSightingCreatedDto | undefined> {
    const created = await this.publicService.reportSighting(
      slug,
      dto,
      this.ip(req),
    );
    return this.createdOrIgnored(created, res);
  }

  @Post(':slug/have-it')
  @PublicThrottle()
  @ApiCreatedResponse({ type: PublicSightingCreatedDto })
  @ApiNoContentResponse({ description: 'Honeypot filled: ignored' })
  @ApiTooManyRequestsResponse({ description: 'Per-IP hourly limit' })
  async haveIt(
    @Param('slug') slug: string,
    @Body() dto: PublicHaveItDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicSightingCreatedDto | undefined> {
    const created = await this.publicService.reportHaveIt(
      slug,
      dto,
      this.ip(req),
    );
    return this.createdOrIgnored(created, res);
  }

  @Get(':slug/poster.pdf')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'A4 poster with QR (ACTIVE alerts only)' })
  async poster(
    @Param('slug') slug: string,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    const { pdf, slug: fileSlug } = await this.publicService.poster(slug);
    res
      .status(HttpStatus.OK)
      .set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="patudos-${fileSlug}.pdf"`,
        'Content-Length': String(pdf.length),
        'Cache-Control': PUBLIC_CACHE,
      })
      .end(pdf);
  }

  private ip(req: Request): string {
    return resolveClientIp(
      req,
      this.config.get('PROXY_SHARED_SECRET', { infer: true }),
    );
  }

  /** 201 with the id, or 204 without a body when the honeypot caught a bot. */
  private createdOrIgnored(
    created: PublicSightingCreatedDto | null,
    res: Response,
  ): PublicSightingCreatedDto | undefined {
    if (!created) {
      res.status(HttpStatus.NO_CONTENT);
      return undefined;
    }
    res.status(HttpStatus.CREATED);
    return created;
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import {
  type AuthUser,
  CurrentUser,
  OptionalUser,
  Public,
} from '../common/auth/index.js';
import { ApiIdempotencyKey, IdempotencyKey } from '../common/idempotency.js';
import { AlertsThrottle } from '../common/throttle.js';
import { AlertsService } from './alerts.service.js';
import {
  AlertDto,
  AlertPageDto,
  CreateAlertDto,
  MarkAlertFoundDto,
  MarkAlertFoundResponseDto,
  NearbyAlertsQueryDto,
  UpdateAlertDto,
} from './dto/alert.dto.js';

@ApiTags('alerts')
@ApiBearerAuth()
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Post()
  @AlertsThrottle()
  @ApiIdempotencyKey()
  @ApiCreatedResponse({ type: AlertDto })
  @ApiOkResponse({ type: AlertDto, description: 'Idempotent replay' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAlertDto,
    @IdempotencyKey() key: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AlertDto> {
    const { alert, created } = await this.alerts.create(user.id, dto, key);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return alert;
  }

  // Declared before ':id' so "nearby" is not taken for an id.
  @Get('nearby')
  @Public()
  @ApiOkResponse({
    type: AlertPageDto,
    description:
      'ACTIVE alerts within radiusKm of (lat, lng), newest first, with distanceKm',
  })
  nearby(
    @OptionalUser() viewer: AuthUser | null,
    @Query() query: NearbyAlertsQueryDto,
  ) {
    return this.alerts.listNearby(query, viewer?.id ?? null);
  }

  @Get(':id')
  @Public()
  @ApiOkResponse({ type: AlertDto, description: 'Resolved alerts: owner only' })
  get(@Param('id') id: string, @OptionalUser() viewer: AuthUser | null) {
    return this.alerts.get(id, viewer?.id ?? null);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AlertDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateAlertDto,
  ) {
    return this.alerts.update(user.id, id, dto);
  }

  @Post(':id/found')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MarkAlertFoundResponseDto })
  found(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: MarkAlertFoundDto,
  ) {
    return this.alerts.markFound(user.id, id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AlertDto })
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.alerts.cancel(user.id, id);
  }

  @Get(':id/poster.pdf')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'A4 poster with QR (owner only)' })
  async poster(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    const { pdf, slug } = await this.alerts.poster(user.id, id);
    res
      .status(HttpStatus.OK)
      .set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="patudos-${slug}.pdf"`,
        'Content-Length': String(pdf.length),
      })
      .end(pdf);
  }
}

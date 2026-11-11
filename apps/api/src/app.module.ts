import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { SentryModule } from '@sentry/nestjs/setup';
import { LoggerModule } from 'nestjs-pino';
import { AdminStatsModule } from './admin-stats/admin-stats.module.js';
import { AlertsModule } from './alerts/alerts.module.js';
import { AnimalsModule } from './animals/animals.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ChatModule } from './chat/chat.module.js';
import { FoundModule } from './found/found.module.js';
import { AppThrottlerGuard } from './common/app-throttler.guard.js';
import { JwtAuthGuard, RolesGuard } from './common/auth/index.js';
import { httpLoggerOptions } from './common/logging.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';
import { type Env, validateEnv } from './config/env.js';
import { HealthModule } from './health/health.module.js';
import { HealthBookletModule } from './health-booklet/health-booklet.module.js';
import { MailModule } from './mail/mail.module.js';
import { MapModule } from './map/map.module.js';
import { MediaModule } from './media/media.module.js';
import { PhotoCleanupModule } from './media/photo-cleanup.module.js';
import { ModerationModule } from './moderation/moderation.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { PlacesModule } from './places/places.module.js';
import { PostsModule } from './posts/posts.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PublicModule } from './public/public.module.js';
import { QrModule } from './qr/qr.module.js';
import { BlocksModule } from './social/blocks.module.js';
import { StorageModule } from './storage/storage.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    // No-op without SENTRY_DSN (src/instrument.ts); errors are reported by AllExceptionsFilter.
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // e2e tests inject their own environment (see test/e2e-env.ts).
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // No raw IP, query string (GPS) or forwarding headers in the logs (common/logging.ts).
        pinoHttp: httpLoggerOptions({
          level: config.get('LOG_LEVEL', { infer: true }),
          proxySecret: config.get('PROXY_SHARED_SECRET', { infer: true }),
          ipHashSecret:
            config.get('IP_HASH_SECRET', { infer: true }) ??
            config.get('JWT_ACCESS_SECRET', { infer: true }),
          pretty: config.get('NODE_ENV', { infer: true }) === 'development',
        }),
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [
          {
            name: 'default',
            ttl: 60_000,
            limit: config.get('THROTTLE_DEFAULT_LIMIT', { infer: true }),
          },
        ],
      }),
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    StorageModule,
    MailModule,
    AuthModule,
    UsersModule,
    MediaModule,
    PhotoCleanupModule,
    BlocksModule,
    NotificationsModule,
    AnimalsModule,
    PostsModule,
    AlertsModule,
    FoundModule,
    ChatModule,
    MapModule,
    PublicModule,
    QrModule,
    OrganizationsModule,
    PlacesModule,
    HealthBookletModule,
    ModerationModule,
    AdminStatsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    // Order matters: the throttler keys authenticated requests by req.user (set by JwtAuthGuard).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}

import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { type Env } from './config/env.js';

/** Applies the same middleware/prefix/docs to the real server and to the e2e test app. */
export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService<Env, true>);

  app.useLogger(app.get(Logger));
  // req.ip from X-Forwarded-For (one hop). Spoofable unless a real proxy overwrites the header.
  if (config.get('TRUST_PROXY', { infer: true })) {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }
  app.use(helmet());
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
  });
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  app.enableShutdownHooks();

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Patudos API')
      .setDescription(
        'Rede social para animais de estimação com Perdidos & Achados',
      )
      .setVersion('1')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('docs', app, document);

  return app;
}

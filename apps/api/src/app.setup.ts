import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { type Env } from './config/env.js';

/** Applies the same middleware/prefix/docs to the real server and to the e2e test app. */
export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService<Env, true>);

  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
  });
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  app.enableShutdownHooks();

  SwaggerModule.setup('docs', app, createOpenApiDocument(app));

  return app;
}

/** The OpenAPI document served at /docs; also used by the contract test against the shared zod schemas. */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  return SwaggerModule.createDocument(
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
}

// Must stay the first import: Sentry has to initialise before Nest and its dependencies load.
import './instrument.js';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { type Env } from './config/env.js';

const app = await NestFactory.create(AppModule, { bufferLogs: true });
configureApp(app);

const port = app.get(ConfigService<Env, true>).get('PORT', { infer: true });
await app.listen(port, '0.0.0.0');
app
  .get(Logger)
  .log(`API listening on http://localhost:${port} (docs at /docs)`);

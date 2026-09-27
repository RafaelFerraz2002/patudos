import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { apiErrorSchema } from '@patudos/shared';
import * as Sentry from '@sentry/nestjs';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AppError } from '../src/common/errors/app-error.js';
import { Public } from '../src/common/auth/index.js';

@Controller('test-errors')
class ErrorsTestController {
  @Get('boom')
  @Public()
  boom(): never {
    throw new Error('Forced failure with secret details');
  }

  @Get('not-found')
  @Public()
  notFound(): never {
    throw new AppError('NOT_FOUND', 404, 'Nothing here');
  }
}

/** Sentry is on (fake DSN, events captured in beforeSend and never sent); errors keep the API shape. */
describe('error reporting (e2e)', () => {
  let app: INestApplication;
  const events: Sentry.ErrorEvent[] = [];

  beforeAll(async () => {
    Sentry.init({
      dsn: 'https://public@sentry.invalid/1',
      beforeSend(event) {
        events.push(event);
        return null;
      },
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ErrorsTestController],
    }).compile();
    app = configureApp(moduleRef.createNestApplication({ bufferLogs: true }));
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
    await Sentry.close();
  });

  beforeEach(() => {
    events.length = 0;
  });

  it('a 500 keeps the { statusCode, code, message } shape and is reported', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/test-errors/boom')
      .expect(500);
    const body = apiErrorSchema.parse(res.body);
    expect(body.statusCode).toBe(500);
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('secret details');

    await Sentry.flush(2000);
    expect(events).toHaveLength(1);
    expect(events[0]?.exception?.values?.[0]?.value).toBe(
      'Forced failure with secret details',
    );
  });

  it('4xx errors are not reported', async () => {
    await request(app.getHttpServer())
      .get('/v1/test-errors/not-found')
      .expect(404);
    await Sentry.flush(2000);
    expect(events).toHaveLength(0);
  });
});

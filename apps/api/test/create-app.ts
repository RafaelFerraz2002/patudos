import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/**
 * Boots the full application the same way main.ts does, on an ephemeral 127.0.0.1 port.
 * `override` replaces providers before compiling (e.g. `withFakeGoogle` from fake-google.ts).
 */
export async function createTestApp(
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const moduleRef = await (override ? override(builder) : builder).compile();
  const app = configureApp(
    moduleRef.createNestApplication({ bufferLogs: true }),
  );
  // Supertest's per-request listen(0) binds the wildcard address; on macOS it can then reach a
  // process holding that port on 127.0.0.1 only (e.g. the Android emulator): "Parse Error: Expected HTTP/".
  await app.listen(0, '127.0.0.1');
  return app;
}

import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { PrismaService } from './common/prisma/prisma.service';
import { resetEnvCache } from './config/env';

/**
 * Full-stack HTTP wiring smoke test:
 * Boots the real NestJS AppModule (all 11 modules, Helmet, CookieParser, Guards,
 * ZodValidationPipe, Throttler, and AllExceptionsFilter) with a stubbed PrismaService
 * so DI wiring, security headers, and error envelopes are verified in CI without a live DB.
 */
describe('AnalystIQ API HTTP Integration (AppModule wiring)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const originalEnv = process.env;

  beforeAll(async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://stub:stub@localhost:5432/analystiq',
      JWT_ACCESS_SECRET: 'integration-test-secret-key-with-at-least-32-chars',
      AI_PROVIDER: 'mock',
      AI_ALLOW_EXTERNAL_EGRESS: 'false',
    };
    resetEnvCache();

    const prismaStub = {
      $connect: jest.fn().mockResolvedValue(undefined),
      $disconnect: jest.fn().mockResolvedValue(undefined),
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaStub)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(helmet());
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  });

  afterAll(async () => {
    await app?.close();
    process.env = originalEnv;
    resetEnvCache();
  });

  it('serves /health/live with Helmet security headers', async () => {
    const res = await fetch(`${baseUrl}/health/live`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('analystiq-api');
  });

  it('serves /health/ready cleanly', async () => {
    const res = await fetch(`${baseUrl}/health/ready`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { checks: { database: string } };
    expect(body.checks.database).toBe('ok');
  });

  it('rejects unauthenticated access to /projects with structured 401 envelope', async () => {
    const res = await fetch(`${baseUrl}/projects`);
    expect(res.status).toBe(401);
    const body = (await res.json()) as { statusCode: number; error: string; timestamp: string };
    expect(body.statusCode).toBe(401);
    expect(body.error).toBe('UNAUTHORIZED');
    expect(body.timestamp).toBeDefined();
  });

  it('validates login payloads and returns structured 400 VALIDATION_ERROR', async () => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: '' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; details: unknown[] };
    expect(body.error).toBe('VALIDATION_ERROR');
    expect(Array.isArray(body.details)).toBe(true);
    expect(body.details.length).toBeGreaterThanOrEqual(2);
  });

  it('exposes /extensions/nav only when authenticated', async () => {
    const res = await fetch(`${baseUrl}/extensions/nav`);
    expect(res.status).toBe(401);
  });
});

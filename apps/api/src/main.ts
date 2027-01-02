import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';

// Load monorepo root .env reliably whether started from repo root, apps/api, or dist/.
const envCandidates = [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../../.env'),
  resolve(__dirname, '../../../.env'),
  resolve(__dirname, '../../../../.env'),
];
for (const candidate of envCandidates) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate });
    break;
  }
}

import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { randomUUID } from 'node:crypto';
import { AppModule } from './app.module';
import { validateEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = validateEnv(process.env);

  const logger = pino({
    level: env.LOG_LEVEL,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        '*.password',
        '*.passwordHash',
        '*.refreshToken',
        '*.token',
      ],
      censor: '[REDACTED]',
    },
  });

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });

  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req.headers['x-request-id'] as string) || randomUUID(),
      autoLogging: env.NODE_ENV !== 'test',
    }),
  );

  app.enableCors({
    origin: env.WEB_URL,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token', 'x-request-id'],
  });

  if (env.ENABLE_SWAGGER) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('AnalystIQ API')
      .setDescription('AI-Powered ERP Business Analyst — Community Edition REST API')
      .setVersion('0.1.0')
      .addCookieAuth('analystiq_at')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();

  await app.listen(env.API_PORT);
  logger.info(
    {
      apiUrl: `http://localhost:${env.API_PORT}/api/v1`,
      swaggerUrl: env.ENABLE_SWAGGER ? `http://localhost:${env.API_PORT}/api/docs` : 'disabled',
      webUrl: env.WEB_URL,
      aiProvider: env.AI_PROVIDER,
      externalAiEgress: env.AI_ALLOW_EXTERNAL_EGRESS,
    },
    'AnalystIQ API ready',
  );
}

void bootstrap();

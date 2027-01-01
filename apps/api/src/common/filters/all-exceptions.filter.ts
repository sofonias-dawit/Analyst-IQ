import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorEnvelope } from '@analystiq/shared';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { id?: string }>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred.';
    let details: ApiErrorEnvelope['details'];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
        error = HttpStatus[statusCode] ?? 'HTTP_ERROR';
      } else if (typeof res === 'object' && res !== null) {
        const body = res as Record<string, unknown>;
        message =
          typeof body.message === 'string'
            ? body.message
            : Array.isArray(body.message)
              ? body.message.join('; ')
              : exception.message;
        error = typeof body.error === 'string' ? body.error : (HttpStatus[statusCode] ?? 'HTTP_ERROR');
        if (Array.isArray(body.details)) {
          details = body.details as ApiErrorEnvelope['details'];
        }
      }
    } else if (process.env.NODE_ENV !== 'production' && exception instanceof Error) {
      // Never expose raw DB/internal errors in production.
      message = exception.message;
    }

    const envelope: ApiErrorEnvelope = {
      statusCode,
      error,
      message,
      ...(details ? { details } : {}),
      ...(request.id ? { requestId: String(request.id) } : {}),
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(envelope);
  }
}

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { AUDIT_ACTIONS, AuditService } from '../../audit/audit.service';

type ErrorBody = {
  code?: string;
  message?: string | string[];
};

/**
 * Formato único de error: { statusCode, code, message, path, requestId, timestamp }
 * El cliente nunca ve stack traces ni detalles internos.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(@Optional() private readonly audit?: AuditService) {}

  async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const httpException = exception instanceof HttpException ? exception : null;
    const status = httpException ? httpException.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload: ErrorBody | string | null = httpException ? httpException.getResponse() : null;

    const fallback =
      exception instanceof Error ? exception.message : 'Error interno del servidor';

    const rawMessage =
      typeof payload === 'string'
        ? payload
        : (payload?.message ?? httpException?.message ?? fallback);

    const message = Array.isArray(rawMessage) ? rawMessage.join('; ') : rawMessage;
    const code =
      (typeof payload === 'object' && payload?.code) ||
      (status === 400
        ? 'VALIDATION_ERROR'
        : status === 401
          ? 'UNAUTHORIZED'
          : status === 403
            ? 'FORBIDDEN'
            : status === 404
              ? 'NOT_FOUND'
              : status === 409
                ? 'CONFLICT'
                : status === 429
                  ? 'TOO_MANY_REQUESTS'
                  : 'ERROR');

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} → ${status}: ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    // Un usuario autenticado intentó algo que su rol no permite: queda registrado.
    if (status === HttpStatus.FORBIDDEN && this.audit) {
      await this.audit.recordAccess({
        action: AUDIT_ACTIONS.accessDenied,
        entity: 'Route',
        entityId: request.route?.path ? String(request.route.path).slice(0, 64) : null,
        after: { method: request.method, path: request.originalUrl.split('?')[0], code },
      });
    }

    response.status(status).json({
      statusCode: status,
      code,
      message,
      path: request.url,
      requestId: (request.headers['x-request-id'] as string) ?? null,
      timestamp: new Date().toISOString(),
    });
  }
}

import {
  applyDecorators,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { concatMap, type Observable } from 'rxjs';

import { type AuditAction, AuditService } from './audit.service';

const AUDITED_KEY = 'audit:action';

interface AuditedMeta {
  action: AuditAction;
  entity: string;
}

/**
 * Audita la acción solo si terminó bien. Va fuera de la transacción del cambio:
 * si la auditoría falla, se anota en el log y el cambio se mantiene.
 */
@Injectable()
export class AuditedInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditedMeta>(AUDITED_KEY, context.getHandler());
    const { params } = context.switchToHttp().getRequest<{ params?: { id?: string } }>();

    return next.handle().pipe(
      concatMap(async (result: unknown) => {
        // El id de la respuesta manda: al duplicar, la fila afectada es la nueva.
        const created = (result as { id?: string } | undefined)?.id;
        await this.audit.recordAccess({ ...meta, entityId: created ?? params?.id ?? null });
        return result;
      }),
    );
  }
}

export const Audited = (action: AuditAction, entity: string) =>
  applyDecorators(SetMetadata(AUDITED_KEY, { action, entity }), UseInterceptors(AuditedInterceptor));

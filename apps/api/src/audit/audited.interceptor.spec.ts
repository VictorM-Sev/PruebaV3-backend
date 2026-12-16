import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of, throwError } from 'rxjs';

import { MediaController } from '../media/media.controller';
import { TemplatesController } from '../templates/templates.controller';
import type { AuditService } from './audit.service';
import { AuditedInterceptor } from './audited.interceptor';

const ID = '55555555-5555-4555-8555-555555555555';

function preparar(handler: object) {
  const recordAccess = jest.fn(async () => undefined);
  const interceptor = new AuditedInterceptor(new Reflector(), {
    recordAccess,
  } as unknown as AuditService);
  const context = {
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ params: { id: ID } }) }),
  } as unknown as ExecutionContext;

  const ejecutar = (handle: CallHandler['handle']) =>
    lastValueFrom(interceptor.intercept(context, { handle }));

  return { recordAccess, ejecutar };
}

describe('AuditedInterceptor', () => {
  const t = TemplatesController.prototype;
  const m = MediaController.prototype;

  it.each([
    [t.create, 'TEMPLATE_CREATED'],
    [t.update, 'TEMPLATE_UPDATED'],
    [t.remove, 'TEMPLATE_DELETED'],
    [t.changeStatus, 'TEMPLATE_STATUS_CHANGED'],
    [t.duplicate, 'TEMPLATE_DUPLICATED'],
    [m.upload, 'MEDIA_UPLOADED'],
    [m.remove, 'MEDIA_DELETED'],
  ])('la ruta queda auditada (%#)', async (handler, action) => {
    const { recordAccess, ejecutar } = preparar(handler);

    await ejecutar(() => of(undefined));

    expect(recordAccess).toHaveBeenCalledWith(expect.objectContaining({ action, entityId: ID }));
  });

  it('al duplicar registra el id de la copia', async () => {
    const { recordAccess, ejecutar } = preparar(t.duplicate);

    await ejecutar(() => of({ id: 'copia' }));

    expect(recordAccess).toHaveBeenCalledWith(expect.objectContaining({ entityId: 'copia' }));
  });

  it('no audita una operación que falló', async () => {
    const { recordAccess, ejecutar } = preparar(t.remove);

    await expect(ejecutar(() => throwError(() => new Error('en uso')))).rejects.toThrow('en uso');
    expect(recordAccess).not.toHaveBeenCalled();
  });
});

import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

/** Lo que la auditoría necesita saber de la petición en curso. */
export interface RequestContext {
  requestId: string;
  ip: string | null;
  /** La petición misma: el actor se lee al escribir, cuando SessionGuard ya puso `user`. */
  request: { user?: { id?: unknown } };
}

export const REQUEST_ID_HEADER = 'x-request-id';

/** Un request-id que llega de fuera (proxy, frontend) se respeta solo si es corto y sin rarezas. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

const storage = new AsyncLocalStorage<RequestContext>();

export function currentRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

/**
 * Da a cada petición un request-id (el que trae o uno nuevo), lo devuelve en
 * la cabecera de respuesta y guarda IP y request-id para que la auditoría los
 * lea sin que cada servicio tenga que pasarlos a mano.
 */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const raw = Array.isArray(incoming) ? incoming[0] : incoming;
  const requestId = raw && SAFE_REQUEST_ID.test(raw) ? raw : randomUUID();

  // El filtro de errores ya lee esta cabecera para su campo requestId.
  req.headers[REQUEST_ID_HEADER] = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);

  const ip = (req.ip ?? req.socket?.remoteAddress ?? '').slice(0, 45) || null;

  storage.run({ requestId, ip, request: req as RequestContext['request'] }, next);
}

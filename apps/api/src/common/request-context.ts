import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/** Per-request context (D-031): the request id, available to logs anywhere in the call chain. */
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();
export const currentRequestId = () => requestContext.getStore()?.requestId;

const VALID_ID = /^[A-Za-z0-9._-]{8,64}$/;
const SKIP_ACCESS_LOG = /^\/health\//;

/**
 * Accepts a well-formed incoming `X-Request-Id` (e.g. from the web proxy or a load
 * balancer) or mints one, echoes it on the response, and writes one access-log line
 * per request. Only the path is logged: query strings can carry tokens.
 */
export function requestContextMiddleware(accessLog: boolean) {
  const log = new Logger('HTTP');
  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    const requestId = incoming && VALID_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const started = process.hrtime.bigint();
    if (accessLog && !SKIP_ACCESS_LOG.test(req.path)) {
      res.on('finish', () => {
        const ms = Number((process.hrtime.bigint() - started) / 1_000_000n);
        requestContext.run({ requestId }, () => log.log({ msg: 'request', method: req.method, path: req.path, status: res.statusCode, ms }));
      });
    }
    requestContext.run({ requestId }, next);
  };
}

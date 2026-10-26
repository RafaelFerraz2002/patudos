import { type IncomingMessage, type ServerResponse } from 'node:http';
import { type Request } from 'express';
import { type Options } from 'pino-http';
import { hashIp } from './client-ip.js';
import { resolveClientIp } from './proxy-ip.js';

/**
 * HTTP access-log shape. The default pino-http serializer writes the full URL (query
 * strings carry the caller's GPS on every nearby/map request), all headers (including
 * X-Forwarded-For) and the socket address. Logs are the largest store of personal data,
 * so a request line keeps only the method, the path without query, the request id and a
 * keyed hash of the IP (same `hashIp` as the DB, good enough to correlate abuse).
 */
export interface LogPrivacyContext {
  /** PROXY_SHARED_SECRET: X-Forwarded-For is only trusted when vouched for (proxy-ip.ts). */
  proxySecret: string | undefined;
  /** IP_HASH_SECRET (falls back to JWT_ACCESS_SECRET outside production). */
  ipHashSecret: string;
}

/** What pino-std-serializers hands a custom `req` serializer (the raw request is `raw`). */
interface StdSerializedRequest {
  id?: unknown;
  method?: string;
  url?: string;
  raw?: unknown;
}

export interface LoggedRequest {
  id: unknown;
  method: string | undefined;
  path: string;
  ipHash?: string;
}

/** Headers removed should a future serializer (or `customProps`) log them again. */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-patudos-proxy-secret"]',
  'req.headers["x-forwarded-for"]',
  'req.headers["x-real-ip"]',
  'req.remoteAddress',
  'res.headers["set-cookie"]',
];

export function serializeRequest(
  req: StdSerializedRequest,
  ctx: LogPrivacyContext,
): LoggedRequest {
  const raw = req.raw as
    (IncomingMessage & { originalUrl?: string }) | undefined;
  const url = raw?.originalUrl ?? req.url ?? raw?.url ?? '';
  const out: LoggedRequest = {
    id: req.id,
    method: req.method,
    path: url.split('?')[0]!.split('#')[0]!,
  };
  if (raw?.socket || raw?.headers) {
    out.ipHash = hashIp(
      resolveClientIp(raw as unknown as Request, ctx.proxySecret),
      ctx.ipHashSecret,
    );
  }
  return out;
}

/** pino-http options for the API (LoggerModule in app.module.ts). */
export function httpLoggerOptions(
  opts: LogPrivacyContext & { level: string; pretty?: boolean },
): Options<IncomingMessage, ServerResponse> {
  const ctx: LogPrivacyContext = {
    proxySecret: opts.proxySecret,
    ipHashSecret: opts.ipHashSecret,
  };
  return {
    level: opts.level,
    redact: LOG_REDACT_PATHS,
    serializers: {
      req: (req: StdSerializedRequest) => serializeRequest(req, ctx),
      res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
    },
    transport: opts.pretty
      ? { target: 'pino-pretty', options: { singleLine: true } }
      : undefined,
  };
}

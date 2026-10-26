import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { Writable } from 'node:stream';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { hashIp } from './client-ip.js';
import { httpLoggerOptions, serializeRequest } from './logging.js';

const PROXY_SECRET = 'proxy-secret-0123456789';
const IP_SECRET = 'ip-hash-secret-0123456789';
const ctx = { proxySecret: PROXY_SECRET, ipHashSecret: IP_SECRET };

/** Shape pino-std-serializers hands to a custom `req` serializer. */
function stdReq(raw: Partial<IncomingMessage> & { originalUrl?: string }) {
  return {
    id: 7,
    method: 'GET',
    url: raw.originalUrl ?? raw.url,
    headers: raw.headers,
    remoteAddress: raw.socket?.remoteAddress,
    raw,
  };
}

describe('serializeRequest', () => {
  it('keeps method, path without query, request id and a hash of the IP only', () => {
    const raw = {
      url: '/v1/feed/nearby?lat=41.15791&lng=-8.62911&radiusKm=5',
      headers: {
        'x-forwarded-for': '203.0.113.7',
        'x-patudos-proxy-secret': PROXY_SECRET,
        authorization: 'Bearer abc',
      },
      socket: { remoteAddress: '10.0.0.1' },
    } as unknown as IncomingMessage;
    expect(serializeRequest(stdReq(raw), ctx)).toEqual({
      id: 7,
      method: 'GET',
      path: '/v1/feed/nearby',
      ipHash: hashIp('203.0.113.7', IP_SECRET),
    });
  });

  it('hashes the socket address when X-Forwarded-For is not vouched for', () => {
    const raw = {
      url: '/v1/map?bbox=-8.7,41.1,-8.5,41.2',
      headers: { 'x-forwarded-for': '198.51.100.9' },
      socket: { remoteAddress: '10.0.0.1' },
    } as unknown as IncomingMessage;
    const out = serializeRequest(stdReq(raw), ctx);
    expect(out.path).toBe('/v1/map');
    expect(out.ipHash).toBe(hashIp('10.0.0.1', IP_SECRET));
  });

  it('prefers the express originalUrl (sub-routers rewrite url)', () => {
    const raw = {
      url: '/nearby?lat=1',
      originalUrl: '/v1/alerts/nearby?lat=1&lng=2',
      headers: {},
      socket: { remoteAddress: '10.0.0.1' },
    } as unknown as IncomingMessage;
    expect(serializeRequest(stdReq(raw), ctx).path).toBe('/v1/alerts/nearby');
  });
});

describe('httpLoggerOptions (pino-http end to end)', () => {
  it('writes no raw IP, query string, coordinates or sensitive headers', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _enc, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const logger = pinoHttp(
      { ...httpLoggerOptions({ level: 'info', ...ctx }), transport: undefined },
      sink,
    );
    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      logger(req, res);
      res.setHeader('set-cookie', 'session=secret');
      res.end('ok');
    });
    await request(server)
      .get('/v1/feed/nearby?lat=41.15791&lng=-8.62911&radiusKm=5')
      .set('X-Forwarded-For', '203.0.113.7')
      .set('X-Real-IP', '203.0.113.8')
      .set('X-Patudos-Proxy-Secret', PROXY_SECRET)
      .set('Authorization', 'Bearer top-secret-token')
      .set('Cookie', 'a=b')
      .expect(200);
    const log = lines.join('');
    expect(log).toContain('/v1/feed/nearby');
    expect(log).toContain(hashIp('203.0.113.7', IP_SECRET));
    for (const leak of [
      '41.15791',
      '-8.62911',
      'radiusKm',
      '203.0.113.7',
      '203.0.113.8',
      '127.0.0.1',
      PROXY_SECRET,
      'top-secret-token',
      'session=secret',
      'a=b',
      'remoteAddress',
      'user-agent',
    ]) {
      expect(log).not.toContain(leak);
    }
  });
});

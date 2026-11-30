import { createServer, type Server } from 'node:http';
import type { ArgumentsHost } from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';
import type { Env } from '../config/env';
import { AlertService } from './alerts';
import { AllExceptionsFilter } from './http-exception.filter';

const env = (over: Partial<Env>) => ({ NODE_ENV: 'test', ...over }) as Env;

function host(path = '/api/v1/things/123') {
  const res = { statusCode: 0, body: undefined as unknown, status(s: number) { this.statusCode = s; return this; }, json(b: unknown) { this.body = b; return this; } };
  const req = { method: 'GET', path, route: { path: '/api/v1/things/:id' } };
  return { res, host: { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost };
}

describe('AlertService', () => {
  let server: Server;
  let url: string;
  const received: { text: string; content: string }[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push(JSON.parse(body));
        res.end('ok');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}/hook`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('does nothing without a webhook', () => {
    const a = new AlertService(env({}));
    a.notify('k', 'hello');
    expect(a.enabled).toBe(false);
    expect(a.sent).toEqual([]);
  });

  it('posts Slack/Discord-compatible JSON and throttles repeats of the same key', async () => {
    const a = new AlertService(env({ ALERT_WEBHOOK_URL: url, ALERT_ENV_NAME: 'staging' }));
    a.notify('k', 'first');
    a.notify('k', 'second (throttled)');
    a.notify('other', 'third');
    await new Promise((r) => setTimeout(r, 300));
    expect(received.map((r) => r.text)).toEqual(['[Vocab staging] first', '[Vocab staging] third']);
    expect(received[0]!.content).toBe(received[0]!.text);
  });

  it('never throws when the webhook is unreachable', async () => {
    const a = new AlertService(env({ ALERT_WEBHOOK_URL: 'http://127.0.0.1:9/nothing' }));
    expect(() => a.notify('k', 'x')).not.toThrow();
    await new Promise((r) => setTimeout(r, 200));
  });

  it('the exception filter alerts on unexpected 500s only, with path, class and no details', () => {
    const notify = jest.fn();
    const filter = new AllExceptionsFilter({ notify } as unknown as AlertService);
    const a = host();
    filter.catch(new TypeError('cannot read secret of undefined'), a.host);
    expect(a.res.statusCode).toBe(500);
    expect(notify).toHaveBeenCalledTimes(1);
    const [key, msg] = notify.mock.calls[0] as [string, string];
    expect(key).toBe('5xx:GET /api/v1/things/:id:TypeError');
    expect(msg).toContain('500 INTERNAL_ERROR on GET /api/v1/things/123 (TypeError)');
    expect(msg).not.toContain('secret');
    filter.catch(new NotFoundException(), host().host);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});

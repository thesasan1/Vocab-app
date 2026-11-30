import { JsonLogger } from './json-logger';
import { requestContext } from './request-context';

describe('JsonLogger', () => {
  it('writes one JSON line with level, context, fields and the request id', () => {
    const out: string[] = [];
    const spy = jest.spyOn(process.stdout, 'write').mockImplementation((s: string | Uint8Array) => (out.push(String(s)), true));
    const err = jest.spyOn(process.stderr, 'write').mockImplementation((s: string | Uint8Array) => (out.push(String(s)), true));
    const log = new JsonLogger();
    requestContext.run({ requestId: 'req-12345678' }, () => log.log({ msg: 'request', status: 200 }, 'HTTP'));
    log.error('boom', 'Error: boom\n    at x', 'Exceptions');
    log.debug('hidden');
    spy.mockRestore();
    err.mockRestore();
    expect(out).toHaveLength(2);
    expect(JSON.parse(out[0]!)).toMatchObject({ level: 'info', context: 'HTTP', msg: 'request', status: 200, requestId: 'req-12345678' });
    expect(JSON.parse(out[1]!)).toMatchObject({ level: 'error', context: 'Exceptions', msg: 'boom', stack: expect.stringContaining('at x') });
    expect(JSON.parse(out[1]!)).not.toHaveProperty('requestId');
  });
});

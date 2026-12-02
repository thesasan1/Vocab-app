import { countryFor } from './geo';

const req = (headers: Record<string, string>, ip?: string) => ({ headers, ip }) as Parameters<typeof countryFor>[0];

describe('countryFor', () => {
  it('trusts the edge header first', () => {
    expect(countryFor(req({ 'cf-ipcountry': 'ir' }, '8.8.8.8'), 'CF-IPCountry')).toBe('IR');
  });
  it('ignores unknown or Tor markers and falls back to the IP', () => {
    expect(countryFor(req({ 'cf-ipcountry': 'XX' }, '8.8.8.8'), 'cf-ipcountry')).toBe('US');
    expect(countryFor(req({ 'cf-ipcountry': 'T1' }, '::ffff:5.200.200.200'), 'cf-ipcountry')).toBe('IR');
  });
  it('returns null for private or missing addresses', () => {
    expect(countryFor(req({}, '127.0.0.1'), 'cf-ipcountry')).toBeNull();
    expect(countryFor(req({}), 'cf-ipcountry')).toBeNull();
  });
});

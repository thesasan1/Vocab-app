import { describe, expect, it } from 'vitest';
import { safeNext } from './utils';

describe('safeNext', () => {
  it('keeps relative paths and rejects external destinations', () => {
    expect(safeNext('/notebook?q=a')).toBe('/notebook?q=a');
    expect(safeNext('https://evil.example')).toBe('/dashboard');
    expect(safeNext('//evil.example')).toBe('/dashboard');
    expect(safeNext('/\\evil.example')).toBe('/dashboard');
    expect(safeNext(null)).toBe('/dashboard');
  });
});

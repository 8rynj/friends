import { getBackendMode, projectRefFromUrl } from '../backendMode';

describe('getBackendMode', () => {
  it('is mock when either env var is missing', () => {
    expect(getBackendMode(undefined, undefined).kind).toBe('mock');
    expect(getBackendMode('https://abc.supabase.co', undefined).kind).toBe('mock');
    expect(getBackendMode(undefined, 'key').kind).toBe('mock');
    expect(getBackendMode('', 'key').label).toBe('Mock data');
  });

  it('is live with the project ref when both are set', () => {
    const mode = getBackendMode('https://abcd1234.supabase.co', 'key');
    expect(mode).toEqual({ kind: 'live', label: 'Live Supabase · abcd1234', projectRef: 'abcd1234' });
  });
});

describe('projectRefFromUrl', () => {
  it('keeps the host for self-hosted / local projects', () => {
    expect(projectRefFromUrl('http://127.0.0.1:54321')).toBe('127.0.0.1:54321');
    expect(projectRefFromUrl('not a url')).toBe('not a url');
  });
});

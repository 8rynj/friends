import { extractPlaces, pullPolarsteps, PolarstepsError, POLARSTEPS_API_VERSION } from '../adapters/polarsteps';
import { runDataPull } from '../datapull';

// Trimmed from a real api.polarsteps.com/users/byusername/<name> response
// (only the fields the adapter reads).
const user = {
  trips: [
    {
      start_date: '2021-06-01T00:00:00+00:00',
      steps: [
        { start_time: '2021-06-03T10:00:00', location: { locality: 'Heidelberg', country: 'Germany' } },
        { start_time: '2021-06-01T10:00:00', location: { locality: 'Ilmenau', country: 'Germany' } },
        { start_time: '2021-06-09T10:00:00', location: { locality: 'Verdun', country: 'France' } },
      ],
    },
    {
      start_date: '2022-07-01T00:00:00+00:00',
      steps: [
        { start_time: '2022-07-01T10:00:00', location: { locality: 'Torekov', country: 'Sweden' } },
        { start_time: '2022-07-02T10:00:00', location: { locality: '', name: 'Habo', country: 'Sweden' } },
        { start_time: '2022-07-03T10:00:00', location: { locality: 'heidelberg', country: 'Germany' } },
        { start_time: '2022-07-04T10:00:00', location: null },
      ],
    },
  ],
};

function mockFetch(status: number, body: unknown) {
  const fn = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  (globalThis as unknown as { fetch: unknown }).fetch = fn;
  return fn;
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('extractPlaces', () => {
  it('lists cities most-recent trip first (step order within a trip), deduped, then countries', () => {
    expect(extractPlaces(user)).toEqual([
      'Torekov',
      'Habo',
      'heidelberg',
      'Ilmenau',
      'Verdun',
      'Sweden',
      'Germany',
      'France',
    ]);
  });

  it('handles a profile with no public trips', () => {
    expect(extractPlaces({})).toEqual([]);
    expect(extractPlaces({ trips: [{ steps: null }] })).toEqual([]);
  });
});

describe('pullPolarsteps', () => {
  it('calls the byusername endpoint with the API version header and returns places', async () => {
    const fetchFn = mockFetch(200, user);
    const result = await pullPolarsteps('  https://www.polarsteps.com/freick/  ');
    expect(fetchFn).toHaveBeenCalledWith(
      'https://api.polarsteps.com/users/byusername/freick',
      expect.objectContaining({
        headers: expect.objectContaining({ 'Polarsteps-Api-Version': POLARSTEPS_API_VERSION }),
      }),
    );
    expect(result.polarsteps?.places).toContain('Torekov');
    expect(result.polarsteps?.places).toContain('Sweden');
  });

  it('strips a leading @', async () => {
    const fetchFn = mockFetch(200, user);
    await pullPolarsteps('@freick');
    expect(fetchFn.mock.calls[0][0]).toBe('https://api.polarsteps.com/users/byusername/freick');
  });

  it('throws a user-facing error for an unknown username', async () => {
    mockFetch(404, { detail: 'Not Found' });
    await expect(pullPolarsteps('nobody')).rejects.toThrow(PolarstepsError);
    await expect(pullPolarsteps('nobody')).rejects.toThrow(/No public Polarsteps profile/);
  });

  it('throws rather than returning an empty pull when no trips are public', async () => {
    mockFetch(200, { trips: [] });
    await expect(pullPolarsteps('quiet')).rejects.toThrow(/no public Polarsteps trips/);
  });

  it('throws on network failure', async () => {
    (globalThis as unknown as { fetch: unknown }).fetch = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(pullPolarsteps('freick')).rejects.toThrow(/Could not reach Polarsteps/);
  });

  it('rejects an empty username without calling the network', async () => {
    const fetchFn = mockFetch(200, user);
    await expect(pullPolarsteps('  ')).rejects.toThrow(/Enter your Polarsteps username/);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('runDataPull routing for polarsteps', () => {
  it('uses the real adapter when a username is given', async () => {
    const fetchFn = mockFetch(200, user);
    const result = await runDataPull('polarsteps', { username: 'freick' });
    expect(fetchFn).toHaveBeenCalled();
    expect(result.polarsteps?.places[0]).toBe('Torekov');
  });

  it('falls back to the simulated pull with no username', async () => {
    const fetchFn = mockFetch(200, user);
    const result = await runDataPull('polarsteps');
    expect(fetchFn).not.toHaveBeenCalled();
    expect(result.polarsteps?.places).toEqual(['Lisbon', 'Tokyo', 'Mexico City']);
  });
});

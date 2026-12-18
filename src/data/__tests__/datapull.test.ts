import {
  DATA_PULL_SOURCES,
  DataPullUnavailableError,
  availableDataPullSources,
  isDataPullAvailable,
  runDataPull,
} from '../datapull';

describe('data pull availability', () => {
  it('offers every source in the demo build', () => {
    expect(availableDataPullSources(false)).toEqual(DATA_PULL_SOURCES);
  });

  it('never offers sources with no real adapter in a live build', () => {
    for (const s of ['bandsintown', 'linkedin', 'partiful'] as const) {
      expect(isDataPullAvailable(s, true)).toBe(false);
    }
    for (const s of ['letterboxd', 'goodreads', 'polarsteps'] as const) {
      expect(isDataPullAvailable(s, true)).toBe(true);
    }
  });

  it('hides Spotify and Strava in a live build until their keys are set', () => {
    // No EXPO_PUBLIC_SPOTIFY_* / STRAVA_* vars are set under Jest.
    expect(isDataPullAvailable('spotify', true)).toBe(false);
    expect(isDataPullAvailable('strava', true)).toBe(false);
  });
});

describe('runDataPull in a live build', () => {
  it('throws instead of returning canned data for a source with no real adapter', async () => {
    await expect(runDataPull('linkedin', undefined, true)).rejects.toBeInstanceOf(DataPullUnavailableError);
    await expect(runDataPull('spotify', undefined, true)).rejects.toBeInstanceOf(DataPullUnavailableError);
  });

  it('asks for a username rather than simulating a username-based pull', async () => {
    await expect(runDataPull('letterboxd', { username: '  ' }, true)).rejects.toThrow(/username/i);
  });

  it('still simulates in the demo build', async () => {
    const pulled = await runDataPull('linkedin', undefined, false);
    expect(pulled.linkedin).toBeDefined();
  });
});

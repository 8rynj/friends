import { CONNECT_PREFIX, encodeConnectCode, encodeTimedCode, parseConnectCode, parseScannedCode } from '../connectCode';

describe('connect code', () => {
  it('round-trips a uuid and a mock slug', () => {
    const uuid = '3f2b8c1e-9d4a-4c7e-8b1f-2a6d5e9c0b17';
    expect(parseConnectCode(encodeConnectCode(uuid))).toBe(uuid);
    expect(parseConnectCode(encodeConnectCode('theo'))).toBe('theo');
  });

  it('tolerates surrounding whitespace from scanners', () => {
    expect(parseConnectCode(`  ${CONNECT_PREFIX}theo\n`)).toBe('theo');
  });

  it('rejects text that is not a Knowable code', () => {
    expect(parseConnectCode(null)).toBeNull();
    expect(parseConnectCode('')).toBeNull();
    expect(parseConnectCode('https://example.com/knowable:theo')).toBeNull();
    expect(parseConnectCode('theo')).toBeNull();
    expect(parseConnectCode(CONNECT_PREFIX)).toBeNull();
  });

  it('rejects ids with characters a profile id never has', () => {
    expect(parseConnectCode(`${CONNECT_PREFIX}theo; drop table`)).toBeNull();
    expect(parseConnectCode(`${CONNECT_PREFIX}../admin`)).toBeNull();
    expect(parseConnectCode(`${CONNECT_PREFIX}${'a'.repeat(65)}`)).toBeNull();
  });
});

describe('scanned QR', () => {
  const code = 'ebb2f61c2e3a4c53a612c0ca0ce58915';

  it('reads a timed code and a person code', () => {
    expect(parseScannedCode(encodeTimedCode(code))).toEqual({ kind: 'timed', code });
    expect(parseScannedCode(encodeConnectCode('theo'))).toEqual({ kind: 'person', id: 'theo' });
  });

  it('rejects malformed timed codes instead of reading them as a person', () => {
    expect(parseScannedCode(`${CONNECT_PREFIX}code:`)).toBeNull();
    expect(parseScannedCode(`${CONNECT_PREFIX}code:XYZ`)).toBeNull();
    expect(parseScannedCode(`${CONNECT_PREFIX}code:${code}0`)).toBeNull();
  });

  it('never treats a timed code as a person id for NFC', () => {
    expect(parseConnectCode(encodeTimedCode(code))).toBeNull();
  });
});

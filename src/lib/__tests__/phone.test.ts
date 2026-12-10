import { isValidPhone, normalizePhone } from '../phone';

describe('normalizePhone', () => {
  it('keeps numbers typed with a country code', () => {
    expect(normalizePhone('+1 (555) 123-4567')).toBe('+15551234567');
    expect(normalizePhone(' +44 7700 900123 ')).toBe('+447700900123');
  });

  it('adds +1 to a 10-digit US number typed without a country code', () => {
    expect(normalizePhone('(555) 123-4567')).toBe('+15551234567');
    expect(normalizePhone('555.123.4567')).toBe('+15551234567');
  });

  it('adds + to an 11-digit number starting with 1', () => {
    expect(normalizePhone('1 555 123 4567')).toBe('+15551234567');
  });

  it('never turns a bare number into another country (the old +55 bug)', () => {
    expect(normalizePhone('5551234567')).not.toMatch(/^\+55/);
  });

  it('leaves other numbers without + so validation asks for a country code', () => {
    for (const raw of ['07700 900123', '123456', '4917612345678']) {
      expect(isValidPhone(normalizePhone(raw))).toBe(false);
    }
  });
});

describe('isValidPhone', () => {
  it('accepts E.164 and rejects the rest', () => {
    expect(isValidPhone('+15551234567')).toBe(true);
    expect(isValidPhone('+447700900123')).toBe(true);
    expect(isValidPhone('5551234567')).toBe(false);
    expect(isValidPhone('+0123456789')).toBe(false);
  });
});

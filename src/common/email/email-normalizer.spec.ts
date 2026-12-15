import { normalizeEmail } from './email-normalizer';

describe('normalizeEmail', () => {
  it('should trim whitespace and lowercase the email', () => {
    expect(normalizeEmail(' User@GMAIL.COM ')).toBe('user@gmail.com');
  });

  it('should normalize uppercase and lowercase variants equally', () => {
    expect(normalizeEmail('USER@gmail.com')).toBe(
      normalizeEmail('user@gmail.com'),
    );
  });

  it('should normalize the domain and local part', () => {
    expect(normalizeEmail('User@GMAIL.COM')).toBe('user@gmail.com');
  });

  it('should be idempotent', () => {
    const normalized = normalizeEmail(' User@GMAIL.COM ');

    expect(normalizeEmail(normalized)).toBe(normalized);
  });

  it('should return an empty string for whitespace-only input', () => {
    expect(normalizeEmail('   ')).toBe('');
  });

  it('should return an empty string for empty input', () => {
    expect(normalizeEmail('')).toBe('');
  });
  it('should trim the same ASCII whitespace characters as PostgreSQL', () => {
    const whitespaceCharacters = [' ', '\t', '\n', '\r', '\f', '\v'];

    for (const whitespace of whitespaceCharacters) {
      expect(normalizeEmail(`${whitespace}User@GMAIL.COM${whitespace}`)).toBe(
        'user@gmail.com',
      );
    }
  });
});

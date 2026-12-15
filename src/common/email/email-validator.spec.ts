import { isValidEmail } from './email-validator';

describe('isValidEmail', () => {
  it('should accept a standard email address', () => {
    expect(isValidEmail('user@gmail.com')).toBe(true);
  });

  it('should accept subdomains', () => {
    expect(isValidEmail('user@mail.example.co.uk')).toBe(true);
  });

  it('should accept plus addressing', () => {
    expect(isValidEmail('user+tag@gmail.com')).toBe(true);
  });

  it('should accept valid dot-atom special characters', () => {
    expect(isValidEmail("user!#$%&'*+/=?^_`{|}~-tag@example.com")).toBe(true);
  });

  it('should accept ASCII Punycode domains', () => {
    expect(isValidEmail('user@xn--bcher-kva.example')).toBe(true);
  });

  it('should accept a 64-character local part', () => {
    expect(isValidEmail(`${'a'.repeat(64)}@example.com`)).toBe(true);
  });

  it('should reject a local part longer than 64 characters', () => {
    expect(isValidEmail(`${'a'.repeat(65)}@example.com`)).toBe(false);
  });

  it('should accept a 254-character email address', () => {
    const local = 'a'.repeat(64);
    const domain = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(61)}`;

    expect(`${local}@${domain}`).toHaveLength(254);
    expect(isValidEmail(`${local}@${domain}`)).toBe(true);
  });

  it('should reject an email longer than 254 characters', () => {
    const local = 'a'.repeat(64);
    const domain = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(62)}`;

    expect(isValidEmail(`${local}@${domain}`)).toBe(false);
  });

  it.each([
    '',
    'user',
    '@example.com',
    'user@',
    'user@@example.com',
    'user example@gmail.com',
    'user@gmail .com',
    'user@localhost',
    '"user name"@example.com',
    'user@-example.com',
    'user@example-.com',
    'user@example..com',
    'user@exa_mple.com',
    '.user@example.com',
    'user.@example.com',
    'first..last@example.com',
    'usér@example.com',
    'user@exámple.com',
  ])('should reject invalid email: %s', (email) => {
    expect(isValidEmail(email)).toBe(false);
  });

  it('should reject a domain label longer than 63 characters', () => {
    expect(isValidEmail(`user@${'a'.repeat(64)}.com`)).toBe(false);
  });

  it('should reject leading and trailing whitespace', () => {
    expect(isValidEmail(' user@gmail.com')).toBe(false);
    expect(isValidEmail('user@gmail.com ')).toBe(false);
  });
});

/**
 * Trims surrounding ASCII whitespace and lowercases an email address.
 * This function does not validate email syntax.
 */
export function normalizeEmail(email: string): string {
  return email.replace(/^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g, '').toLowerCase();
}

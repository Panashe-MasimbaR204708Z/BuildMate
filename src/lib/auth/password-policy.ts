// Password rules, following NIST SP 800-63B: a minimum length, no composition rules, and a block list
// of very common passwords. No runtime dependencies, so it can be unit tested.

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

const COMMON = new Set(
  [
    'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'p@ssw0rd', 'letmein', 'welcome',
    'welcome1', 'welcome123', 'qwerty', 'qwertyuiop', 'qwerty123', 'qwertyuiop12', 'asdfghjkl', 'zxcvbnm', 'iloveyou',
    'admin', 'admin123', 'administrator', 'changeme', 'trustno1', 'letmein123', 'monkey', 'dragon', 'football', 'baseball',
    'abc123', 'abcdefghijkl', '123456', '1234567', '12345678', '123456789', '1234567890', '123456789012', '111111111111',
    '000000000000', 'aaaaaaaaaaaa', 'passwordpassword', 'adminadminadmin', 'buildmate', 'buildmate123', 'buildmatebuildmate',
  ].map((p) => p.replace(/[^a-z0-9]/g, '')),
);

const strip = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function isSequence(s: string): boolean {
  if (s.length < 8) return false;
  let up = true;
  let down = true;
  for (let i = 1; i < s.length; i++) {
    const d = s.charCodeAt(i) - s.charCodeAt(i - 1);
    if (d !== 1) up = false;
    if (d !== -1) down = false;
  }
  return up || down;
}

/** Returns a message for a rejected password, or null if it is acceptable. */
export function checkPassword(password: string, email = ''): string | null {
  const length = [...password].length;
  if (length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters. A few random words joined together works well.`;
  if (length > MAX_PASSWORD_LENGTH) return `Use at most ${MAX_PASSWORD_LENGTH} characters.`;
  const plain = strip(password);
  if (COMMON.has(plain)) return 'That password is on lists of passwords attackers try first. Choose something else.';
  if (new Set([...plain]).size <= 2) return 'That password repeats too few characters.';
  if (isSequence(plain)) return 'That password is a simple sequence. Choose something less predictable.';
  const local = strip(email.split('@')[0] ?? '');
  if (local.length >= 4 && plain.includes(local)) return 'The password should not contain your email address.';
  if (plain.includes('buildmate')) return 'The password should not contain the site name.';
  return null;
}

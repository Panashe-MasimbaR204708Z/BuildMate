// Sets or resets an admin password from the command line. This is the recovery route when the owner is
// locked out, because email reset is not available (Resend only delivers to your own address until you
// verify a domain).
//
//   node scripts/admin-password.mjs --email you@example.com              local database
//   node scripts/admin-password.mjs --email you@example.com --remote     deployed database
//   add --reset-2fa to also turn off two-factor and delete the recovery codes
//   add --create-owner to create the owner account when none exists yet
//
// The password is typed at a hidden prompt, or taken from NEW_PASSWORD for scripted use.
// The hash uses AUTH_SECRET as its pepper, so AUTH_SECRET must match the deployment: it is read from the
// environment, or for local use from .dev.vars. With --remote, set AUTH_SECRET in your shell first.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { hashPassword, parseIterations } from '../src/lib/auth/password-core.ts';
import { checkPassword } from '../src/lib/auth/password-policy.ts';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

const email = (value('email') ?? '').trim().toLowerCase();
if (!/^[^\s@'"\\;]{1,64}@[^\s@'"\\;]+\.[^\s@'"\\;]{2,}$/.test(email) || email.length > 120) fail('Give a valid address with --email you@example.com');
const remote = flag('remote');

// Local use reads .dev.vars. With --remote it reads .prod.vars (git-ignored, kept beside the project).
function devVar(name) {
  if (process.env[name]) return process.env[name];
  const source = remote ? '.prod.vars' : '.dev.vars';
  if (!existsSync(source)) return undefined;
  const line = readFileSync(source, 'utf8').split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim();
}

const secret = devVar('AUTH_SECRET');
if (!secret || secret.length < 32) fail(remote ? 'Set AUTH_SECRET in your shell to the same value as the deployed secret (at least 32 characters).' : 'AUTH_SECRET is missing from .dev.vars (at least 32 characters).');
const iterations = parseIterations(devVar('PASSWORD_ITERATIONS'));

async function readPassword() {
  if (process.env.NEW_PASSWORD) return process.env.NEW_PASSWORD;
  if (!process.stdin.isTTY) fail('No terminal for the password prompt. Set NEW_PASSWORD for scripted use.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => (s.includes('\n') || s.includes('\r') ? process.stdout.write(s) : undefined);
  const ask = (q) => new Promise((resolve) => { process.stdout.write(q); rl.question('', resolve); });
  const first = await ask('New password: ');
  const second = await ask('Repeat the password: ');
  rl.close();
  if (first !== second) fail('The two passwords do not match.');
  return first;
}

const password = await readPassword();
const problem = checkPassword(password, email);
if (problem) fail(problem);

const hash = await hashPassword(password, secret, iterations);
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;

let sql;
if (flag('create-owner')) {
  sql = [
    `INSERT INTO admin_users (email, password_hash, role, password_changed_at) SELECT ${q(email)}, ${q(hash)}, 'owner', datetime('now') WHERE NOT EXISTS (SELECT 1 FROM admin_users);`,
    `INSERT INTO admin_audit (email, event, detail) SELECT ${q(email)}, 'owner_created', 'from the command line' WHERE EXISTS (SELECT 1 FROM admin_users WHERE email = ${q(email)} AND role = 'owner');`,
  ].join('\n');
} else {
  sql = [
    `UPDATE admin_users SET password_hash = ${q(hash)}, failed_attempts = 0, locked_until = NULL, password_changed_at = datetime('now')${flag('reset-2fa') ? ", totp_enabled = 0, totp_secret_sealed = NULL, totp_last_step = 0" : ''} WHERE email = ${q(email)};`,
    flag('reset-2fa') ? `DELETE FROM admin_recovery_codes WHERE user_id IN (SELECT id FROM admin_users WHERE email = ${q(email)});` : '',
    `DELETE FROM admin_sessions WHERE user_id IN (SELECT id FROM admin_users WHERE email = ${q(email)});`,
    `INSERT INTO admin_audit (user_id, email, event, detail) SELECT id, email, 'password_changed', 'reset from the command line' FROM admin_users WHERE email = ${q(email)};`,
  ].filter(Boolean).join('\n');
}

const dir = mkdtempSync(path.join(tmpdir(), 'buildmate-'));
const file = path.join(dir, 'change.sql');
writeFileSync(file, sql + '\n');
try {
  const result = spawnSync(`npx wrangler d1 execute buildmate ${remote ? '--remote' : '--local'} --file "${file}"`, { shell: true, stdio: 'inherit' });
  if (result.status !== 0) fail('wrangler could not run the change.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\nDone. If ${email} exists, the password is changed, the account is unlocked and every session of it is signed out.`);
console.log('If it did not exist nothing was changed. Use --create-owner on a site with no accounts.');

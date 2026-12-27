// Admin accounts: owner setup, sign-in, lockout, two-factor, recovery codes, password change, invitations,
// roles, demo isolation and command-line recovery.
// Usage: node scripts/e2e-auth.mjs [base]
// LOCAL ONLY. It wipes every admin account first (npm run db:reset:auth) and reads OWNER_SETUP_CODE from .dev.vars.
import { chromium, request } from 'playwright-core';
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { totpCode } from '../src/lib/auth/totp-core.ts';

const base = process.argv[2] ?? 'http://localhost:4321';
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
  console.error('Refusing to run: this test wipes admin accounts and only runs against localhost.');
  process.exit(2);
}

let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) failed++;
};

const devVars = readFileSync('.dev.vars', 'utf8');
const SETUP = /^OWNER_SETUP_CODE=(.+)$/m.exec(devVars)?.[1]?.trim();
if (!SETUP) {
  console.error('OWNER_SETUP_CODE is missing from .dev.vars');
  process.exit(2);
}

const sql = (statement) => {
  const out = execSync(`npx wrangler d1 execute buildmate --local --json --command "${statement}"`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return JSON.parse(out.slice(out.indexOf('[')))[0]?.results ?? [];
};
const clearLimits = () => sql(`DELETE FROM rate_limits WHERE key LIKE 'signin%' OR key LIKE 'signup%' OR key LIKE 'mfa%' OR key LIKE 'invite%' OR key LIKE 'account%' OR key LIKE 'users%'`);
const unlock = (email) => sql(`UPDATE admin_users SET failed_attempts = 0, locked_until = NULL WHERE email = '${email}'`);

execSync('npm run db:reset:auth', { stdio: 'ignore' });
execSync('npm run db:reset', { stdio: 'ignore' });

const OWNER = 'owner@example.com';
const PASS1 = 'correct horse battery staple';
const PASS2 = 'plum ladder orbit window';
const PASS3 = 'violet harbour kettle morning';

const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
const watch = (page) => {
  page.on('console', (m) => m.type() === 'error' && !/(40\d|42\d|429|50\d)/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
};
const newPage = async (opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
  const page = await ctx.newPage();
  watch(page);
  return { ctx, page };
};
const fill = async (page, label, text) => page.getByLabel(label, { exact: true }).fill(text);
const bodyText = async (page) => (await page.locator('main').innerText()).replace(/\s+/g, ' ');

async function signIn(page, email, password) {
  await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
  await fill(page, 'Email', email);
  await fill(page, 'Password', password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForLoadState('networkidle');
}

// ---- Before any account exists ---------------------------------------------------------------------
const anon = await request.newContext({ baseURL: base, maxRedirects: 0 });
{
  const { page } = await newPage();
  await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
  const t = await bodyText(page);
  check('with no accounts, the login page says so and offers owner signup', t.includes('No account has been created yet') && (await page.getByRole('link', { name: 'Create the owner account' }).count()) === 1);
  check('the demo login is still offered', (await page.getByRole('button', { name: 'Enter the demo admin' }).count()) === 1);
  check('no password form is shown while there are no accounts', (await page.getByLabel('Password', { exact: true }).count()) === 0);

  for (const path of ['/admin/account', '/admin/account/two-factor', '/admin/users', '/admin/login/verify']) {
    const res = await anon.get(path);
    check(`anonymous ${path} is sent away`, res.status() === 303 || res.status() === 302, `${res.status()} ${res.headers()['location']}`);
  }

  // Signup validation.
  await page.getByRole('link', { name: 'Create the owner account' }).click();
  await page.waitForURL('**/admin/signup');
  const submit = async (vals) => {
    await fill(page, 'Setup code', vals.setup);
    await fill(page, 'Your email', vals.email);
    await fill(page, 'Password', vals.password);
    await fill(page, 'Repeat the password', vals.confirm);
    await page.getByRole('button', { name: 'Create the owner account' }).click();
    await page.waitForLoadState('networkidle');
  };
  await submit({ setup: 'wrong-code-entirely', email: OWNER, password: PASS1, confirm: PASS1 });
  check('a wrong setup code is refused', (await bodyText(page)).includes('That setup code is not right.'));
  await submit({ setup: SETUP, email: 'not-an-email', password: PASS1, confirm: PASS1 });
  check('an invalid email is refused', (await bodyText(page)).includes('Enter a valid email address.'));
  await submit({ setup: SETUP, email: OWNER, password: 'short', confirm: 'short' });
  check('a short password is refused', (await bodyText(page)).includes('at least 12 characters'));
  await submit({ setup: SETUP, email: OWNER, password: 'password1234', confirm: 'password1234' });
  check('a common password is refused', (await bodyText(page)).includes('lists of passwords'));
  await submit({ setup: SETUP, email: OWNER, password: PASS1, confirm: PASS1 + 'x' });
  check('mismatched passwords are refused', (await bodyText(page)).includes('do not match'));
  check('nothing was created by the failed attempts', sql('SELECT COUNT(*) AS n FROM admin_users')[0].n === 0);
  check('the signup form never echoes a password back', (await page.getByLabel('Password', { exact: true }).inputValue()) === '');
}

// ---- Two people try to claim the site at the same moment ---------------------------------------------
{
  clearLimits();
  const emails = ['a1@example.com', 'a2@example.com', 'a3@example.com', 'a4@example.com', 'a5@example.com'];
  const results = await Promise.all(
    // Each request gets its own cookie jar, like five different visitors.
    emails.map(async (email) => {
      const visitor = await request.newContext({ baseURL: base, maxRedirects: 0 });
      return visitor.post('/admin/signup', { headers: { Origin: base }, form: { setup: SETUP, email, password: PASS1, confirm: PASS1 } });
    }),
  );
  const winners = results.filter((r) => (r.headers()['location'] ?? '').includes('/admin/account/two-factor'));
  check('five simultaneous signups create exactly one owner', winners.length === 1 && sql('SELECT COUNT(*) AS n FROM admin_users')[0].n === 1, `${winners.length} winners`);
  const cookie = winners[0]?.headers()['set-cookie'] ?? '';
  check('the session cookie is HttpOnly and SameSite=Lax', /HttpOnly/i.test(cookie) && /SameSite=Lax/i.test(cookie), cookie.replace(/bm_admin=[0-9a-f]+/, 'bm_admin=…'));
  const row = sql("SELECT email, role FROM admin_users")[0];
  check('that account is the owner', row.role === 'owner', row.email);
  const closed = await anon.get('/admin/signup');
  check('signup is closed once an account exists', closed.status() === 302 && closed.headers()['location'] === '/admin/login', `${closed.status()} ${closed.headers()['location']}`);
  // Rename the winner so the rest of the test knows the address.
  sql(`UPDATE admin_users SET email = '${OWNER}'`);
  check('the stored hash is salted PBKDF2 with the iteration count inside', /^pbkdf2-sha256\$\d+\$/.test(sql('SELECT password_hash AS h FROM admin_users')[0].h));
  check('the password itself is not stored anywhere in the row', !JSON.stringify(sql('SELECT * FROM admin_users')).includes(PASS1));
}

// ---- Signing in -------------------------------------------------------------------------------------------
let ownerCtx;
{
  clearLimits();
  const { page } = await newPage();
  await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
  check('with an account, the login page shows the password form and no signup link', (await page.getByLabel('Password', { exact: true }).count()) === 1 && (await page.getByRole('link', { name: 'Create the owner account' }).count()) === 0);

  await signIn(page, 'nobody@example.com', PASS1);
  const unknown = (await page.locator('[role=alert]').innerText()).trim();
  await signIn(page, OWNER, 'a completely wrong password');
  const wrong = (await page.locator('[role=alert]').innerText()).trim();
  check('unknown email and wrong password give the same message', unknown === wrong && unknown.length > 20, wrong);
  check('the message does not reveal which part was wrong', !/no such|unknown email|not registered|incorrect password/i.test(wrong));

  // Lockout after five failures.
  for (let i = 0; i < 4; i++) await signIn(page, OWNER, `wrong password number ${i}`);
  const locked = sql(`SELECT failed_attempts AS f, locked_until AS l FROM admin_users`)[0];
  check('five wrong passwords lock the account', locked.f >= 5 && !!locked.l, JSON.stringify(locked));
  await signIn(page, OWNER, PASS1);
  check('a locked account refuses even the right password, with the same message', (await page.locator('[role=alert]').innerText()).trim() === wrong);
  check('lockout is recorded in the audit trail', sql("SELECT COUNT(*) AS n FROM admin_audit WHERE event = 'login_locked'")[0].n >= 1);
  unlock(OWNER);

  // A planted session id must not survive signing in.
  const planted = 'f'.repeat(64);
  await page.context().addCookies([{ name: 'bm_admin', value: planted, url: base }]);
  await signIn(page, OWNER, PASS1);
  await page.waitForURL('**/admin');
  const after = (await page.context().cookies()).find((c) => c.name === 'bm_admin');
  check('signing in issues a new session id (no session fixation)', !!after && after.value !== planted && after.value.length === 64);
  check('the cookie is HttpOnly and SameSite=Lax', !!after && after.httpOnly && after.sameSite === 'Lax');
  check('the dashboard shows who is signed in', (await page.getByTestId('who').innerText()) === OWNER && (await page.locator('body').innerText()).includes(`Signed in as ${OWNER}`));
  check('the owner sees Account and Users in the menu', (await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Users' }).count()) === 1 && (await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Account' }).count()) === 1);
  const headers = (await page.request.get(`${base}/admin/account`)).headers();
  check('account pages are never cached or indexed', headers['cache-control'] === 'no-store' && /noindex/.test(headers['x-robots-tag'] ?? ''));
  ownerCtx = page.context();
  const forgedOrigin = await anon.post('/admin/login', { headers: { Origin: 'https://evil.example' }, form: { email: OWNER, password: PASS1 } });
  check('a sign-in form posted from another site is refused', forgedOrigin.status() === 403, `${forgedOrigin.status()}`);
}

// ---- Two-factor setup -------------------------------------------------------------------------------------------
let secret = '';
let recovery = [];
let setupStep = 0;
{
  const page = await ownerCtx.newPage();
  watch(page);
  await page.goto(`${base}/admin/account`, { waitUntil: 'networkidle' });
  check('the account page shows email, role and hashing rounds', (await bodyText(page)).includes(OWNER) && /Owner/.test(await bodyText(page)) && /20,000 hashing rounds/.test(await bodyText(page)));
  await page.getByRole('link', { name: 'Turn on two-factor' }).click();
  await page.waitForURL('**/two-factor');
  check('setup shows a QR code and a typed-in key', (await page.locator('svg').count()) >= 1 && /^[A-Z2-7 ]{39}$/.test(await page.getByTestId('manual-key').innerText()));
  secret = (await page.getByTestId('manual-key').innerText()).replace(/\s/g, '');
  const now = () => Math.floor(Date.now() / 1000);
  setupStep = Math.floor(now() / 30);

  await fill(page, 'Six-digit code', '000000');
  await page.getByRole('button', { name: 'Turn on two-factor' }).click();
  await page.waitForLoadState('networkidle');
  check('a wrong code does not turn it on', (await bodyText(page)).includes('That code is not right') && sql('SELECT totp_enabled AS e FROM admin_users')[0].e === 0);
  check('the same key stays on screen after a wrong code', (await page.getByTestId('manual-key').innerText()).replace(/\s/g, '') === secret);

  await fill(page, 'Six-digit code', await totpCode(secret, setupStep * 30));
  await page.getByRole('button', { name: 'Turn on two-factor' }).click();
  await page.getByTestId('recovery-codes').waitFor();
  recovery = await page.getByTestId('recovery-codes').locator('li').allInnerTexts();
  check('turning it on shows eight one-time recovery codes', recovery.length === 8 && recovery.every((c) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(c.trim())));
  recovery = recovery.map((c) => c.trim());
  const stored = sql('SELECT totp_secret_sealed AS s, totp_enabled AS e FROM admin_users')[0];
  check('the seed is stored encrypted, not in the clear', stored.e === 1 && !!stored.s && !stored.s.includes(secret) && stored.s.startsWith('v1.'));
  check('recovery codes are stored hashed', !JSON.stringify(sql('SELECT code_hash FROM admin_recovery_codes')).includes(recovery[0].replace('-', '')) && sql('SELECT COUNT(*) AS n FROM admin_recovery_codes')[0].n === 8);
  await page.close();
}

// ---- Signing in with two-factor ------------------------------------------------------------------------------------
{
  clearLimits();
  const now = () => Math.floor(Date.now() / 1000);
  const { ctx, page } = await newPage();
  await signIn(page, OWNER, PASS1);
  await page.waitForURL('**/admin/login/verify');
  check('after the password, a code is asked for', (await bodyText(page)).includes('One more step'));
  const pending = await page.request.get(`${base}/admin`, { maxRedirects: 0 });
  check('a half-signed-in session cannot open the admin', pending.status() === 303 && pending.headers()['location'] === '/admin/login', `${pending.status()}`);
  const pendingAccount = await page.request.get(`${base}/admin/account`, { maxRedirects: 0 });
  check('nor the account pages', pendingAccount.status() === 303);

  await fill(page, 'Code', '123456');
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.waitForLoadState('networkidle');
  check('a wrong code is refused and counts the tries left', /4 tries left/.test(await bodyText(page)));

  // The setup code was already used in this 30 second step, so it must not work again.
  const reused = await totpCode(secret, setupStep * 30);
  await fill(page, 'Code', reused);
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.waitForLoadState('networkidle');
  check('a code that was already used is refused (no replay)', (await bodyText(page)).includes('not right'));

  // The next step's code is within the allowed drift and has not been used.
  await fill(page, 'Code', await totpCode(secret, (setupStep + 1) * 30));
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.waitForURL('**/admin');
  check('a fresh code completes the sign-in', (await page.getByTestId('who').innerText()) === OWNER);
  await ctx.close();

  // Replaying that same code in a new sign-in fails.
  const second = await newPage();
  await signIn(second.page, OWNER, PASS1);
  await fill(second.page, 'Code', await totpCode(secret, (setupStep + 1) * 30));
  await second.page.getByRole('button', { name: 'Verify' }).click();
  await second.page.waitForLoadState('networkidle');
  check('the code just used cannot sign in a second session', (await bodyText(second.page)).includes('not right'));

  // Recovery code.
  await fill(second.page, 'Code', recovery[0].toLowerCase());
  await second.page.getByRole('button', { name: 'Verify' }).click();
  await second.page.waitForURL('**/admin');
  check('a recovery code signs in (typed in lower case)', true);
  check('recovery-code use is recorded', sql("SELECT COUNT(*) AS n FROM admin_audit WHERE event = 'mfa_recovery_used'")[0].n === 1);
  await second.ctx.close();

  const third = await newPage();
  await signIn(third.page, OWNER, PASS1);
  await fill(third.page, 'Code', recovery[0]);
  await third.page.getByRole('button', { name: 'Verify' }).click();
  await third.page.waitForLoadState('networkidle');
  check('a recovery code works only once', (await bodyText(third.page)).includes('not right'));
  await third.ctx.close();

  // Five wrong codes end the attempt and lock the account.
  unlock(OWNER);
  clearLimits();
  const fourth = await newPage();
  await signIn(fourth.page, OWNER, PASS1);
  for (let i = 0; i < 5; i++) {
    if (!/\/login\/verify$/.test(fourth.page.url())) break;
    await fill(fourth.page, 'Code', '000000');
    await fourth.page.getByRole('button', { name: 'Verify' }).click();
    await fourth.page.waitForLoadState('networkidle');
  }
  check('five wrong codes send you back to the start', /\/admin\/login/.test(fourth.page.url()) && !/verify/.test(fourth.page.url()), fourth.page.url());
  check('and the account is locked for a while', sql('SELECT locked_until AS l FROM admin_users')[0].l !== null);
  await fourth.ctx.close();
  unlock(OWNER);
  clearLimits();
}

// ---- Account page: password change, turning two-factor off ---------------------------------------------------------------
{
  // Turn two-factor off first, so the rest of the flows are simpler to drive. This uses the session that
  // was signed in when two-factor was set up, because a code can only be used once per 30 seconds.
  const a = { ctx: ownerCtx, page: await ownerCtx.newPage() };
  watch(a.page);
  await a.page.goto(`${base}/admin/account/two-factor`, { waitUntil: 'networkidle' });
  await fill(a.page, 'Confirm with your password', 'not my password at all');
  await a.page.getByRole('button', { name: 'Turn off two-factor' }).click();
  await a.page.waitForLoadState('networkidle');
  check('turning two-factor off needs the right password', (await bodyText(a.page)).includes('That password is not right') && sql('SELECT totp_enabled AS e FROM admin_users')[0].e === 1);
  await fill(a.page, 'Confirm with your password', PASS1);
  await a.page.getByRole('button', { name: 'Turn off two-factor' }).click();
  await a.page.getByText('Two-factor sign-in is now off.').waitFor();
  check('with the right password it turns off and clears the codes', sql('SELECT totp_enabled AS e FROM admin_users')[0].e === 0 && sql('SELECT COUNT(*) AS n FROM admin_recovery_codes')[0].n === 0);
  await a.ctx.close();

  // Two sessions, then change the password in one.
  const one = await newPage();
  const two = await newPage();
  await signIn(one.page, OWNER, PASS1);
  await signIn(two.page, OWNER, PASS1);
  await one.page.goto(`${base}/admin/account`, { waitUntil: 'networkidle' });
  const change = async (cur, next, rep) => {
    await fill(one.page, 'Current password', cur);
    await fill(one.page, 'New password', next);
    await fill(one.page, 'Repeat the new password', rep);
    await one.page.getByRole('button', { name: 'Change password' }).click();
    await one.page.waitForLoadState('networkidle');
  };
  await change('the wrong current password', PASS2, PASS2);
  check('the current password is checked', (await bodyText(one.page)).includes('not your current password'));
  await change(PASS1, 'short', 'short');
  check('the new password must pass the rules', (await bodyText(one.page)).includes('at least 12'));
  await change(PASS1, PASS2, PASS2 + '!');
  check('the new password must be repeated correctly', (await bodyText(one.page)).includes('do not match'));
  await change(PASS1, PASS1, PASS1);
  check('the new password must differ from the old one', (await bodyText(one.page)).includes('must be different'));
  await change(PASS1, PASS2, PASS2);
  await one.page.getByText('Password changed. Your other sessions were signed out.').waitFor();
  check('the page you changed it on stays signed in', (await one.page.getByTestId('who').innerText()) === OWNER);
  await two.page.goto(`${base}/admin/account`, { waitUntil: 'networkidle' });
  check('every other session is signed out', /\/admin\/login/.test(two.page.url()));
  check('the change is recorded', sql("SELECT COUNT(*) AS n FROM admin_audit WHERE event = 'password_changed'")[0].n === 1);

  const old = await newPage();
  await signIn(old.page, OWNER, PASS1);
  check('the old password no longer works', (await old.page.locator('[role=alert]').count()) === 1);
  await signIn(old.page, OWNER, PASS2);
  check('the new password works', (await old.page.getByTestId('who').innerText()) === OWNER);
  await old.ctx.close();

  // Sign out everywhere.
  await one.page.goto(`${base}/admin/account`, { waitUntil: 'networkidle' });
  await one.page.getByRole('button', { name: 'Sign out everywhere' }).click();
  await one.page.waitForURL('**/admin/login?everywhere=1');
  check('sign out everywhere ends this session too', (await bodyText(one.page)).includes('signed out of every session') && sql('SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id IS NOT NULL')[0].n === 0);
  await one.ctx.close();
  await two.ctx.close();
}

// ---- Invitations and roles ---------------------------------------------------------------------------------------------------
{
  clearLimits();
  const o = await newPage();
  await signIn(o.page, OWNER, PASS2);
  await o.page.goto(`${base}/admin/users`, { waitUntil: 'networkidle' });
  check('the owner can open the users page', (await o.page.locator('main h1').innerText()) === 'Users');

  await fill(o.page, 'Their email', 'not-an-email');
  await o.page.getByRole('button', { name: 'Create invitation link' }).click();
  check('an invalid invitation email is refused', (await bodyText(o.page)).includes('Enter a valid email address.'));
  await fill(o.page, 'Their email', OWNER);
  await o.page.getByRole('button', { name: 'Create invitation link' }).click();
  check('inviting an existing account is refused', (await bodyText(o.page)).includes('already exists'));

  await fill(o.page, 'Their email', 'Helper@Example.com');
  await o.page.getByRole('button', { name: 'Create invitation link' }).click();
  await o.page.getByTestId('invite-link').waitFor();
  const link = (await o.page.getByTestId('invite-link').innerText()).trim();
  check('an invitation link is shown once', /\/admin\/invite\/[0-9a-f]{64}$/.test(link));
  check('only a hash of the token is stored', !JSON.stringify(sql('SELECT * FROM admin_invites')).includes(link.split('/').pop()));
  check('the invitation email is stored in lower case', sql('SELECT email FROM admin_invites')[0].email === 'helper@example.com');
  await o.page.goto(base + '/admin/users', { waitUntil: 'networkidle' }); // a reload would re-send the form
  check('the link is not shown again after a reload', (await o.page.getByTestId('invite-link').count()) === 0 && (await bodyText(o.page)).includes('helper@example.com'));

  // The invited person.
  const h = await newPage();
  await h.page.goto(link, { waitUntil: 'networkidle' });
  check('the invitation page shows the fixed email and no email field', (await bodyText(h.page)).includes('helper@example.com') && (await h.page.getByLabel('Email', { exact: true }).count()) === 0);
  await fill(h.page, 'Choose a password', 'short');
  await fill(h.page, 'Repeat the password', 'short');
  await h.page.getByRole('button', { name: 'Create my account' }).click();
  check('invited users follow the same password rules', (await bodyText(h.page)).includes('at least 12'));
  await fill(h.page, 'Choose a password', PASS3);
  await fill(h.page, 'Repeat the password', PASS3);
  await h.page.getByRole('button', { name: 'Create my account' }).click();
  await h.page.waitForURL('**/two-factor?welcome=1');
  check('accepting signs the new admin in and suggests two-factor', (await bodyText(h.page)).includes('strongly recommended'));
  check('the new account has the admin role, not owner', sql("SELECT role FROM admin_users WHERE email = 'helper@example.com'")[0].role === 'admin');

  const reuse = await newPage();
  await reuse.page.goto(link, { waitUntil: 'networkidle' });
  check('an invitation link works only once', (await bodyText(reuse.page)).includes('This link does not work'));
  await reuse.ctx.close();
  const bad = await anon.get(`/admin/invite/${'0'.repeat(64)}`);
  check('a made-up invitation link does not work', bad.status() === 200 && (await bad.text()).includes('This link does not work'));

  // Roles.
  await h.page.goto(`${base}/admin/users`, { waitUntil: 'networkidle' });
  check('an admin cannot open the users page', /\/admin\?notice=owner/.test(h.page.url()) && (await bodyText(h.page)).includes('Only the owner'), h.page.url());
  check('an admin sees Account but not Users in the menu', (await h.page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Users' }).count()) === 0 && (await h.page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Account' }).count()) === 1);
  const forgedInvite = await h.page.request.post(`${base}/admin/users`, { form: { intent: 'invite', email: 'sneaky@example.com' }, headers: { Origin: base }, maxRedirects: 0 });
  check('an admin cannot create invitations by posting directly', forgedInvite.status() === 303 && sql("SELECT COUNT(*) AS n FROM admin_invites WHERE email = 'sneaky@example.com'")[0].n === 0, `${forgedInvite.status()}`);

  // Expired invitations.
  await fill(o.page, 'Their email', 'late@example.com');
  await o.page.getByRole('button', { name: 'Create invitation link' }).click();
  const lateLink = (await o.page.getByTestId('invite-link').innerText()).trim();
  sql("UPDATE admin_invites SET expires_at = datetime('now', '-1 minute') WHERE email = 'late@example.com'");
  const late = await newPage();
  await late.page.goto(lateLink, { waitUntil: 'networkidle' });
  check('an expired invitation does not work', (await bodyText(late.page)).includes('This link does not work'));
  await late.ctx.close();

  // Revoking.
  await fill(o.page, 'Their email', 'revoked@example.com');
  await o.page.getByRole('button', { name: 'Create invitation link' }).click();
  const revokedLink = (await o.page.getByTestId('invite-link').innerText()).trim();
  await o.page.getByRole('button', { name: 'Revoke invitation for revoked@example.com' }).click();
  await o.page.getByText('Invitation revoked.').waitFor();
  const revoked = await newPage();
  await revoked.page.goto(revokedLink, { waitUntil: 'networkidle' });
  check('a revoked invitation does not work', (await bodyText(revoked.page)).includes('This link does not work'));
  await revoked.ctx.close();

  // Disabling and enabling.
  await o.page.goto(`${base}/admin/users`, { waitUntil: 'networkidle' });
  await o.page.getByRole('button', { name: 'Disable helper@example.com' }).click();
  await o.page.getByText('Account disabled and signed out.').waitFor();
  await h.page.goto(`${base}/admin/account`, { waitUntil: 'networkidle' });
  check('a disabled account is signed out at once', /\/admin\/login/.test(h.page.url()));
  await signIn(h.page, 'helper@example.com', PASS3);
  check('and cannot sign in', (await h.page.locator('[role=alert]').count()) === 1);
  await o.page.getByRole('button', { name: 'Enable helper@example.com' }).click();
  await o.page.getByText('Account enabled.').waitFor();
  await signIn(h.page, 'helper@example.com', PASS3);
  check('an enabled account can sign in again', (await h.page.getByTestId('who').innerText()) === 'helper@example.com');
  await h.ctx.close();

  // The owner cannot be disabled, even by posting the right form.
  const ownerId = sql("SELECT id FROM admin_users WHERE role = 'owner'")[0].id;
  await o.page.request.post(`${base}/admin/users`, { form: { intent: 'disable', id: String(ownerId) }, headers: { Origin: base } });
  check('the owner account cannot be disabled', sql('SELECT disabled FROM admin_users WHERE role = \'owner\'')[0].disabled === 0);
  check('the users page lists activity', (await bodyText(o.page)).includes('Invitation created'));
  await o.ctx.close();
}

// ---- The demo session has no account --------------------------------------------------------------------------------------------
{
  const { page } = await newPage();
  await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Enter the demo admin' }).click();
  await page.waitForURL('**/admin');
  check('the demo session shows a demo banner and no account menu', (await page.locator('body').innerText()).includes('Demo admin.') && (await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Account' }).count()) === 0 && (await page.getByTestId('who').innerText()) === 'Demo session');
  for (const path of ['/admin/account', '/admin/users', '/admin/account/two-factor']) {
    await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
    check(`the demo session cannot open ${path}`, /\/admin\?notice=account/.test(page.url()) && (await bodyText(page)).includes('no account'), page.url());
  }
  const post = await page.request.post(`${base}/admin/users`, { form: { intent: 'invite', email: 'demo-invite@example.com' }, headers: { Origin: base }, maxRedirects: 0 });
  check('the demo session cannot create invitations either', post.status() === 303 && sql("SELECT COUNT(*) AS n FROM admin_invites WHERE email = 'demo-invite@example.com'")[0].n === 0);
}

// ---- Accessibility of the new pages --------------------------------------------------------------------------------------------------
{
  const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
  const scan = async (page, label) => {
    await page.evaluate(axeSource);
    const result = await page.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    const detail = result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(' ')}`).join('; ');
    check(`no accessibility violations on ${label}`, result.violations.length === 0, detail);
  };
  clearLimits();
  const { ctx, page } = await newPage();
  await page.goto(`${base}/admin/login`, { waitUntil: 'networkidle' });
  await scan(page, 'sign-in');
  await signIn(page, OWNER, 'wrong password here!');
  await scan(page, 'sign-in with an error');
  await signIn(page, OWNER, PASS2);
  for (const [path, label] of [['/admin/account', 'account'], ['/admin/account/two-factor', 'two-factor setup'], ['/admin/users', 'users']]) {
    await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
    await scan(page, label);
  }
  await ctx.close();
  const anonPage = await newPage();
  await anonPage.page.goto(`${base}/admin/invite/${'1'.repeat(64)}`, { waitUntil: 'networkidle' });
  await scan(anonPage.page, 'a dead invitation link');
  await anonPage.ctx.close();
}

// ---- Command-line recovery ---------------------------------------------------------------------------------------------------------------------
{
  // Turn two-factor on again so the reset has something to clear.
  sql("UPDATE admin_users SET totp_enabled = 1, totp_secret_sealed = 'v1.x.y' WHERE role = 'owner'");
  const run = spawnSync('node scripts/admin-password.mjs --email OWNER@example.com --reset-2fa', { shell: true, env: { ...process.env, NEW_PASSWORD: 'recovered passphrase for the shop' }, encoding: 'utf8' });
  check('the recovery script runs', run.status === 0, (run.stderr || run.stdout).split('\n').filter(Boolean).slice(-1)[0]);
  check('it clears two-factor and sessions when asked', sql('SELECT totp_enabled AS e FROM admin_users WHERE role = \'owner\'')[0].e === 0 && sql("SELECT COUNT(*) AS n FROM admin_sessions WHERE user_id = (SELECT id FROM admin_users WHERE role = 'owner')")[0].n === 0);
  const weak = spawnSync('node scripts/admin-password.mjs --email owner@example.com', { shell: true, env: { ...process.env, NEW_PASSWORD: 'password1234' }, encoding: 'utf8' });
  check('the recovery script applies the same password rules', weak.status !== 0 && /lists of passwords/.test(weak.stderr));
  const badEmail = spawnSync(`node scripts/admin-password.mjs --email "x';DROP TABLE admin_users;--@example.com"`, { shell: true, env: { ...process.env, NEW_PASSWORD: 'recovered passphrase for the shop' }, encoding: 'utf8' });
  check('and rejects a hostile email argument', badEmail.status !== 0 && sql('SELECT COUNT(*) AS n FROM admin_users')[0].n >= 1);
  clearLimits();
  const { ctx, page } = await newPage();
  await signIn(page, OWNER, 'recovered passphrase for the shop');
  check('after recovery the new password signs in', (await page.getByTestId('who').innerText()) === OWNER);
  await ctx.close();
  const stale = await newPage();
  await signIn(stale.page, OWNER, PASS2);
  check('and the old password does not', (await stale.page.locator('[role=alert]').count()) === 1);
  await stale.ctx.close();
}

// ---- Sign-in rate limit per connection ---------------------------------------------------------------------------------------------------------------
{
  clearLimits();
  const api = await request.newContext({ baseURL: base, maxRedirects: 0, extraHTTPHeaders: { Origin: base } });
  let limited = 0;
  for (let i = 0; i < 24; i++) {
    const res = await api.post('/admin/login', { form: { email: `probe${i}@example.com`, password: 'probing password here' } });
    if (res.status() === 429) limited++;
  }
  check('sign-in attempts are limited to 20 an hour per connection', limited >= 3 && limited <= 4, `${limited} refused of 24`);
  clearLimits();
}

check('no unexpected console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
execSync('npm run db:reset:auth', { stdio: 'ignore' });
process.exit(failed ? 1 : 0);

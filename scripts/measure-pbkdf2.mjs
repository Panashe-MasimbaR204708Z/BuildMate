// Measures how long password hashing takes on this machine, to help choose PASSWORD_ITERATIONS.
// Usage: node scripts/measure-pbkdf2.mjs
//
// Cloudflare Workers allows at most 100,000 PBKDF2 iterations, and the Free plan gives each request 10 ms
// of CPU. This reports the time of one hash on your computer. Production CPUs differ, so treat the numbers
// as a guide and check the Workers dashboard for "exceeded CPU" errors after deploying.
import { hashPassword } from '../src/lib/auth/password-core.ts';

const pepper = 'measure-only-pepper-0123456789abcdef0123456789abcdef';
console.log('iterations   median ms (of 9)');
for (const n of [10_000, 20_000, 30_000, 60_000, 100_000]) {
  await hashPassword('warm up', pepper, n);
  const times = [];
  for (let i = 0; i < 9; i++) {
    const t = performance.now();
    await hashPassword('a typical long password', pepper, n);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  console.log(`${String(n).padStart(10)}   ${times[4].toFixed(1)}`);
}

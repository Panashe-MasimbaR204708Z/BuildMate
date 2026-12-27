import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayBounds, formatLongDate, isIsoDate, todayUtc } from '../src/lib/dates.ts';

test('isIsoDate accepts real dates only', () => {
  for (const ok of ['2026-12-26', '2024-02-29', '2000-01-01']) assert.equal(isIsoDate(ok), true, ok);
  for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', '26-12-26', '2026-12-26T00:00', '', null, undefined, 'today']) {
    assert.equal(isIsoDate(bad), false, String(bad));
  }
});

test('addDays crosses month, year and leap-day boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2025-02-28', 1), '2025-03-01');
  assert.equal(addDays('2026-03-15', -6), '2026-03-09');
});

test('dayBounds is a half-open UTC day', () => {
  assert.deepEqual(dayBounds('2026-12-26'), { start: '2026-12-26 00:00:00', end: '2026-12-27 00:00:00' });
  assert.deepEqual(dayBounds('2026-12-31'), { start: '2026-12-31 00:00:00', end: '2027-01-01 00:00:00' });
});

test('todayUtc uses UTC, not local time', () => {
  assert.equal(todayUtc(new Date('2026-12-26T23:59:59Z')), '2026-12-26');
  assert.equal(todayUtc(new Date('2026-12-27T00:00:00Z')), '2026-12-27');
});

test('formatLongDate is stable', () => {
  // Punctuation after the weekday differs between ICU versions, so match the parts.
  assert.match(formatLongDate('2026-12-26'), /^Saturday,? 26 December 2026$/);
});

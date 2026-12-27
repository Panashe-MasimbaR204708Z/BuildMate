import test from 'node:test';
import assert from 'node:assert/strict';
import { cuftToM3, formatNumber, lineVolume, m3ToCuft, M3_PER_CUFT, totalVolume } from '../src/lib/units.ts';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('the conversion factor is exactly 0.3048 cubed', () => {
  assert.equal(M3_PER_CUFT, 0.3048 ** 3);
  close(M3_PER_CUFT, 0.028316846592, 1e-15);
});

test('known conversions', () => {
  close(cuftToM3(1), 0.028316846592);
  close(cuftToM3(100), 2.8316846592);
  close(cuftToM3(35.3146667), 1, 1e-6); // about 35.3147 ft³ in one m³
  close(cuftToM3(0), 0);
});

test('conversion round-trips', () => {
  for (const v of [0.292, 1.681, 3.6, 123.456]) close(m3ToCuft(cuftToM3(v)), v, 1e-9);
});

test('lineVolume multiplies by quantity and skips lines with no volume', () => {
  const v = lineVolume({ qty: 3, volumeCuft: 1.681 });
  assert.ok(v);
  close(v.cuft, 5.043);
  close(v.m3, 5.043 * M3_PER_CUFT);
  assert.equal(lineVolume({ qty: 2, volumeCuft: null }), null);
});

test('totalVolume sums unrounded cubic feet and counts lines without a volume', () => {
  const t = totalVolume([
    { qty: 2, volumeCuft: 0.292 },
    { qty: 1, volumeCuft: 1.681 },
    { qty: 4, volumeCuft: null },
  ]);
  close(t.cuft, 2.265);
  close(t.m3, 2.265 * M3_PER_CUFT);
  assert.equal(t.linesWithoutVolume, 1);
});

test('formatNumber uses fixed decimals and separators', () => {
  assert.equal(formatNumber(1234.5678, 3), '1,234.568');
  assert.equal(formatNumber(0.0283168, 3), '0.028');
  assert.equal(formatNumber(M3_PER_CUFT, 7), '0.0283168');
  assert.equal(formatNumber(0, 1), '0.0');
});

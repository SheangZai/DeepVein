import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliveryFor, validZone } from '../src/dates.ts';
import { deliveryEmail } from '../src/emails.ts';

const at = (s: string) => Date.parse(s);
const iso = (n: number) => new Date(n).toISOString();

test('December goes to the end of next year', () => {
  const d = deliveryFor(at('2026-12-29T04:00:00Z'), 'Asia/Kuala_Lumpur');
  assert.equal(d.year, 2027);
  assert.equal(iso(d.deliverAt), '2027-12-31T10:00:00.000Z');
});
test('January goes to the end of the same year', () => {
  assert.equal(deliveryFor(at('2027-01-02T00:00:00Z'), 'America/New_York').year, 2027);
  assert.equal(iso(deliveryFor(at('2027-01-02T00:00:00Z'), 'America/New_York').deliverAt), '2027-12-31T23:00:00.000Z');
});
test("the year follows the writer's own clock at midnight", () => {
  const now = at('2026-12-31T17:00:00Z'); // already 2027 in Malaysia, still 2026 in London
  assert.equal(deliveryFor(now, 'Asia/Kuala_Lumpur').year, 2027);
  assert.equal(deliveryFor(now, 'Europe/London').year, 2027);
});
test('bad zones fall back', () => {
  assert.equal(validZone('Mars/Base'), 'Asia/Kuala_Lumpur');
  assert.equal(validZone(null), 'Asia/Kuala_Lumpur');
});
test('message text is escaped in the email', () => {
  const e = deliveryEmail({ url: 'https://x.test/m/a', year: 2027, body: '<img src=x onerror=1>', hasAudio: false, writtenOn: '29 December 2026' });
  assert.ok(!e.html.includes('<img'));
});

import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { ago, deliveryFor, validZone } from '../src/dates.ts';
import { signedText, validSignature } from '../src/billplz.ts';
import { deliveryEmail } from '../src/emails.ts';

const at = (s: string) => Date.parse(s);
const iso = (n: number) => new Date(n).toISOString();

test('December goes to the end of next year', () => {
  const d = deliveryFor(at('2026-12-29T04:00:00Z'), 'Asia/Kuala_Lumpur')!;
  assert.equal(d.openOn, '2027-12-31');
  assert.equal(iso(d.deliverAt), '2027-12-31T10:00:00.000Z');
});
test('January goes to the end of the same year', () => {
  assert.equal(deliveryFor(at('2027-01-02T00:00:00Z'), 'America/New_York')!.openOn, '2027-12-31');
  assert.equal(iso(deliveryFor(at('2027-01-02T00:00:00Z'), 'America/New_York')!.deliverAt), '2027-12-31T23:00:00.000Z');
});
test("the year follows the writer's own clock at midnight", () => {
  const now = at('2026-12-31T17:00:00Z'); // already 2027 in Malaysia, still 2026 in London
  assert.equal(deliveryFor(now, 'Asia/Kuala_Lumpur')!.openOn, '2027-12-31');
  assert.equal(deliveryFor(now, 'Europe/London')!.openOn, '2027-12-31');
});
test('bad zones fall back', () => {
  assert.equal(validZone('Mars/Base'), 'Asia/Kuala_Lumpur');
  assert.equal(validZone(null), 'Asia/Kuala_Lumpur');
});
test('message text is escaped in the email', () => {
  const e = deliveryEmail({ url: 'https://x.test/m/a', name: '<b>T</b>', ago: 'one year ago', openOn: '2027-12-31', body: '<img src=x onerror=1>', hasAudio: false, writtenOn: '29 December 2026' });
  assert.ok(!e.html.includes('<img') && !e.html.includes('<b>'));
});
test('chosen dates open at 6 pm local time, up to a year away', () => {
  const now = at('2026-12-29T04:00:00Z'), kl = 'Asia/Kuala_Lumpur';
  assert.equal(iso(deliveryFor(now, kl, '2027-12-29')!.deliverAt), '2027-12-29T10:00:00.000Z');
  assert.equal(iso(deliveryFor(now, 'Europe/London', '2027-06-29')!.deliverAt), '2027-06-29T17:00:00.000Z');
  for (const bad of ['2028-01-01', '2031-12-29', '2026-12-29', '2020-01-01', '2027-02-30', 'soon']) assert.equal(deliveryFor(now, kl, bad), null, bad);
});
test('the letter greets by name, or as me', () => {
  const base = { url: 'u', openOn: '2027-12-31', body: 'Hi', hasAudio: false, writtenOn: '29 December 2026', ago: 'one year ago' };
  assert.ok(deliveryEmail({ ...base, name: 'Timothy' }).text.startsWith('Dear Timothy,\n\nHi\n\nFrom,\nTimothy, one year ago'));
  assert.ok(deliveryEmail({ ...base, name: '' }).text.startsWith('Dear me,\n\nHi\n\nFrom,\nme, one year ago'));
});
test('the sign-off matches the wait', async () => {
  const cases: [number, string][] = [[1, 'one day ago'], [13, '13 days ago'], [21, 'three weeks ago'], [182, 'six months ago'], [365, 'one year ago'], [367, 'one year ago'], [1096, 'three years ago'], [1826, 'five years ago']];
  const page = new Function(`${await readFile('public/days.js', 'utf8')}; return Days;`)();
  for (const [days, want] of cases) { assert.equal(ago(days), want); assert.equal(page.ago(days), want); }
});
test("New Year's Eve is always allowed, and otherwise the limit is one year", () => {
  const kl = 'Asia/Kuala_Lumpur';
  assert.ok(deliveryFor(at('2026-12-29T04:00:00Z'), kl, '2027-12-31'));
  assert.ok(deliveryFor(at('2027-03-10T04:00:00Z'), kl, '2028-03-10'));
  assert.equal(deliveryFor(at('2027-03-10T04:00:00Z'), kl, '2028-03-11'), null);
});
test("payment signatures follow Billplz's rules", async () => {
  const fields: [string, string][] = [['paid', 'true'], ['Amount', '500'], ['id', 'abc'], ['url', '']];
  assert.equal(signedText(fields), 'Amount500|idabc|paidtrue|url');
  const sig = createHmac('sha256', 'secret').update(signedText(fields)).digest('hex');
  assert.equal(await validSignature([...fields, ['x_signature', sig]], 'secret'), true);
  assert.equal(await validSignature([...fields, ['x_signature', sig]], 'other'), false);
  assert.equal(await validSignature([['paid', 'true'], ['x_signature', sig]], 'secret'), false);
  assert.equal(await validSignature(fields, 'secret'), false);
});
test('a gift is signed by its sender', () => {
  const e = deliveryEmail({ url: 'u', openOn: '2027-12-31', name: 'Mum', from: 'Timothy', body: 'Hi', hasAudio: false, writtenOn: '29 December 2026', ago: 'one year ago' });
  assert.equal(e.subject, 'A letter from Timothy, one year ago');
  assert.ok(e.text.startsWith('Dear Mum,\n\nHi\n\nFrom,\nTimothy, one year ago'));
});

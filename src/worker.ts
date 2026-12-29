import { ago, deletedOn, deliveryFor, KEEP_DAYS, longDate, validZone } from './dates.ts';
import { type BillplzEnv, canPay, createBill, deleteBill, getBill, validSignature } from './billplz.ts';
import { confirmEmail, deliveryEmail, giftPaidEmail } from './emails.ts';

interface Env extends BillplzEnv {
  ASSETS: Fetcher;
  DB: D1Database;
  AUDIO: R2Bucket;
  EMAIL: { send(m: Record<string, unknown>): Promise<{ messageId: string }> };
  LIMITER: { limit(o: { key: string }): Promise<{ success: boolean }> };
  SITE_URL: string;
  FROM_EMAIL: string;
  REPLY_TO: string;
  GIFT_SEN: number;
  PAY_WITH: string;
}

interface Message {
  id: string; view_key: string; confirm_key: string; email: string; name: string; body: string; audio_type: string | null;
  created_at: number; deliver_at: number; open_on: string;
  confirm_sent_at: number | null; confirmed_at: number | null; delivered_at: number | null; attempts: number; confirm_attempts: number; remind: number;
  to_email: string | null; from_name: string; amount: number | null; bill_id: string | null; bill_url: string | null; paid_at: number | null;
}

const MAX_TEXT = 5000;
const MAX_NAME = 40;
const MAX_AUDIO = 4 * 1024 * 1024;
const AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'];
const PER_EMAIL_PER_DAY = 3;
const MAX_ATTEMPTS = 8;
const CLAIM_MS = 30 * 60_000;
const DAY = 86_400_000;
const UNPAID_DAYS = 31;
/** Sending has paused for everyone, so stop the batch and try again on the next run. */
const PAUSE_CODES = ['E_DAILY_LIMIT_EXCEEDED', 'E_RATE_LIMIT_EXCEEDED', 'E_ACCOUNT_SUSPENDED', 'E_EMAIL_SENDING_NOT_READY',
  'E_SENDER_DOMAIN_NOT_AVAILABLE', 'E_SENDER_DOMAIN_NOT_CONFIGURED', 'E_RECIPIENT_PLAN_RESTRICTED'];

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const fail = (status: number, error: string) => json({ error }, status);
const newKey = () => {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
};

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    try {
      return await route(req, url, env);
    } catch (e) {
      console.error(e);
      return fail(500, 'Something went wrong on our side. Try again in a minute.');
    }
  },
  async scheduled(_c, env, ctx) {
    // Deliveries go first so that they get the day's email allowance.
    ctx.waitUntil((async () => { await deliverDue(env); await sendWaitingConfirmations(env); await cleanUp(env); })());
  },
} satisfies ExportedHandler<Env>;

async function route(req: Request, url: URL, env: Env): Promise<Response> {
  const [, a, b, c, d] = url.pathname.split('/');

  if (a === 'party') return Response.redirect(`${url.origin}/game/`, 302);
  if (a === 'm' || a === 'confirm' || a === 'gift' || a === 'stop') return privatePage(url, env);
  if (a !== 'api') return env.ASSETS.fetch(req);

  // Called by Billplz's servers, so it proves itself with a signature instead.
  if (b === 'billplz' && req.method === 'POST') return paymentCallback(req, env);

  if (req.method !== 'GET') {
    const origin = req.headers.get('origin');
    if (origin && origin !== url.origin) return fail(403, 'This request came from another site.');
    const ip = req.headers.get('cf-connecting-ip') ?? 'local';
    if (!(await env.LIMITER.limit({ key: ip })).success) return fail(429, 'Too many tries. Wait a minute, then try again.');
  }

  if (b === 'messages' && !c && req.method === 'POST') return create(req, env);
  if (b === 'config') return json({ gifts: canPay(env), giftSen: env.GIFT_SEN, payWith: env.PAY_WITH });
  if (b === 'gifts' && c && req.method === 'GET') return giftStatus(c, env);
  if (b === 'stop' && c && req.method === 'POST') return stopReminders(c, env);
  if (b === 'confirm' && c && req.method === 'POST') return confirm(c, env);
  if (b === 'messages' && c) {
    const m = await env.DB.prepare('SELECT * FROM messages WHERE view_key = ?').bind(c).first<Message>();
    if (!m) return fail(404, "There's no message at this link. It may have been deleted.");
    if (!d && req.method === 'GET') return view(m);
    if (!d && req.method === 'DELETE') return remove(m, env);
    if (d === 'audio' && req.method === 'GET') return audio(req, m, env);
    if (d === 'resend' && req.method === 'POST') return resend(m, env);
  }
  return fail(404, 'Not found.');
}

/** The key in the address opens the message, so keep it out of search engines and referrers. */
async function privatePage(url: URL, env: Env) {
  const page = await env.ASSETS.fetch(new URL('/message', url.origin));
  const res = new Response(page.body, page);
  res.headers.set('referrer-policy', 'no-referrer');
  res.headers.set('x-robots-tag', 'noindex');
  res.headers.set('cache-control', 'no-store, no-transform');
  return res;
}

const nameFrom = (form: FormData, field: string) => String(form.get(field) ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, MAX_NAME);
const validEmail = (s: string) => s.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/.test(s);

async function create(req: Request, env: Env) {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_AUDIO + 100_000) return fail(413, 'That recording is too large. Record a shorter one.');
  let form: FormData;
  try { form = await req.formData(); } catch { return fail(400, "The message didn't arrive in one piece. Try again."); }

  const body = String(form.get('body') ?? '').replace(/\r\n/g, '\n').trim();
  const name = nameFrom(form, 'name');
  const gift = form.get('gift') === '1';
  const toEmail = gift ? String(form.get('to_email') ?? '').trim().toLowerCase() : null;
  const fromName = gift ? nameFrom(form, 'from_name') : '';
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const file = form.get('audio') as unknown;
  const clip = file instanceof File && file.size > 0 ? file : null;
  const audioType = clip ? clip.type.split(';')[0] : null;

  const once = String(form.get('once') ?? '');
  if (once && !/^[\w-]{16,64}$/.test(once)) return fail(400, "The message didn't arrive in one piece. Try again.");
  const saved = () => env.DB.prepare('SELECT * FROM messages WHERE once = ?').bind(once).first<Message>();
  if (once) { const m = await saved(); if (m) return receipt(m, env); }

  if (!body && !clip) return fail(400, 'Write or record something first.');
  if (body.length > MAX_TEXT) return fail(400, `Keep it under ${MAX_TEXT} characters.`);
  if (gift && !canPay(env)) return fail(503, "Gifts aren't available right now. You can still write to yourself.");
  if (gift && !name) return fail(400, 'Add the name of the person this is for.');
  if (gift && !fromName) return fail(400, 'Add your name, so they know who wrote it.');
  if (gift && !validEmail(toEmail!)) return fail(400, "Their email address doesn't look right. Check it and try again.");
  if (!validEmail(email)) return fail(400, "That email address doesn't look right. Check it and try again.");
  if (clip && !AUDIO_TYPES.includes(audioType!)) return fail(400, "This recording format isn't supported. Try another browser.");
  if (clip && clip.size > MAX_AUDIO) return fail(413, 'That recording is too large. Record a shorter one.');

  const now = Date.now();
  const when = deliveryFor(now, validZone(form.get('zone')), String(form.get('date') ?? ''));
  if (!when) return fail(400, 'Pick a date from tomorrow up to a year away.');
  const { openOn, deliverAt } = when;
  const recent = await env.DB.prepare('SELECT count(*) AS n FROM messages WHERE email = ? AND created_at > ? AND (to_email IS NULL OR paid_at IS NOT NULL)').bind(email, now - DAY).first<{ n: number }>();
  if ((recent?.n ?? 0) >= PER_EMAIL_PER_DAY) return fail(429, `This address has ${PER_EMAIL_PER_DAY} new messages already today. Come back tomorrow.`);

  const id = crypto.randomUUID();
  const viewKey = newKey();
  if (clip) await env.AUDIO.put(id, await clip.arrayBuffer(), { httpMetadata: { contentType: audioType! } });
  try {
    await env.DB.prepare('INSERT INTO messages (id, view_key, confirm_key, email, name, body, audio_type, created_at, deliver_at, open_on, remind, to_email, from_name, amount, once) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, viewKey, newKey(), email, name, body, audioType, now, deliverAt, openOn, form.get('remind') === '1' ? 1 : 0, toEmail, fromName, gift ? env.GIFT_SEN : null, once || null).run();
  } catch (e) {
    if (clip) await env.AUDIO.delete(id);
    // The first try may have been saved while this one was on its way.
    const m = once ? await saved() : null;
    if (m) return receipt(m, env);
    throw e;
  }
  const m = await env.DB.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first<Message>();
  if (gift) return startPayment(m!, env);
  const confirmationSent = (await sendConfirmation(m!, env)) === 'sent';
  return receipt({ ...m!, confirm_sent_at: confirmationSent ? now : null }, env);
}

function receipt(m: Message, env: Env) {
  if (m.to_email) return m.bill_url ? json({ payUrl: m.bill_url }, 201) : fail(503, 'The payment page is still opening. Try again in a moment.');
  return json({ key: m.view_key, url: `${env.SITE_URL}/m/${m.view_key}`, openOn: m.open_on, deliverAt: m.deliver_at, confirmationSent: m.confirm_sent_at !== null }, 201);
}

async function startPayment(m: Message, env: Env) {
  try {
    const bill = await createBill(env, {
      email: m.email, name: m.from_name, amount: m.amount!, reference: m.id,
      description: `Deepvein gift letter, opens ${longDate(m.open_on)}`,
      callback: `${env.SITE_URL}/api/billplz`, redirect: `${env.SITE_URL}/gift/${m.id}`,
    });
    await env.DB.prepare('UPDATE messages SET bill_id = ?, bill_url = ? WHERE id = ?').bind(bill.id, bill.url, m.id).run();
    return json({ payUrl: bill.url }, 201);
  } catch (e) {
    console.error(e);
    await erase([m.id], env);
    return fail(502, "The payment page couldn't open. You haven't been charged. Try again in a minute.");
  }
}

async function paymentCallback(req: Request, env: Env) {
  if (!canPay(env)) return fail(404, 'Not found.');
  const fields = [...new URLSearchParams(await req.text())] as [string, string][];
  if (!(await validSignature(fields, env.BILLPLZ_SIGNATURE!))) return fail(403, 'Bad signature.');
  const bill = Object.fromEntries(fields);
  if (bill.paid === 'true') await markPaid(bill.id, Number(bill.paid_amount), env);
  return json({ ok: true });
}

/** Safe to call twice for one bill: only the first call finds the row unpaid. */
async function markPaid(billId: string, sen: number, env: Env): Promise<boolean> {
  const m = await env.DB.prepare('UPDATE messages SET paid_at = ? WHERE bill_id = ? AND paid_at IS NULL AND amount <= ? RETURNING *')
    .bind(Date.now(), billId, sen).first<Message>();
  if (m) await sendConfirmation(m, env);
  else console.warn('payment matched no unpaid gift', billId, sen);
  return m !== null;
}

/** The page people land on after paying. It asks Billplz directly in case the callback is late. */
async function giftStatus(id: string, env: Env) {
  const m = await env.DB.prepare('SELECT * FROM messages WHERE id = ? AND to_email IS NOT NULL').bind(id).first<Message>();
  if (!m) return fail(404, "There's no gift at this address. It may have been deleted.");
  let paid = m.paid_at !== null;
  if (!paid && m.bill_id && canPay(env)) {
    try {
      const bill = await getBill(env, m.bill_id);
      if (bill.paid) { await markPaid(m.bill_id, Number(bill.paid_amount), env); paid = true; }
    } catch (e) { console.error(e); }
  }
  return json({ paid, openOn: m.open_on, to: m.name, ...(paid ? {} : { payUrl: m.bill_url }) });
}

async function stopReminders(key: string, env: Env) {
  await env.DB.prepare('DELETE FROM reminders WHERE stop_key = ?').bind(key).run();
  return json({ stopped: true });
}

async function erase(ids: string[], env: Env) {
  if (!ids.length) return;
  await env.AUDIO.delete(ids);
  await env.DB.batch(ids.map((id) => env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(id)));
}

const agoFor = (m: Message) => ago(Math.round((m.deliver_at - m.created_at) / DAY));

function view(m: Message) {
  const open = Date.now() >= m.deliver_at;
  return json({
    open, openOn: m.open_on, deletedOn: deletedOn(m.open_on), deliverAt: m.deliver_at, createdAt: m.created_at, confirmed: m.confirmed_at !== null, gift: m.to_email !== null,
    ...(open ? { name: m.name, from: m.from_name, ago: agoFor(m), body: m.body, hasAudio: m.audio_type !== null } : {}),
  });
}

async function audio(req: Request, m: Message, env: Env) {
  if (Date.now() < m.deliver_at) return fail(403, 'This message is still sealed.');
  if (!m.audio_type) return fail(404, 'This message has no recording.');
  // Safari only plays audio from servers that answer range requests.
  const ranged = req.headers.has('range');
  const obj = await env.AUDIO.get(m.id, ranged ? { range: req.headers } : undefined);
  if (!obj) return fail(404, 'This recording is missing.');
  const h = new Headers({ 'content-type': m.audio_type, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
  const r = obj.range as { offset?: number; length?: number } | undefined;
  if (ranged && r) {
    const start = r.offset ?? 0;
    const length = r.length ?? obj.size - start;
    h.set('content-range', `bytes ${start}-${start + length - 1}/${obj.size}`);
    h.set('content-length', String(length));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('content-length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

async function remove(m: Message, env: Env) {
  await erase([m.id], env);
  return json({ deleted: true });
}

async function confirm(key: string, env: Env) {
  const m = await env.DB.prepare('UPDATE messages SET confirmed_at = coalesce(confirmed_at, ?) WHERE confirm_key = ? RETURNING *')
    .bind(Date.now(), key).first<Message>();
  if (!m) return fail(404, "This confirmation link doesn't work any more. The message may have been deleted.");
  // Only a confirmed address joins the list, so nobody can sign up someone else.
  if (m.remind) {
    await env.DB.prepare('INSERT INTO reminders (email, stop_key, added_at) VALUES (?,?,?) ON CONFLICT (email) DO NOTHING').bind(m.email, newKey(), Date.now()).run();
    await env.DB.prepare('UPDATE messages SET remind = 0 WHERE id = ?').bind(m.id).run();
  }
  return json({ openOn: m.open_on, remind: !!m.remind, ...(m.to_email ? { gift: true, to: m.name, url: `${env.SITE_URL}/m/${m.view_key}` } : {}) });
}

async function resend(m: Message, env: Env) {
  if (m.confirmed_at) return fail(409, 'This address is already confirmed.');
  if (m.confirm_sent_at && Date.now() - m.confirm_sent_at < DAY) return fail(429, 'We already sent one in the last 24 hours. Check your spam folder.');
  const ok = (await sendConfirmation(m, env)) === 'sent';
  return ok ? json({ sent: true }) : fail(503, "The email couldn't go out just now. Try again later.");
}

async function sendConfirmation(m: Message, env: Env): Promise<'sent' | 'failed' | 'paused'> {
  try {
    await env.EMAIL.send({
      from: { email: env.FROM_EMAIL, name: 'Deepvein' }, replyTo: env.REPLY_TO, to: m.email,
      ...(m.to_email ? giftPaidEmail : confirmEmail)({ url: `${env.SITE_URL}/confirm/${m.confirm_key}`, openOn: m.open_on, to: m.name, toEmail: m.to_email ?? '', sen: m.amount ?? 0 }),
    });
    await env.DB.prepare('UPDATE messages SET confirm_sent_at = ?, last_error = NULL WHERE id = ?').bind(Date.now(), m.id).run();
    return 'sent';
  } catch (e) {
    return noteFailure(m, e, env, 'confirm_attempts');
  }
}

async function noteFailure(m: Message, e: unknown, env: Env, counter: 'attempts' | 'confirm_attempts' = 'attempts'): Promise<'failed' | 'paused'> {
  const code = (e as { code?: string }).code ?? String(e).slice(0, 200);
  console.error('email failed', m.id, code);
  const paused = PAUSE_CODES.includes(code);
  // A pause isn't this message's fault, so it doesn't use up one of its attempts.
  await env.DB.prepare(`UPDATE messages SET claimed_at = NULL, ${counter} = ${counter} + ?, last_error = ? WHERE id = ?`).bind(paused ? 0 : 1, code, m.id).run();
  return paused ? 'paused' : 'failed';
}

async function sendWaitingConfirmations(env: Env) {
  const { results } = await env.DB.prepare(
    'SELECT * FROM messages WHERE confirm_sent_at IS NULL AND confirmed_at IS NULL AND confirm_attempts < ? AND (to_email IS NULL OR paid_at IS NOT NULL) AND created_at < ? AND deliver_at > ? ORDER BY created_at LIMIT 100',
  ).bind(MAX_ATTEMPTS, Date.now() - 60_000, Date.now()).all<Message>();
  for (const m of results) if ((await sendConfirmation(m, env)) === 'paused') return;
}

export async function deliverDue(env: Env) {
  const now = Date.now();
  // Claiming rows first stops two overlapping runs from sending the same message twice.
  const { results } = await env.DB.prepare(
    `UPDATE messages SET claimed_at = ?1 WHERE id IN (
       SELECT id FROM messages WHERE deliver_at <= ?1 AND delivered_at IS NULL
         AND CASE WHEN to_email IS NULL THEN confirmed_at ELSE paid_at END IS NOT NULL
         AND attempts < ?2 AND (claimed_at IS NULL OR claimed_at < ?3) ORDER BY deliver_at, created_at LIMIT 200)
     RETURNING *`,
  ).bind(now, MAX_ATTEMPTS, now - CLAIM_MS).all<Message>();

  let paused = false;
  for (let i = 0; i < results.length; i += 5) {
    const group = results.slice(i, i + 5);
    if (paused) {
      await env.DB.batch(group.map((m) => env.DB.prepare('UPDATE messages SET claimed_at = NULL WHERE id = ?').bind(m.id)));
      continue;
    }
    const outcomes = await Promise.all(group.map((m) => deliver(m, env)));
    paused = outcomes.includes('paused');
  }
}

async function deliver(m: Message, env: Env) {
  const writtenOn = new Date(m.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  try {
    await env.EMAIL.send({
      from: { email: env.FROM_EMAIL, name: 'Deepvein' }, replyTo: env.REPLY_TO, to: m.to_email ?? m.email,
      ...deliveryEmail({ from: m.from_name, url: `${env.SITE_URL}/m/${m.view_key}`, openOn: m.open_on, name: m.name, body: m.body, hasAudio: m.audio_type !== null, writtenOn, ago: agoFor(m) }),
    });
  } catch (e) {
    return noteFailure(m, e, env);
  }
  await env.DB.prepare('UPDATE messages SET delivered_at = ?, last_error = NULL WHERE id = ?').bind(Date.now(), m.id).run();
  return 'sent' as const;
}

/** Opened messages stay up for 90 days. Gifts nobody paid for go once their bill has expired. */
async function cleanUp(env: Env) {
  const { results } = await env.DB.prepare('SELECT id, bill_id, paid_at FROM messages WHERE (deliver_at < ? AND (to_email IS NULL OR paid_at IS NOT NULL)) OR (to_email IS NOT NULL AND paid_at IS NULL AND created_at < ?) LIMIT 100')
    .bind(Date.now() - (KEEP_DAYS + 1) * DAY, Date.now() - UNPAID_DAYS * DAY).all<{ id: string; bill_id: string | null; paid_at: number | null }>();
  // Close open bills first, so nobody can pay for a letter that's gone.
  for (const r of results) if (r.bill_id && !r.paid_at) await deleteBill(env, r.bill_id).catch((e) => console.error(e));
  await erase(results.map((r) => r.id), env);
}

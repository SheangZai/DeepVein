/** Billplz takes the payment on its own page (FPX and e-wallets), then calls us back. Docs: https://support.billplz.com/api */
export interface BillplzEnv {
  BILLPLZ_URL: string;
  BILLPLZ_KEY?: string;
  BILLPLZ_SIGNATURE?: string;
  BILLPLZ_COLLECTION?: string;
}

/** Gifts stay hidden on the site until all three secrets are set. */
export const canPay = (env: BillplzEnv) => !!(env.BILLPLZ_KEY && env.BILLPLZ_SIGNATURE && env.BILLPLZ_COLLECTION);

export interface Bill { id: string; url: string; paid: boolean; paid_amount: number | string }

async function call(env: BillplzEnv, method: string, path: string, body?: Record<string, string>): Promise<Bill> {
  const res = await fetch(`${env.BILLPLZ_URL}${path}`, {
    method,
    headers: { authorization: `Basic ${btoa(`${env.BILLPLZ_KEY}:`)}` },
    body: body && new URLSearchParams(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Billplz ${method} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export const createBill = (env: BillplzEnv, o: { email: string; name: string; amount: number; description: string; callback: string; redirect: string; reference: string }) =>
  call(env, 'POST', '/bills', {
    collection_id: env.BILLPLZ_COLLECTION!, email: o.email, name: o.name, amount: String(o.amount), description: o.description,
    callback_url: o.callback, redirect_url: o.redirect, reference_1_label: 'Letter', reference_1: o.reference,
  });
export const getBill = (env: BillplzEnv, id: string) => call(env, 'GET', `/bills/${encodeURIComponent(id)}`);
export const deleteBill = (env: BillplzEnv, id: string) => call(env, 'DELETE', `/bills/${encodeURIComponent(id)}`);

/** Every field except x_signature as "keyvalue", sorted ignoring case, joined with "|". */
export const signedText = (fields: [string, string][]) =>
  fields.filter(([k]) => k !== 'x_signature').map(([k, v]) => k + v)
    .sort((a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }).join('|');

export async function validSignature(fields: [string, string][], secret: string): Promise<boolean> {
  const hex = fields.find(([k]) => k === 'x_signature')?.[1] ?? '';
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', key, bytes, enc.encode(signedText(fields)));
}

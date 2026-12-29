import { deletedOn, longDate } from './dates.ts';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const shell = (inner: string) => `<!doctype html><html><body style="margin:0;background:#ffc93c;padding:32px 16px;font:17px/1.6 Helvetica,Arial,sans-serif;color:#1d1a4b">
<div style="max-width:520px;margin:0 auto;background:#fff;padding:32px">${inner}</div>
<p style="max-width:520px;margin:16px auto 0;font-size:13px">Sent by Deepvein, deepvein.app</p></body></html>`;

const button = (href: string, label: string) =>
  `<p style="margin:28px 0"><a href="${esc(href)}" style="background:#1d1a4b;color:#fff;padding:14px 22px;text-decoration:none;font-weight:bold;display:inline-block">${esc(label)}</a></p>`;

export function confirmEmail(o: { url: string; openOn: string }) {
  return {
    subject: `Confirm your message for ${longDate(o.openOn)}`,
    text: `Someone, hopefully you, sealed a message on Deepvein to be sent to this address on ${longDate(o.openOn)}.\n\nConfirm it here:\n${o.url}\n\nIf this wasn't you, ignore this email and nothing will be sent.`,
    html: shell(
      `<p style="margin-top:0">Someone, hopefully you, sealed a message on Deepvein to be sent to this address on ${longDate(o.openOn)}.</p>${button(o.url, 'Confirm my message')}<p style="margin-bottom:0">If this wasn't you, ignore this email and nothing will be sent.</p>`,
    ),
  };
}

/** Laid out as a letter: greeting, their words, sign-off. */
export function deliveryEmail(o: { url: string; openOn: string; name: string; body: string; hasAudio: boolean; writtenOn: string; ago: string }) {
  const name = o.name || 'me';
  const words = o.body || 'I recorded something for you. Have a listen.';
  const action = o.hasAudio ? 'Listen to your recording' : 'Open it on Deepvein';
  const footer = `You sealed this letter on ${o.writtenOn}. It stays on Deepvein until ${deletedOn(o.openOn)}, then it's deleted.${o.openOn.endsWith('-12-31') ? ' Happy New Year.' : ''}`;
  return {
    subject: `A letter from you, ${o.ago}`,
    text: `Dear ${name},\n\n${words}\n\nFrom,\n${name}, ${o.ago}\n\n${action}:\n${o.url}\n\n${footer}`,
    html: shell(
      `<div style="font:20px/1.65 Georgia,serif"><p style="margin:0 0 20px">Dear ${esc(name)},</p><div style="white-space:pre-wrap">${esc(words)}</div><p style="margin:28px 0 0">From,<br>${esc(name)}, ${esc(o.ago)}</p></div>${button(o.url, action)}<p style="margin-bottom:0;font-size:15px;color:#5b5880">${esc(footer)}</p>`,
    ),
  };
}

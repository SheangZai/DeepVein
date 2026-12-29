import { deletedOn, longDate } from './dates.ts';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const shell = (inner: string) => `<!doctype html><html><body style="margin:0;background:#ffc93c;padding:32px 16px;font:17px/1.6 Helvetica,Arial,sans-serif;color:#1d1a4b">
<div style="max-width:520px;margin:0 auto;background:#fff;padding:32px">${inner}</div>
<p style="max-width:520px;margin:16px auto 0;font-size:13px">Write your next letter at <a href="https://deepvein.app" style="color:#1d1a4b">deepvein.app</a></p></body></html>`;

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

/** Receipt for a gift. Its button proves the address, then shows the sender's private link. */
export function giftPaidEmail(o: { url: string; openOn: string; to: string; toEmail: string; sen: number }) {
  const line = `We received your RM${(o.sen / 100).toFixed(2)}. Your letter to ${o.to} is sealed, and we'll email it to ${o.toEmail} on ${longDate(o.openOn)} at 6 pm.`;
  const more = "Get your private link if you want to delete the letter before then. If the address is wrong, email timothy.devstudio@gmail.com and we'll help.";
  return {
    subject: `Your letter to ${o.to} is sealed`,
    text: `${line}\n\nGet your private link:\n${o.url}\n\n${more}`,
    html: shell(`<p style="margin-top:0">${esc(line)}</p>${button(o.url, 'Get my private link')}<p style="margin-bottom:0;font-size:15px;color:#5b5880">${esc(more)}</p>`),
  };
}

/** Laid out as a letter: greeting, their words, sign-off. */
export function deliveryEmail(o: { url: string; openOn: string; name: string; from?: string; body: string; hasAudio: boolean; writtenOn: string; ago: string }) {
  const name = o.name || 'me';
  const from = o.from || name;
  const words = o.body || 'I recorded something for you. Have a listen.';
  const action = o.hasAudio ? (o.from ? 'Listen to the recording' : 'Listen to your recording') : 'Open it on Deepvein';
  const footer = `${o.from ? `${o.from} sealed this letter for you` : 'You sealed this letter'} on ${o.writtenOn}. It stays on Deepvein until ${deletedOn(o.openOn)}, then it's deleted.${o.openOn.endsWith('-12-31') ? ' Happy New Year.' : ''}${o.from ? " If you didn't want this letter, tell us at timothy.devstudio@gmail.com." : ''}`;
  return {
    subject: `A letter from ${o.from || 'you'}, ${o.ago}`,
    text: `Dear ${name},\n\n${words}\n\nFrom,\n${from}, ${o.ago}\n\n${action}:\n${o.url}\n\n${footer}`,
    html: shell(
      `<div style="font:20px/1.65 Georgia,serif"><p style="margin:0 0 20px">Dear ${esc(name)},</p><div style="white-space:pre-wrap">${esc(words)}</div><p style="margin:28px 0 0">From,<br>${esc(from)}, ${esc(o.ago)}</p></div>${button(o.url, action)}<p style="margin-bottom:0;font-size:15px;color:#5b5880">${esc(footer)}</p>`,
    ),
  };
}

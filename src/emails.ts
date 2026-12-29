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

export function deliveryEmail(o: { url: string; openOn: string; body: string; hasAudio: boolean; writtenOn: string }) {
  const listen = o.hasAudio ? 'Listen to your recording' : 'Open it on Deepvein';
  return {
    subject: `Your message from ${o.writtenOn}`,
    text: `You wrote this to yourself on ${o.writtenOn}.\n\n${o.body}${o.body ? '\n\n' : ''}${listen}:\n${o.url}\n\nYour message stays on Deepvein until ${deletedOn(o.openOn)}, then it's deleted.${o.openOn.endsWith('-12-31') ? ' Happy New Year.' : ''}`,
    html: shell(
      `<p style="margin-top:0">You ${o.body ? 'wrote' : 'recorded'} this to yourself on ${esc(o.writtenOn)}.</p>${
        o.body ? `<div style="font:19px/1.65 Georgia,serif;white-space:pre-wrap;margin:24px 0">${esc(o.body)}</div>` : ''
      }${button(o.url, listen)}<p style="margin-bottom:0">Your message stays on Deepvein until ${deletedOn(o.openOn)}, then it's deleted.${o.openOn.endsWith('-12-31') ? ' Happy New Year.' : ''}</p>`,
    ),
  };
}

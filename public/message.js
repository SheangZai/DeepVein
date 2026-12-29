{
  const $ = (id) => document.getElementById(id);
  const [, kind, key] = location.pathname.split('/');
  const api = `/api/messages/${encodeURIComponent(key)}`;
  const say = (title, text = '') => { $('title').textContent = title; $('text').textContent = text; $('actions').replaceChildren(); $('status').textContent = ''; };
  const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const dateOf = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const button = (label, fn, cls = '') => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = label;
    b.addEventListener('click', async () => {
      b.disabled = true;
      try { await fn(b); } catch (e) { $('status').textContent = e.message; } finally { b.disabled = false; }
    });
    $('actions').append(b);
    return b;
  };
  async function call(url, method = 'GET') {
    let res;
    const ask = () => fetch(url, { method });
    // Reading, confirming and stopping are safe to repeat, so a dropped connection gets one more go.
    try { res = await (method === 'GET' || /\/(confirm|stop)\//.test(url) ? ask().catch(ask) : ask()); } catch { throw new Error('No connection. Check your internet and try again.'); }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    return data;
  }
  function writeOwn() {
    const a = document.createElement('a');
    a.href = '/'; a.className = 'btn'; a.textContent = 'Write a new message';
    $('actions').append(a);
  }

  function askDelete(paidGift) {
    button('Delete this message', () => {
      $('actions').replaceChildren();
      $('status').textContent = `Delete it for good? This can't be undone${paidGift ? ", and the payment isn't refunded" : ''}.`;
      button('Delete for good', async () => {
        await call(api, 'DELETE');
        $('paper').hidden = true;
        say('Message deleted', "It's gone from Deepvein and won't be emailed.");
        writeOwn();
      });
      button('Keep it', load);
    });
  }

  async function load() {
    const m = await call(api);
    if (!m.open) {
      const days = Math.ceil((m.deliverAt - Date.now()) / 86400000);
      say(`Sealed for ${days} more ${days === 1 ? 'day' : 'days'}`,
        `You sealed this on ${day(m.createdAt)}. It opens on ${dateOf(m.openOn)} at 6 pm.` +
        (m.gift ? " We'll email it to the person it's for." : m.confirmed ? " We'll email it to you then." : " Your email isn't confirmed yet, so for now it will only open here."));
      if (!m.confirmed && !m.gift) button('Send the confirmation email again', async () => { await call(`${api}/resend`, 'POST'); $('status').textContent = 'Sent. Check your inbox.'; }, 'main');
      askDelete(m.gift);
      return;
    }
    say(`Hello from ${day(m.createdAt)}`);
    const name = m.name || 'me';
    $('dear').textContent = `Dear ${name},`;
    $('letter').textContent = m.body || 'I recorded something for you. Have a listen.';
    $('from').textContent = `From,\n${m.from || name}, ${m.ago}`;
    if (m.hasAudio) {
      let tries = 0;
      $('audio').onerror = () => { if (tries++ < 3) setTimeout(() => { $('audio').src = `${api}/audio?try=${tries}`; }, 500 * tries); };
      $('audio').src = `${api}/audio`; $('audio').hidden = false;
    }
    $('paper').hidden = false;
    $('text').textContent = `This message stays here until ${m.deletedOn}.`;
    writeOwn();
    askDelete();
  }

  /** Banks can take a few seconds to report a payment. */
  async function giftPaid(tries = 6) {
    const g = await call(`/api/gifts/${encodeURIComponent(key)}`);
    if (g.paid) {
      say('Paid and sealed', `Your letter to ${g.to} goes out on ${dateOf(g.openOn)} at 6 pm. We've emailed you a receipt with your private link.`);
      return writeOwn();
    }
    if (tries > 1) {
      say('Checking your payment', 'This usually takes a few seconds.');
      await new Promise((r) => setTimeout(r, 3000));
      return giftPaid(tries - 1);
    }
    say("We haven't received your payment yet", "If you've paid, you don't need to do anything. We'll email your receipt when it arrives. If you didn't finish, you can pay now.");
    button('Go to payment', () => location.assign(g.payUrl), 'main');
    button('Check again', () => giftPaid(1));
  }

  if (kind === 'gift') {
    giftPaid().catch((e) => { say("Can't check this gift", e.message); writeOwn(); });
  } else if (kind === 'stop') {
    say('Stop the New Year reminders?', "Any letters you've sealed will still arrive.");
    button('Stop reminders', async () => { await call(`/api/stop/${encodeURIComponent(key)}`, 'POST'); say("Done. We won't remind you."); writeOwn(); }, 'main');
  } else if (kind === 'confirm') {
    // A button, not an automatic confirm, because mail scanners open links on their own.
    say('Is this your email?', "Confirm it's yours to finish.");
    button('Confirm my email', async () => {
      const m = await call(`/api/confirm/${encodeURIComponent(key)}`, 'POST');
      const reminder = m.remind ? " We'll also remind you to write again next New Year." : '';
      if (m.gift) {
        say('Your private link', `Your letter to ${m.to} goes out on ${dateOf(m.openOn)} at 6 pm.${reminder} Keep this link in case you want to delete the letter first:`);
        const a = document.createElement('a');
        a.href = m.url; a.textContent = m.url; a.className = 'link';
        $('actions').append(a);
        return;
      }
      say("You're all set", `Your message will arrive on ${dateOf(m.openOn)} at 6 pm.${reminder} See you then.`);
      writeOwn();
    }, 'main');
  } else {
    load().catch((e) => { say("Can't open this message", e.message); writeOwn(); });
  }
}

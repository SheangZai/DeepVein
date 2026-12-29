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
    try { res = await fetch(url, { method }); } catch { throw new Error('No connection. Check your internet and try again.'); }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    return data;
  }
  function writeOwn() {
    const a = document.createElement('a');
    a.href = '/'; a.className = 'btn'; a.textContent = 'Write a new message';
    $('actions').append(a);
  }

  function askDelete() {
    button('Delete this message', () => {
      $('actions').replaceChildren();
      $('status').textContent = "Delete it for good? This can't be undone.";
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
        (m.confirmed ? " We'll email it to you then." : " Your email isn't confirmed yet, so for now it will only open here."));
      if (!m.confirmed) button('Send the confirmation email again', async () => { await call(`${api}/resend`, 'POST'); $('status').textContent = 'Sent. Check your inbox.'; }, 'main');
      askDelete();
      return;
    }
    say(`Hello from ${day(m.createdAt)}`);
    const name = m.name || 'me';
    $('dear').textContent = `Dear ${name},`;
    $('letter').textContent = m.body || 'I recorded something for you. Have a listen.';
    $('from').textContent = `From,\n${name}, ${m.ago}`;
    if (m.hasAudio) { $('audio').src = `${api}/audio`; $('audio').hidden = false; }
    $('paper').hidden = false;
    $('text').textContent = `This message stays here until ${m.deletedOn}.`;
    writeOwn();
    askDelete();
  }

  if (kind === 'confirm') {
    // A button, not an automatic confirm, because mail scanners open links on their own.
    say('Is this your email?', 'Confirm it and your message will come back to you at this address.');
    button('Confirm my message', async () => {
      const m = await call(`/api/confirm/${encodeURIComponent(key)}`, 'POST');
      say("You're all set", `Your message will arrive on ${dateOf(m.openOn)} at 6 pm. See you then.`);
      writeOwn();
    }, 'main');
  } else {
    load().catch((e) => { say("Can't open this message", e.message); writeOwn(); });
  }
}

{
  const $ = (id) => document.getElementById(id);
  const MAX_SECONDS = 120;
  const SITE = 'https://deepvein.app';
  const show = (el, on) => { el.hidden = !on; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Friend invites from the Deepvein game used to open here.
  if (new URLSearchParams(location.search).has('friend')) location.replace('/game/');

  /* When it comes back */
  const fill = (name, text) => document.querySelectorAll(`[data-${name}]`).forEach((e) => { e.textContent = text; });
  fill('newyear', Days.newYear.slice(0, 4));
  $('date').min = Days.tomorrow;
  $('date').max = Days.latest;

  /** The chosen date, or an empty string while a picked date is missing or out of range. */
  function chosen() {
    const v = document.querySelector('[name=when]:checked').value;
    if (v === 'newyear') return Days.newYear;
    if (v !== 'pick') return Days.inMonths(Number(v));
    const d = $('date').value;
    return d >= Days.tomorrow && d <= Days.latest ? d : '';
  }
  function showWhen() {
    show($('pick'), document.querySelector('[name=when]:checked').value === 'pick');
    const date = chosen();
    if (!date) return;
    Days.set(date);
    Days.draw($('days'));
    fill('date', Days.label(date));
    fill('ago', Days.ago(Days.total));
  }
  $('when').addEventListener('change', showWhen);
  showWhen();

  /* Ways to start, for anyone staring at an empty page */
  const STARTERS = {
    me: ["Right now I'm…", "This year I'm proud that…", "I'm scared that…", 'By the time you read this, I hope…', 'Please remember…'],
    gift: ["Right now you're…", "I've never told you…", 'My favourite memory of us is…', 'By the time you read this, I hope…', 'Thank you for…'],
  };
  function drawStarters(kind) {
    $('starters').replaceChildren(...STARTERS[kind].map((text) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text;
      b.addEventListener('click', () => {
        const box = $('body'), before = box.value.trimEnd();
        box.value = `${before}${before ? '\n\n' : ''}${text.slice(0, -1)} `;
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
        box.scrollTop = box.scrollHeight;
        saveDraft();
      });
      return b;
    }));
  }

  /* The draft survives a refresh. It stays in this tab only, and goes once the letter is sealed. */
  const DRAFT = ['name', 'body', 'email'];
  function saveDraft() {
    try { sessionStorage.setItem('draft', JSON.stringify(Object.fromEntries(DRAFT.map((id) => [id, $(id).value])))); } catch { /* storage is off */ }
  }
  function clearDraft() { try { sessionStorage.removeItem('draft'); } catch { /* storage is off */ } }
  try {
    const draft = JSON.parse(sessionStorage.getItem('draft') || '{}');
    for (const id of DRAFT) if (draft[id] && !$(id).value) $(id).value = draft[id];
  } catch { /* storage is off */ }
  for (const id of DRAFT) $(id).addEventListener('input', saveDraft);

  /* Who it's for. Gifts appear only when the server can take payments. */
  let config = { gifts: false };
  const isGift = () => config.gifts && document.querySelector('[name=who]:checked').value === 'gift';
  const sign = () => { $('signname').textContent = isGift() ? $('from').value.trim() || 'your name' : $('name').value.trim() || 'me'; };
  function showWho() {
    const gift = isGift();
    drawStarters(gift ? 'gift' : 'me');
    for (const id of ['fromrow', 'torow', 'paynote']) show($(id), gift);
    $('name').placeholder = gift ? 'Mum' : 'me';
    $('name').autocomplete = gift ? 'off' : 'given-name';
    $('namenote').textContent = gift ? 'Add the name of the person this is for.' : 'Add your first name, or leave it as "me".';
    $('body').placeholder = gift ? "By the time you read this… I never told you… I'm so proud of you for…" : "This year I finally… Next year I hope… Please don't forget…";
    $('whenq').textContent = gift ? 'When should they get it?' : 'When should it come back?';
    $('emailnote').textContent = `${gift ? 'For your receipt.' : "Pick one you'll still have by then."} We only use it for this message, unless you tick the box below.`;
    $('sealverb').textContent = gift ? `Pay ${price()} and seal` : 'Seal';
    $('ask').textContent = gift ? 'What do you want to tell them later?' : 'What do you want to tell your future self?';
    $('how').textContent = gift ? 'email it to them' : 'email it back to you';
    $('arrives').textContent = gift ? 'They get your letter.' : 'Your message arrives.';
    sign();
  }
  const price = () => `RM${config.giftSen % 100 ? (config.giftSen / 100).toFixed(2) : config.giftSen / 100}`;
  $('who').addEventListener('change', showWho);
  for (const id of ['name', 'from']) $(id).addEventListener('input', sign);
  drawStarters('me');
  sign();
  const getConfig = () => fetch('/api/config').then((r) => r.json());
  getConfig().catch(getConfig).then((c) => {
    if (!c.gifts) return;
    config = c;
    fill('price', price());
    $('paynote').textContent = `You'll pay ${price()} once, by ${c.payWith}, on the next page.`;
    show($('who'), true);
    showWho();
  }).catch(() => {});

  /* Recording */
  let recorder = null, clip = null, tick = 0;
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const voiceNote = (t) => { $('voicenote').textContent = t; show($('voicenote'), !!t); };

  function resetVoice(note = 'Up to 2 minutes') {
    if (clip) URL.revokeObjectURL($('play').src);
    clip = null;
    $('play').removeAttribute('src');
    for (const id of ['play', 'discard', 'stop', 'timer']) show($(id), false);
    show($('record'), true);
    voiceNote(note);
  }

  $('record').addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return voiceNote("This browser can't record. Open deepvein.app in Safari or Chrome.");
    let stream;
    $('record').disabled = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return voiceNote(e.name === 'NotFoundError' ? 'No microphone found on this device.' : 'The microphone is blocked. Allow it for this site in your browser, then try again.');
    } finally {
      $('record').disabled = false;
    }
    // MP4 plays everywhere, so prefer it over WebM.
    const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
    const chunks = [];
    const rec = recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 64000 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearInterval(tick);
      stream.getTracks().forEach((t) => t.stop());
      recorder = null;
      clip = new Blob(chunks, { type: (rec.mimeType || type).split(';')[0] });
      if (!clip.size) return resetVoice('Nothing was recorded. Try again.');
      $('play').src = URL.createObjectURL(clip);
      show($('stop'), false); show($('timer'), false); show($('play'), true); show($('discard'), true);
    };
    rec.start(1000);
    const began = Date.now();
    const step = () => {
      const s = (Date.now() - began) / 1000;
      $('timer').textContent = `${clock(Math.min(s, MAX_SECONDS))} of ${clock(MAX_SECONDS)}`;
      if (s >= MAX_SECONDS && rec.state === 'recording') rec.stop();
    };
    step();
    tick = setInterval(step, 250);
    show($('record'), false); voiceNote(''); show($('stop'), true); show($('timer'), true);
    $('stop').focus();
  });
  $('stop').addEventListener('click', () => recorder?.state === 'recording' && recorder.stop());
  $('discard').addEventListener('click', () => { resetVoice(); $('record').focus(); });

  /* Sealing */
  const error = (t, field) => { $('error').textContent = t; show($('error'), !!t); field?.focus(); };

  // One code per letter: the server saves it once, however many times it's sent.
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    error('');
    const body = $('body').value.trim(), email = $('email').value.trim();
    if (recorder) return error('Stop the recording first.', $('stop'));
    if (!body && !clip) return error('Write or record something first.', $('body'));
    const date = chosen();
    if (!date) return error('Pick a date from tomorrow up to a year away.', $('date'));
    const gift = isGift(), to = $('to').value.trim();
    if (gift && !$('name').value.trim()) return error('Add the name of the person this is for.', $('name'));
    if (gift && !$('from').value.trim()) return error('Add your name, so they know who wrote it.', $('from'));
    if (gift && (!to || !$('to').checkValidity())) return error('Enter their email so we can send it to them.', $('to'));
    if (!email || !$('email').checkValidity()) return error(gift ? 'Enter your email for the receipt.' : 'Enter your email so we can send this back to you.', $('email'));

    const form = new FormData();
    form.set('body', body);
    form.set('name', $('name').value.trim());
    form.set('email', email);
    form.set('date', date);
    form.set('once', newCode());
    if ($('remind').checked) form.set('remind', '1');
    if (gift) { form.set('gift', '1'); form.set('to_email', to); form.set('from_name', $('from').value.trim()); }
    form.set('zone', Intl.DateTimeFormat().resolvedOptions().timeZone || '');
    if (clip) form.set('audio', clip, 'recording');
    const busy = (on) => { $('seal').disabled = on; show($('sealing'), on); show($('sealtext'), !on); };
    busy(true);
    try {
      const send = () => fetch('/api/messages', { method: 'POST', body: form });
      const res = await send().catch(async () => { await new Promise((r) => setTimeout(r, 800)); return send(); });
      const data = await res.json();
      if (!res.ok) return error(data.error);
      clearDraft();
      if (data.payUrl) return location.assign(data.payUrl);
      busy(false);
      await sealed(data, email);
    } catch {
      error("That didn't go through. Check your connection and try again. Your message is still here.");
    } finally {
      busy(false);
    }
  });

  async function sealed(data, email) {
    fill('date', Days.label(data.openOn));
    $('mylink').textContent = data.url;
    $('confirmnote').textContent = data.confirmationSent
      ? `One last step: open the email we just sent to ${email} and tap Confirm. Without it, we can't email your message back.`
      : `One last step: we'll email ${email} a confirmation soon. Tap Confirm in it, or we can't email your message back.`;
    show($('sealed'), true); show($('about'), false);
    storyFile = null; said(''); show($('storyimg'), false);
    makeStory().catch(() => {});
    await fall();
    $('form').reset();
    showWho();
    show($('pick'), false);
    resetVoice();
    $('sealed').focus({ preventScroll: true });
  }

  function fall() {
    const top = () => $('days').getBoundingClientRect().top + scrollY;
    const end = Math.min($('sealed').getBoundingClientRect().top + scrollY - 40, document.documentElement.scrollHeight - innerHeight);
    if (calm) { scrollTo(0, end); return Promise.resolve(); }
    const from = scrollY, began = performance.now(), length = 4200;
    show($('falling'), true);
    return new Promise((done) => {
      const frame = (t) => {
        const p = Math.min(1, Math.max(0, (t - began) / length));
        const ease = p < .5 ? 2 * p * p : 1 - ((-2 * p + 2) ** 2) / 2;
        scrollTo(0, from + (end - from) * ease);
        $('fallday').textContent = Days.at((scrollY + innerHeight * .45 - top()) / (Days.layers * Days.height));
        if (p < 1) return requestAnimationFrame(frame);
        show($('falling'), false);
        done();
      };
      requestAnimationFrame(frame);
    });
  }

  $('again').addEventListener('click', () => {
    show($('sealed'), false); show($('about'), true);
    showWhen();
    scrollTo(0, 0);
    $('body').focus();
  });

  /* Sharing */
  const said = (t) => { $('sharenote').textContent = t; };
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('mylink').textContent);
      $('copy').textContent = 'Copied';
      setTimeout(() => { $('copy').textContent = 'Copy private link'; }, 2000);
    } catch { getSelection().selectAllChildren($('mylink')); }
  });

  // Only the public address is ever shared, never the private link.
  // Instagram covers roughly the top 250 and bottom 340 pixels with its own buttons, so all the words stay between.
  function story() {
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1920;
    const x = c.getContext('2d'), skyTop = 600, skyEnd = 1920, h = (skyEnd - skyTop) / Days.layers;
    const ink = '#1d1a4b', type = (size) => { x.font = `700 ${size}px Familjen, sans-serif`; };
    x.fillStyle = Days.colour(0); x.fillRect(0, 0, 1080, skyTop + 1);
    for (let i = 0; i < Days.layers; i++) { x.fillStyle = Days.colour(i); x.fillRect(0, skyTop + i * h, 1080, h + 1); }

    x.fillStyle = ink; type(112);
    ['I sealed a', 'message to', 'my future self.'].forEach((l, i) => x.fillText(l, 90, 370 + i * 116));

    x.fillStyle = '#fff'; x.fillRect(330, 740, 420, 274);
    x.strokeStyle = ink; x.lineWidth = 8; x.beginPath(); x.moveTo(332, 742); x.lineTo(540, 890); x.lineTo(748, 742); x.stroke();
    x.fillStyle = '#f0527a'; x.beginPath(); x.arc(540, 888, 38, 0, 7); x.fill();

    x.textAlign = 'center';
    x.fillStyle = '#fff'; type(56); x.fillText(`Opens ${Days.label(Days.date)}`, 540, 1130);
    // The address is big enough to remember and type, and a link sticker fits over it.
    x.fillStyle = '#fff'; x.fillRect(90, 1240, 900, 300);
    x.fillStyle = ink; type(56); x.fillText('Write yours, free', 540, 1340);
    type(124); x.fillText('deepvein.app', 540, 1470);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }
  $('share').addEventListener('click', async () => {
    const text = `I sealed a message to my future self. It opens on ${Days.label(Days.date)}. Write yours:`;
    try {
      if (navigator.share) return await navigator.share({ text, url: SITE });
      await navigator.clipboard.writeText(`${text} ${SITE}`);
      said('Copied. Paste it anywhere.');
    } catch (e) {
      if (e.name !== 'AbortError') said(`Share this address: ${SITE}`);
    }
  });
  /* The image is drawn as soon as a letter is sealed: phones only open the share sheet straight after a tap. */
  let storyFile = null;
  async function makeStory() {
    try { await document.fonts.load('700 58px Familjen'); } catch { /* the fallback font will do */ }
    storyFile = new File([await story()], 'deepvein.png', { type: 'image/png' });
    return storyFile;
  }
  const phone = matchMedia('(pointer: coarse)').matches;
  const canShareFile = (file) => { try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; } };

  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = 'deepvein.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  let copied = '';
  /** Not awaited before sharing, because phones only open the share sheet straight after a tap. */
  async function copySite() {
    copied = '';
    try { await navigator.clipboard.writeText(SITE); copied = 'Link copied.'; } catch { /* it's written on the picture too */ }
  }
  /** For apps whose built-in browser has no share sheet, such as Instagram's own. */
  function showStory(file) {
    URL.revokeObjectURL($('storyimg').src);
    $('storyimg').src = URL.createObjectURL(file);
    show($('storyimg'), true);
    said(`${copied} Press and hold the picture to save it, then add it to your story with a Link sticker.`.trim());
  }

  // Websites can't post to a story themselves, so the phone's share sheet hands the picture to Instagram.
  $('story').addEventListener('click', async () => {
    const file = storyFile || await makeStory();
    if (!phone) {
      download(file);
      return said('Picture saved. Send it to your phone and add it to your Instagram story.');
    }
    const copying = copySite();
    if (!canShareFile(file)) { await copying; return showStory(file); }
    const steps = () => said(`${copied ? 'Link copied. ' : ''}Choose Instagram, then Story. Tap the sticker button, choose Link and ${copied ? 'paste' : 'type deepvein.app'}.`);
    steps();
    copying.then(steps);
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') showStory(file); }
  });
  $('saveimg').addEventListener('click', async () => {
    const file = storyFile || await makeStory();
    if (!phone) return download(file);
    if (!canShareFile(file)) return showStory(file);
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') showStory(file); }
  });
}

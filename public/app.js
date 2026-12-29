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

  const sign = () => { $('signname').textContent = $('name').value.trim() || 'me'; };
  $('name').addEventListener('input', sign);
  sign();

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

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    error('');
    const body = $('body').value.trim(), email = $('email').value.trim();
    if (recorder) return error('Stop the recording first.', $('stop'));
    if (!body && !clip) return error('Write or record something first.', $('body'));
    const date = chosen();
    if (!date) return error('Pick a date from tomorrow up to 5 years from today.', $('date'));
    if (!email || !$('email').checkValidity()) return error('Enter your email so we can send this back to you.', $('email'));

    const form = new FormData();
    form.set('body', body);
    form.set('name', $('name').value.trim());
    form.set('email', email);
    form.set('date', date);
    form.set('zone', Intl.DateTimeFormat().resolvedOptions().timeZone || '');
    if (clip) form.set('audio', clip, 'recording');
    $('seal').disabled = true;
    try {
      const res = await fetch('/api/messages', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) return error(data.error);
      await sealed(data, email);
    } catch {
      error("That didn't go through. Check your connection and try again. Your message is still here.");
    } finally {
      $('seal').disabled = false;
    }
  });

  async function sealed(data, email) {
    fill('date', Days.label(data.openOn));
    $('mylink').textContent = data.url;
    $('confirmnote').textContent = data.confirmationSent
      ? `One last step: open the email we just sent to ${email} and tap Confirm. Without it, we can't email your message back.`
      : `One last step: we'll email ${email} a confirmation soon. Tap Confirm in it, or we can't email your message back.`;
    show($('sealed'), true); show($('about'), false);
    await fall();
    $('form').reset();
    sign();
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
  function story() {
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1920;
    const x = c.getContext('2d'), skyTop = 640, skyEnd = 1560, h = (skyEnd - skyTop) / Days.layers;
    x.fillStyle = Days.colour(0); x.fillRect(0, 0, 1080, skyTop + 1);
    for (let i = 0; i < Days.layers; i++) { x.fillStyle = Days.colour(i); x.fillRect(0, skyTop + i * h, 1080, h + 1); }
    x.fillStyle = '#1d1a4b'; x.fillRect(0, skyEnd, 1080, 360);
    x.font = '700 104px Familjen, sans-serif';
    ['I sealed a', 'message to', 'my future self.'].forEach((l, i) => x.fillText(l, 90, 300 + i * 112));
    x.fillStyle = '#fff'; x.fillRect(330, 990, 420, 274);
    x.strokeStyle = '#1d1a4b'; x.lineWidth = 8; x.beginPath(); x.moveTo(332, 992); x.lineTo(540, 1140); x.lineTo(748, 992); x.stroke();
    x.fillStyle = '#f0527a'; x.beginPath(); x.arc(540, 1138, 38, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = '700 58px Familjen, sans-serif';
    x.fillText(`Opens ${Days.label(Days.date)}`, 90, 1650);
    x.fillStyle = '#ffc93c'; x.fillText('Write yours at deepvein.app', 90, 1730);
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
  $('saveimg').addEventListener('click', async () => {
    await document.fonts.ready;
    const blob = await story();
    const file = new File([blob], 'deepvein.png', { type: 'image/png' });
    try {
      // On phones the share sheet is how an image gets to Photos or Instagram.
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'deepvein.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
}

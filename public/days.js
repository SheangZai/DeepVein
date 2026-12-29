/* Each day between today and New Year's Eve is one thin layer, from daylight down to midnight. */
const Days = (() => {
  const DAY = 86400000;
  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const total = Math.max(1, Math.round((Date.UTC(year, 11, 31) - start) / DAY));
  const stops = [[255, 201, 60], [255, 138, 61], [240, 82, 122], [122, 59, 158], [29, 26, 75]];

  function colour(i) {
    const t = Math.min(1, i / total) * (stops.length - 1);
    const n = Math.min(stops.length - 2, Math.floor(t));
    // Shading across each seven days makes the weeks visible, like layers of rock.
    const wobble = i < 1 || i >= total ? 0 : ((i % 7) - 3) * 3.2;
    return `rgb(${stops[n].map((a, k) => Math.round(Math.max(0, Math.min(255, a + (stops[n + 1][k] - a) * (t - n) + wobble)))).join()})`;
  }
  const date = (i) => new Date(start + i * DAY);
  const label = (i) => date(i).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  function draw(el) {
    let html = '';
    for (let i = 0; i < total; i++) html += `<i style="background:${colour(i)}"></i>`;
    for (let i = 1; i < total - 12; i++) {
      const d = date(i);
      if (d.getUTCDate() !== 1) continue;
      const name = d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }) + (d.getUTCMonth() === 0 ? ` ${d.getUTCFullYear()}` : '');
      html += `<span class="month" style="top:${i * 5}px;color:${i / total > .56 ? '#fff' : '#1d1a4b'}">${name}</span>`;
    }
    el.innerHTML = html;
  }
  return { year, total, colour, label, draw };
})();

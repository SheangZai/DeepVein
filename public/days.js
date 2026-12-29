/* The wait is drawn as thin layers, from daylight at the top down to midnight on the chosen day. */
const Days = (() => {
  const DAY = 86400000, MOST = 367, MAX_MONTHS = 12;
  const now = new Date();
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const stops = [[255, 201, 60], [255, 138, 61], [240, 82, 122], [122, 59, 158], [29, 26, 75]];
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const label = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  /** The same day some months on, or the last day of a shorter month. */
  function inMonths(n) {
    const d = new Date(start), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
    return iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), last)));
  }

  /** "one year ago", "six months ago". The same wording is in src/dates.ts. */
  function ago(days) {
    const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
    const say = (n, unit) => `${words[n] ?? n} ${unit}${n === 1 ? '' : 's'} ago`;
    if (days < 14) return say(Math.max(1, days), 'day');
    const months = Math.round(days / 30.44);
    if (months < 2) return say(Math.round(days / 7), 'week');
    return months === 12 || months > 18 ? say(Math.round(months / 12), 'year') : say(months, 'month');
  }

  // In December, New Year's Eve means the end of next year.
  const newYear = `${now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear()}-12-31`;

  const self = {
    label, inMonths, ago,
    tomorrow: iso(start + DAY),
    newYear,
    latest: newYear > inMonths(MAX_MONTHS) ? newYear : inMonths(MAX_MONTHS),
    date: '', total: 1, layers: 1, height: 5,

    /** Up to about a year each layer is one day. Longer waits share the same number of layers. */
    set(date) {
      self.date = date;
      self.total = Math.max(1, Math.round((Date.parse(date) - start) / DAY));
      self.layers = Math.max(30, Math.min(MOST, self.total));
      self.height = Math.max(5, Math.round(600 / self.layers));
    },
    colour(i) {
      const t = Math.min(1, i / self.layers) * (stops.length - 1);
      const n = Math.min(stops.length - 2, Math.floor(t));
      // Shading in groups of seven makes the weeks visible, like layers of rock.
      const shade = i < 1 || i >= self.layers ? 0 : ((i % 7) - 3) * 3.2;
      return `rgb(${stops[n].map((a, k) => Math.round(Math.max(0, Math.min(255, a + (stops[n + 1][k] - a) * (t - n) + shade)))).join()})`;
    },
    /** The date at a depth between 0 (today) and 1 (the chosen day). */
    at: (depth) => label(iso(start + Math.round(Math.max(0, Math.min(1, depth)) * self.total) * DAY)),

    draw(el) {
      const size = self.layers * self.height, long = self.total > 500;
      let html = '';
      for (let i = 0; i < self.layers; i++) html += `<i style="height:${self.height}px;background:${self.colour(i)}"></i>`;
      for (let i = 1; i < self.total; i++) {
        const d = new Date(start + i * DAY), y = i / self.total * size;
        if (d.getUTCDate() !== 1 || (long && d.getUTCMonth()) || y > size - 50) continue;
        const name = long ? d.getUTCFullYear() : d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }) + (d.getUTCMonth() ? '' : ` ${d.getUTCFullYear()}`);
        html += `<span class="month" style="top:${Math.round(y)}px;color:${i / self.total > .56 ? '#fff' : '#1d1a4b'}">${name}</span>`;
      }
      el.innerHTML = html;
    },
  };
  self.set(self.newYear);
  return self;
})();

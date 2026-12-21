const $ = (selector, root = document) => root.querySelector(selector);

// ---------- Copy buttons and confirmations ----------

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-copy]');
  if (!button) return;
  const field = $(button.dataset.copy);
  field.select();
  let copied = true;
  try { await navigator.clipboard.writeText(field.value); } catch { copied = document.execCommand('copy'); }
  button.dataset.label ??= button.textContent;
  button.textContent = copied ? 'Copied' : 'Press Ctrl+C';
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { button.textContent = button.dataset.label; }, 1800);
});

document.addEventListener('submit', (event) => {
  const question = event.target.dataset.confirm;
  if (question && !confirm(question)) event.preventDefault();
});

// ---------- Links made on this device ----------

const KEY = 'gdirect:recent';
const readRecent = () => {
  try { const list = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(list) ? list : []; } catch { return []; }
};
const saveRecent = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage is off */ } };

function showRecent() {
  const box = $('#recent');
  if (!box) return;
  const list = readRecent();
  box.hidden = !list.length;
  $('ul', box).replaceChildren(...list.map(({ name, url }) => {
    const item = document.createElement('li');
    const title = document.createElement('span');
    const link = document.createElement('a');
    title.textContent = name;
    link.href = url;
    link.textContent = url.replace(/^https?:\/\//, '');
    item.append(title, link);
    return item;
  }));
}
$('#clear-recent')?.addEventListener('click', () => { saveRecent([]); showRecent(); });
showRecent();

// ---------- Phone menu ----------

const menu = $('.menu');
document.addEventListener('click', (event) => {
  // Close when a link is chosen or the click lands outside the panel.
  if (menu?.open && !event.target.closest('.menu > summary') && (event.target.closest('a') || !event.target.closest('.menu-panel'))) menu.open = false;
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); }
});
menu?.addEventListener('toggle', () => menu.querySelector('summary').setAttribute('aria-label', menu.open ? 'Close menu' : 'Open menu'));

// ---------- Ads: keep the host for this screen size ----------

// ViteNest counts 1024 px and wider as a computer. Removing the other host before its script fills places
// (it waits for DOMContentLoaded, which comes after this deferred script) means only one ad loads.
const isPc = innerWidth >= 1024;

// ---------- Ad places ----------
// Each place gets its ad host only when it comes near the screen, so the ads people see first load first.
// The ad script notices new hosts by itself and fills them with the ad for the visitor's device.
const fillAd = (box) => {
  if (box.querySelector('[data-vitenest-slot]')) return;
  const host = document.createElement('div');
  host.dataset.vitenestSlot = box.dataset.place;
  box.append(host);
};
const fillAds = (root = document) => root.querySelectorAll('.ad[data-place]').forEach(fillAd);
/** Fresh hosts, so every new result gets new ads. Resolves once they hold an ad, or after 1.2 seconds. */
const refreshAds = (root) => {
  const boxes = [...root.querySelectorAll('.ad[data-place]')];
  boxes.forEach((box) => { box.replaceChildren(); fillAd(box); });
  return new Promise((done) => {
    // Wait until every ad has drawn (not just its empty box), for 2.5 seconds at most.
    const until = Date.now() + 2500;
    (function check() {
      const drawn = boxes.every((box) => { const host = box.querySelector('[data-vitenest-filled]'); return host && adDrawn(host); });
      if (Date.now() > until || drawn) return done();
      setTimeout(check, 100);
    })();
  });
};

/** True once an ad shows something: an image or video, or a drawn ad inside its frame (not just an empty frame). */
const adDrawn = (host) => {
  const big = (el) => el.offsetWidth > 10 && el.offsetHeight > 10;
  const frame = host.querySelector('iframe');
  if (!frame) return [...host.querySelectorAll('img, video, a, div div, ins, canvas')].some(big);
  try {
    const doc = frame.contentDocument;
    return !doc || [...doc.querySelectorAll('iframe, img, video, a, div, ins, canvas')].some(big);
  } catch { return true; } // a frame from another site: its own load is all we can see
};

// Bring the converter into view only once the ads on the screen have drawn and been seen for a second,
// and only if the person has not moved the page themselves.
(() => {
  const tool = $('#generator');
  if (!tool || location.hash || !$('script[data-site]')) return;
  let moved = false;
  const stop = () => { moved = true; };
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((type) => addEventListener(type, stop, { once: true, passive: true }));
  const giveUp = Date.now() + 10000;
  const onScreen = () => [...document.querySelectorAll('[data-vitenest-filled]')].filter((host) => {
    const rect = host.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.top < innerHeight && rect.bottom > 0;
  });
  (function wait() {
    if (moved) return;
    const ads = onScreen();
    const ready = ads.length && ads.every(adDrawn);
    const late = Date.now() > giveUp;
    if (!ready && !late) return setTimeout(wait, 200);
    if (late && !ads.some(adDrawn)) return; // no ad showed at all: leave the page where it is
    setTimeout(() => {
      if (moved || scrollY > 40) return;
      const header = $('.top')?.offsetHeight ?? 0;
      scrollTo({ top: tool.getBoundingClientRect().top + scrollY - header - 12, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 1000);
  })();
})();
const showPlaces = document.body.classList.contains('show-places');
const nearAds = 'IntersectionObserver' in window && new IntersectionObserver((entries) => entries.forEach(({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  nearAds.unobserve(target);
  fillAd(target);
}), { rootMargin: '600px 0px' });
document.querySelectorAll('.ad[data-place]').forEach((box) => {
  if (box.hasAttribute('data-pc') && !isPc) return box.remove();
  if (box.closest('[hidden]')) return; // result ads: filled when the result appears
  if (showPlaces || !nearAds) fillAd(box); else nearAds.observe(box);
});

// ---------- More ads while scrolling ----------
// Adds a "scroll" ad place between paragraphs and sections just before people reach them,
// keeping at least the chosen distance from every other ad. The ad script fills new places by itself.
(() => {
  const setup = $('#scroll-ads');
  if (!setup || !('IntersectionObserver' in window)) return;
  const gap = Number(setup.dataset.gap) || 1.5;
  let left = Number(setup.dataset.max) || 8;
  const spots = [...document.querySelectorAll('main > :not(.ad):not(:first-child), main article > :is(h2, p, ul, ol):not(:first-child), main .faq details:nth-of-type(3n+1):not(:first-of-type)')]
    .filter((el) => !el.closest('.tool, .stage, .converter, .result-wrap'));
  const top = (el) => el.getBoundingClientRect().top + scrollY;
  // Ads we added count even before they load, when they still have no height.
  const placed = [];
  const farFromAds = (y) => placed.every((el) => Math.abs(top(el) - y) >= gap * innerHeight) && [...document.querySelectorAll('.ad')]
    // Our own places count before their ad loads; other boxes only once they show something.
    .filter((ad) => ad.dataset.place || ad.offsetHeight > 0)
    .every((ad) => Math.abs(top(ad) - y) >= gap * innerHeight && Math.abs(top(ad) + ad.offsetHeight - y) >= gap * innerHeight);
  let count = 0;
  const watch = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      watch.unobserve(target);
      if (left <= 0 || !farFromAds(top(target))) continue;
      const box = document.createElement('div');
      box.className = `ad scroll-ad${target.parentElement.tagName === 'MAIN' ? ' wrap' : ''}`;
      box.id = `ad-scroll-${++count}`;
      box.dataset.place = 'in-text';
      target.before(box);
      fillAd(box);
      placed.push(target);
      left--;
      if (left <= 0) watch.disconnect();
    }
  }, { rootMargin: '0px 0px 700px 0px' });
  spots.forEach((el) => watch.observe(el));
})();

// ---------- Generator ----------

const form = $('#generator');
if (form) {
  const toggle = $('#use-redirect');
  // Tracking keeps the link in the person's dashboard, so it needs an account.
  const track = $('#track');
  const signedIn = form.dataset.user === '1';
  track.addEventListener('change', () => {
    if (signedIn) return;
    track.checked = false;
    $('#track-note').hidden = false;
  });
  const tracked = () => (signedIn ? track.checked : undefined);
  const sync = () => { $('#redirect-fields').hidden = !toggle.checked; };
  toggle.addEventListener('change', () => { sync(); if (toggle.checked) $('#redirect_url').focus(); });
  sync(); // browsers restore the checkbox on reload

  // Google Docs, Sheets and Slides links can be exported in several formats.
  const options = [...form.format.options];
  const bulkMode = () => form.dataset.mode === 'bulk';
  const showFormats = () => {
    const text = bulkMode() ? form.urls.value : form.url.value;
    const kind = text.match(/docs\.google\.com\/(document|spreadsheets|presentation)\//)?.[1];
    $('#format-field').hidden = !kind;
    const chosen = form.format.value;
    form.format.replaceChildren(...options.filter((o) => o.dataset.kind === kind));
    if ([...form.format.options].some((o) => o.value === chosen)) form.format.value = chosen;
  };
  form.url.addEventListener('input', showFormats);
  form.urls.addEventListener('input', showFormats);
  showFormats();

  // Paste and Clear share the right end of the box: Paste while it is empty, Clear once it has text.
  const paste = $('#paste');
  const clear = $('#clear');
  const canPaste = Boolean(navigator.clipboard?.readText);
  const syncField = () => {
    const filled = form.url.value.length > 0;
    clear.hidden = !filled;
    paste.hidden = filled || !canPaste;
  };
  form.url.addEventListener('input', syncField);
  syncField();
  const reset = () => { $('#result').hidden = true; showError(''); };
  clear.addEventListener('click', () => {
    form.url.value = '';
    showFormats(); syncField(); reset();
    form.url.focus();
  });
  paste.addEventListener('click', async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) { showError('Your clipboard is empty. Copy the link in Google Drive first.'); return; }
      form.url.value = text;
      showFormats(); syncField(); reset();
      form.requestSubmit();
    } catch {
      showError('Your browser blocked pasting. Press Ctrl+V, or tap and hold in the box and choose Paste.');
      form.url.focus();
    }
  });

  const showError = (text) => { $('#error').textContent = text; $('#error').hidden = !text; };

  const createLink = (body) => fetch('/api/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then(async (response) => {
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error), { shown: true });
    return data;
  });

  const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  // Where the page should be for the box to sit in the middle of the screen. Read again on every frame,
  // because ads above it can grow while they load.
  const middleOf = (box) => Math.max(0, box.getBoundingClientRect().top + scrollY - (innerHeight - Math.min(box.offsetHeight, innerHeight - 120)) / 2);
  const scrollToMiddle = (box) => glideTo(box);
  // A glide at one steady speed, about 900 pixels a second, from start to finish. It always heads for where the
  // box is now, so ads that grow above it while loading cannot leave it short, and it finishes once the box has
  // stayed put for a moment (12 seconds at most). Any wheel, touch or key from the person stops it.
  function glideTo(box) {
    const bottom = () => document.documentElement.scrollHeight - innerHeight;
    const goal = () => Math.min(middleOf(box), bottom());
    if (smooth() === 'auto') return scrollTo(0, goal());
    const SPEED = 0.9; // pixels per millisecond
    const begin = performance.now();
    let last = begin;
    let y = scrollY;
    let settledSince = 0;
    let stopped = false;
    const stop = () => { stopped = true; };
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    events.forEach((type) => addEventListener(type, stop, { once: true, passive: true }));
    const finish = () => events.forEach((type) => removeEventListener(type, stop));
    (function step(now) {
      if (stopped) return;
      const dt = Math.min(64, now - last);
      last = now;
      if (Math.abs(scrollY - y) > 2) y = scrollY; // the browser moved the page to keep content steady as ads grew
      const gap = goal() - y;
      const move = Math.sign(gap) * Math.min(Math.abs(gap), SPEED * dt);
      y += move;
      scrollTo({ top: y, behavior: 'instant' }); // each step is instant; the glide itself sets the pace
      if (Math.abs(goal() - y) < 1) settledSince ||= now;
      else settledSince = 0;
      if ((settledSince && now - settledSince > 1200) || now - begin > 12000) return finish();
      requestAnimationFrame(step);
    })(begin);
  }

  // ---- One link or many ----
  const modeButtons = [...form.querySelectorAll('.modes button')];
  const setMode = (mode) => {
    form.dataset.mode = mode;
    modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    $('#result').hidden = true; $('#bulk-result').hidden = true; showError('');
    showFormats();
  };
  modeButtons.forEach((b) => b.addEventListener('click', () => { setMode(b.dataset.mode); (bulkMode() ? form.urls : form.url).focus(); }));

  const MAX = 20;
  const listLinks = () => [...new Set(form.urls.value.split(/[\r\n]+/).map((s) => s.trim()).filter(Boolean))];
  const countLinks = () => {
    const n = listLinks().length;
    $('#bulk-count').textContent = n ? `${n} link${n === 1 ? '' : 's'}${n > MAX ? `, only the first ${MAX} will be converted` : ''}` : 'No links yet';
  };
  form.urls.addEventListener('input', countLinks);
  countLinks();

  // ---- Convert another: back to an empty box ----
  form.querySelectorAll('[data-again]').forEach((button) => button.addEventListener('click', () => {
    form.url.value = ''; form.urls.value = '';
    $('#result').hidden = true; $('#bulk-result').hidden = true; showError('');
    showFormats(); syncField(); countLinks();
    const field = bulkMode() ? form.urls : form.url;
    const top = form.getBoundingClientRect().top + scrollY - 110;
    scrollTo({ top: Math.max(0, top), behavior: smooth() });
    field.focus({ preventScroll: true });
  }));

  // ---- Bulk ----
  const bulkRow = () => {
    const item = document.createElement('li');
    item.innerHTML = '<div class="b-head"><b class="b-name">Checking…</b><span class="b-size"></span></div><div class="b-body"></div>';
    return item;
  };
  async function runBulk() {
    const links = listLinks().slice(0, MAX);
    if (!links.length) { showError('Paste at least one Google Drive link, one per line.'); form.urls.focus(); return; }
    const go = $('#bulk-go');
    if (go.disabled) return;
    go.disabled = true; go.textContent = 'Converting…'; form.classList.add('busy');
    const list = $('#b-list'); const copyAll = $('#b-copy'); const made = []; const longs = [];
    list.replaceChildren(...links.map(() => bulkRow()));
    $('#b-summary').textContent = `Converting ${links.length} link${links.length === 1 ? '' : 's'}…`;
    copyAll.disabled = true;
    $('#bulk-result').hidden = false;
    await refreshAds($('#bulk-result'));
    scrollToMiddle($('.result.bulk', form));
    let next = 0; let failed = 0;
    const one = async () => {
      while (next < links.length) {
        const i = next++; const item = list.children[i];
        try {
          const data = await createLink({ url: links[i], format: form.format.value, redirect_url: toggle.checked ? form.redirect_url.value : '', redirect_delay: form.redirect_delay.value, track: tracked() });
          made[i] = data.url; longs[i] = data.long;
          $('.b-name', item).textContent = data.name; $('.b-size', item).textContent = data.size ?? '';
          const input = document.createElement('input'); input.readOnly = true; input.value = data.url; input.id = `b-url-${i}`; input.setAttribute('aria-label', `Direct link for ${data.name}`);
          const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'btn outline'; copy.dataset.copy = `#b-url-${i}`; copy.textContent = 'Copy';
          const row = document.createElement('div'); row.className = 'row'; row.append(input, copy);
          const rows = [row];
          if (data.long) {
            const label = (text) => Object.assign(document.createElement('p'), { className: 'link-label', textContent: text });
            const longInput = document.createElement('input'); longInput.readOnly = true; longInput.value = data.long; longInput.id = `b-long-${i}`; longInput.setAttribute('aria-label', `Long Google Drive link for ${data.name}`);
            const longCopy = document.createElement('button'); longCopy.type = 'button'; longCopy.className = 'btn outline'; longCopy.dataset.copy = `#b-long-${i}`; longCopy.textContent = 'Copy';
            const longRow = document.createElement('div'); longRow.className = 'row'; longRow.append(longInput, longCopy);
            rows.unshift(label('Short link')); rows.push(label('Long Google Drive link'), longRow);
          }
          $('.b-body', item).replaceChildren(...rows);
          if (!data.manage) saveRecent([{ name: data.name, url: data.url }, ...readRecent()].slice(0, 8));
        } catch (error) {
          failed++; item.classList.add('failed');
          $('.b-name', item).textContent = links[i];
          $('.b-body', item).textContent = error.shown ? error.message : 'We could not reach the server. Try again.';
          if (/a lot of links/.test(error.message)) next = links.length;
        }
      }
    };
    await Promise.all([one(), one(), one()]);
    const ok = made.filter(Boolean).length;
    $('#b-summary').textContent = `${ok} of ${links.length} link${links.length === 1 ? '' : 's'} converted${failed ? `, ${failed} could not be` : ''}`;
    copyAll.disabled = !ok;
    const copyList = (button, list, label) => async () => {
      try { await navigator.clipboard.writeText(list.filter(Boolean).join('\n')); button.textContent = 'Copied'; } catch { button.textContent = 'Copy failed'; }
      setTimeout(() => { button.textContent = label; }, 1800);
    };
    copyAll.onclick = copyList(copyAll, made, 'Copy all short links');
    const copyLong = $('#b-copy-long');
    copyLong.hidden = !longs.some(Boolean);
    copyLong.onclick = copyList(copyLong, longs, 'Copy all long links');
    showRecent();
    go.disabled = false; go.textContent = 'Convert all'; form.classList.remove('busy');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormats();
    if (bulkMode()) {
      showError('');
      if (toggle.checked && !form.redirect_url.value.trim()) { showError('Enter the page to open after the download, or untick the redirect option.'); form.redirect_url.focus(); return; }
      return runBulk();
    }
    const button = $('.row .btn.primary', form);
    if (button.disabled) return;
    showError('');
    $('#result').hidden = true;
    if (toggle.checked && !form.redirect_url.value.trim()) {
      showError('Enter the page to open after the download, or untick the redirect option.');
      form.redirect_url.focus();
      return;
    }
    button.disabled = true;
    button.textContent = 'Checking file…';
    form.classList.add('busy');
    try {
      const data = await createLink({
        url: form.url.value,
        format: form.format.value,
        redirect_url: toggle.checked ? form.redirect_url.value : '',
        redirect_delay: form.redirect_delay.value,
        track: tracked(),
      });
      $('#r-name').textContent = data.name;
      $('#r-size').textContent = data.size ?? '';
      $('#r-url').value = data.url;
      $('#r-warning').textContent = data.warning ?? '';
      $('#r-warning').hidden = !data.warning;
      $('#r-manage').hidden = !data.manage;
      $('#r-long-box').hidden = !data.long;
      $('#r-short-label').hidden = !data.long;
      $('#r-long').value = data.long ?? '';
      if (data.manage) $('#r-manage a').href = data.manage;
      $('#result').hidden = false;
      // New ads go between the converter and the link; the page then glides down past them to the link.
      await refreshAds($('#result'));
      scrollToMiddle($('.result', form));
      if (!data.manage) {
        saveRecent([{ name: data.name, url: data.url }, ...readRecent()].slice(0, 8));
        showRecent();
      }
    } catch (error) {
      showError(error.shown ? error.message : 'We could not reach the server. Check your connection and try again.');
    } finally {
      button.disabled = false;
      button.textContent = 'Convert link';
      form.classList.remove('busy');
    }
  });

  // WebMCP: lets an AI assistant in the browser use the converter directly.
  const modelContext = document.modelContext ?? navigator.modelContext;
  modelContext?.registerTool?.({
    name: 'create_direct_download_link',
    description: 'Convert a Google Drive, Docs, Sheets or Slides share link into a public link that starts the download directly, skipping the preview and the virus scan notice. The file must be shared as "Anyone with the link". Returns a short link, Google\'s own long link when there is no redirect, the file name and size.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The Google Drive share link' },
        format: { type: 'string', enum: ['docx', 'pdf', 'odt', 'txt', 'xlsx', 'csv', 'pptx'], description: 'Only for Google Docs, Sheets and Slides: the file type to download' },
        redirect_url: { type: 'string', description: 'Optional web page to open after the download starts' },
        redirect_delay: { type: 'integer', minimum: 3, maximum: 60, description: 'Seconds before the redirect. Default 5' },
      },
      required: ['url'],
    },
    async execute(input) {
      try {
        const { url, format, redirect_url, redirect_delay } = input ?? {};
        const data = await createLink({ url, format, redirect_url, redirect_delay });
        return JSON.stringify({ direct_link: data.url, long_link: data.long ?? undefined, file_name: data.name, file_size: data.size, note: data.warning });
      } catch (error) {
        return JSON.stringify({ error: error.shown ? error.message : 'The link could not be created. Try again.' });
      }
    },
  })?.catch?.(() => { /* the browser refused the tool; the form still works */ });
  modelContext?.registerTool?.({
    name: 'create_direct_download_links',
    description: 'Convert up to 20 Google Drive share links at once into direct download links. Each file must be shared as "Anyone with the link". Returns one result per link, in the same order, with an error for links that could not be converted.',
    inputSchema: {
      type: 'object',
      properties: {
        urls: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 20, description: 'Google Drive share links' },
        redirect_url: { type: 'string', description: 'Optional web page to open after each download starts' },
      },
      required: ['urls'],
    },
    async execute(input) {
      const urls = [...new Set((input?.urls ?? []).map(String))].slice(0, 20);
      const results = [];
      for (const url of urls) {
        try {
          const data = await createLink({ url, redirect_url: input?.redirect_url });
          results.push({ url, direct_link: data.url, long_link: data.long ?? undefined, file_name: data.name, file_size: data.size });
        } catch (error) {
          results.push({ url, error: error.shown ? error.message : 'The link could not be created.' });
        }
      }
      return JSON.stringify(results);
    },
  })?.catch?.(() => { /* the browser refused the tool */ });
}

// ---------- Download, then redirect ----------

const start = $('#start');
if (start) {
  const { file, next, delay } = start.dataset;
  const count = $('#count');
  // Coming back with the Back button must not download and redirect again.
  const entry = performance.getEntriesByType('navigation')[0];
  if (entry?.type !== 'back_forward') {
    // The response is an attachment, so this starts the download and leaves the page open.
    location.href = file;
    let left = Number(delay);
    const tick = () => {
      if (left <= 0) { location.href = next; return; }
      count.textContent = ` in ${left} second${left === 1 ? '' : 's'}`;
      left -= 1;
      setTimeout(tick, 1000);
    };
    tick();
  }
}

// ---------- Chart tooltip ----------

for (const chart of document.querySelectorAll('.chart')) {
  const tip = $('.tip', chart);
  chart.addEventListener('pointermove', (event) => {
    const day = event.target.closest('.day');
    if (!day) { tip.hidden = true; return; }
    const [date, opened, started, failed] = day.dataset.tip.split('|');
    tip.textContent = `${date}\nOpened ${opened}\nStarted ${started}\nFailed ${failed}`;
    tip.hidden = false;
    const box = chart.getBoundingClientRect();
    const x = event.clientX - box.left;
    const beside = x + 16 + tip.offsetWidth > box.width ? x - tip.offsetWidth - 16 : x + 16;
    tip.style.left = `${beside + chart.scrollLeft}px`;
  });
  chart.addEventListener('pointerleave', () => { tip.hidden = true; });
}

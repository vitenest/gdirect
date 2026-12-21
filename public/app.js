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

// ---------- Generator ----------

const form = $('#generator');
if (form) {
  const toggle = $('#use-redirect');
  const sync = () => { $('#redirect-fields').hidden = !toggle.checked; };
  toggle.addEventListener('change', () => { sync(); if (toggle.checked) $('#redirect_url').focus(); });
  sync(); // browsers restore the checkbox on reload

  // Google Docs, Sheets and Slides links can be exported in several formats.
  const options = [...form.format.options];
  const showFormats = () => {
    const kind = form.url.value.match(/docs\.google\.com\/(document|spreadsheets|presentation)\//)?.[1];
    $('#format-field').hidden = !kind;
    const chosen = form.format.value;
    form.format.replaceChildren(...options.filter((o) => o.dataset.kind === kind));
    if ([...form.format.options].some((o) => o.value === chosen)) form.format.value = chosen;
  };
  form.url.addEventListener('input', showFormats);
  showFormats();

  const showError = (text) => { $('#error').textContent = text; $('#error').hidden = !text; };

  const createLink = (body) => fetch('/api/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then(async (response) => {
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error), { shown: true });
    return data;
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormats();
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
      });
      $('#r-name').textContent = data.name;
      $('#r-size').textContent = data.size ?? '';
      $('#r-url').value = data.url;
      $('#r-test').href = data.url;
      $('#r-warning').textContent = data.warning ?? '';
      $('#r-warning').hidden = !data.warning;
      $('#r-manage').hidden = !data.manage;
      if (data.manage) $('#r-manage a').href = data.manage;
      $('#result').hidden = false;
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
    description: 'Convert a Google Drive, Docs, Sheets or Slides share link into a public link that starts the download directly. The file must be shared as "Anyone with the link". Returns the new link, file name and size.',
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
        return JSON.stringify({ direct_link: data.url, file_name: data.name, file_size: data.size, note: data.warning });
      } catch (error) {
        return JSON.stringify({ error: error.shown ? error.message : 'The link could not be created. Try again.' });
      }
    },
  })?.catch?.(() => { /* the browser refused the tool; the form still works */ });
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

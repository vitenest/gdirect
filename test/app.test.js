import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AD_PLACES } from '../src/settings.js';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140';
const id = (n) => `1TestFile${String(n).padStart(24, '0')}`;
const results = new Map(); // file id -> probe result
let server; let db; let base;

before(async () => {
  const created = createApp({
    dataDir: ':memory:', adminUser: 'boss', adminPassword: 'test-admin-pass',
    probe: async (link) => results.get(link.file_id) ?? { status: 'ok', name: 'big.zip', size: 5e9 },
    adHosts: () => ['https://ads.example'],
  });
  db = created.db;
  await new Promise((resolve) => { server = created.app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); server.closeAllConnections(); db.close(); });

/** A browser-like client with its own cookies and IP address. */
function client(ip) {
  const jar = new Map();
  return async (path, { body, json, headers = {}, method } = {}) => {
    const res = await fetch(base + path, {
      method: method ?? (body || json ? 'POST' : 'GET'), redirect: 'manual',
      headers: {
        'user-agent': CHROME, 'x-forwarded-for': ip, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(json && { 'content-type': 'application/json' }), ...headers,
      },
      body: json ? JSON.stringify(json) : body && new URLSearchParams(body),
    });
    for (const cookie of res.headers.getSetCookie()) {
      const [, key, value] = cookie.match(/^([^=]+)=([^;]*)/);
      if (value) jar.set(key, value); else jar.delete(key);
    }
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  };
}
async function make(as, file, extra = {}) {
  const res = await as('/api/links', { json: { url: `https://drive.google.com/file/d/${file}/view`, ...extra } });
  assert.equal(res.status, 201, res.text);
  const { url } = JSON.parse(res.text);
  // Plain links come back as Google's address; tests still reach them through their recorded code.
  return url.includes('/d/') ? new URL(url).pathname : `/d/${db.get('SELECT code FROM links WHERE file_id = ? ORDER BY id DESC', file).code}`;
}
const row = (path) => db.get('SELECT * FROM links WHERE code = ?', path.split('/')[2]);
const outcomes = (path) => db.all('SELECT outcome, reason FROM events WHERE link_id = ? ORDER BY id', row(path).id).map((e) => [e.outcome, e.reason].filter(Boolean).join(':'));
async function adminClient() {
  const boss = client('9.9.9.9');
  assert.equal((await boss('/login', { body: { email: 'boss', password: 'test-admin-pass' } })).location, '/admin');
  return boss;
}

test('a guest link goes straight to the file and is recorded', async () => {
  const guest = client('1.0.0.1');
  const path = await make(guest, id(1));
  const res = await guest(path);
  assert.equal(res.status, 302);
  assert.equal(res.location, `https://drive.usercontent.google.com/download?id=${id(1)}&export=download&confirm=t`);
  assert.deepEqual(outcomes(path), ['started']);
  assert.equal(row(path).user_id, null);
  assert.equal(row(path).creator_ip, '1.0.0.1');
});

test('previews, HEAD requests and later chunks are not counted', async () => {
  const guest = client('1.0.0.2');
  const path = await make(guest, id(2));
  assert.equal((await guest(path, { headers: { 'user-agent': 'WhatsApp/2.23' } })).status, 200);
  await guest(path, { method: 'HEAD' });
  await guest(path, { headers: { range: 'bytes=1000-' } });
  assert.deepEqual(outcomes(path), []);
});

test('a redirect link opens a page, then counts the download once', async () => {
  const guest = client('1.0.0.3');
  const path = await make(guest, id(3), { redirect_url: 'example.com/thanks', redirect_delay: 10 });
  const page = await guest(path);
  assert.equal(page.status, 200);
  assert.match(page.text, /data-next="https:\/\/example\.com\/thanks"/);
  assert.match(page.text, /data-delay="10"/);
  assert.deepEqual(outcomes(path), ['opened']);
  const file = page.text.match(/data-file="([^"]+)"/)[1];
  assert.equal((await guest(file)).status, 302);
  await guest(file);
  assert.deepEqual(outcomes(path), ['started']);
});

test('unsafe or looping redirects are refused', async () => {
  const guest = client('1.0.0.4');
  for (const redirect_url of ['javascript:alert(1)', 'data:text/html,x', 'nope', `${base}/d/abc`]) {
    const res = await guest('/api/links', { json: { url: id(4), redirect_url } });
    assert.equal(res.status, 400, redirect_url);
  }
});

test('files that cannot be downloaded are explained and counted as failed', async () => {
  const guest = client('1.0.0.5');
  results.set(id(5), { status: 'private' });
  assert.equal((await guest('/api/links', { json: { url: id(5) } })).status, 422);
  const path = await make(guest, id(6));
  results.set(id(6), { status: 'quota' });
  const res = await guest(path);
  assert.equal(res.status, 503);
  assert.match(res.text, /over its download limit/);
  assert.deepEqual(outcomes(path), ['failed:quota']);
});

test('if Google cannot be checked the visitor is still sent to the file', async () => {
  const guest = client('1.0.0.6');
  results.set(id(7), { status: 'unknown' });
  assert.equal((await guest(await make(guest, id(7)))).status, 302);
});

test('accounts see analytics for their own links only', async () => {
  const ana = client('2.0.0.1'); const ben = client('2.0.0.2');
  assert.equal((await ana('/dashboard')).location, '/login');
  await ana('/signup', { body: { email: 'Ana@example.com', password: 'long-enough-1' } });
  await ben('/signup', { body: { email: 'ben@example.com', password: 'long-enough-2' } });
  const path = await make(ana, id(8));
  const detail = `/dashboard/${path.split('/')[2]}`;
  await ben(path);
  assert.match((await ana(detail)).text, /Downloads started<\/span><strong>1</);
  assert.equal((await ben(detail)).status, 404);
  assert.equal((await ben(`${detail}/delete`, { method: 'POST' })).status, 404);

  await ana(detail, { body: { redirect_url: 'https://example.org/', redirect_delay: '20' } });
  assert.equal(row(path).redirect_url, 'https://example.org/');
  await ana(`${detail}/pause`, { method: 'POST' });
  assert.equal((await ben(path)).status, 410);
  await ana(`${detail}/resume`, { method: 'POST' });
  assert.equal((await ben(path)).status, 200);
  await ana(`${detail}/delete`, { method: 'POST' });
  assert.equal((await ben(path)).status, 410);
  assert.equal(row(path).status, 'removed', 'the record stays for the admin');

  assert.equal((await client('2.0.0.3')('/login', { body: { email: 'ana@example.com', password: 'wrong' } })).status, 401);
  assert.equal((await client('2.0.0.3')('/login', { body: { email: 'ana@example.com', password: 'long-enough-1' } })).location, '/dashboard');
});

test('the admin panel needs the environment credentials', async () => {
  const stranger = client('3.0.0.1');
  const path = await make(stranger, id(9));
  assert.equal((await stranger('/login', { body: { email: 'boss', password: 'nope' } })).status, 401);
  assert.equal((await stranger('/admin/users')).location, '/login');
  await stranger('/signup', { body: { email: 'plain@example.com', password: 'long-enough-9' } });
  assert.equal((await stranger('/admin/users')).location, '/dashboard');
  assert.equal((await stranger('/admin/settings', { body: { ad_code: '<script>x</script>' } })).location, '/dashboard');
  await stranger(`/admin/links/${row(path).id}/delete`, { method: 'POST' });
  assert.ok(row(path));
});

test('the admin sees guest links and can disable, enable and delete them', async () => {
  const guest = client('3.0.0.2'); const boss = await adminClient();
  const path = await make(guest, id(10)); const link = row(path);
  const list = await boss(`/admin?q=${encodeURIComponent(base + path)}`);
  assert.match(list.text, /Guest/); assert.match(list.text, /3\.0\.0\.2/);
  assert.equal((await boss(`/admin/links/${link.id}`)).status, 200);
  await boss(`/admin/links/${link.id}/disable`, { method: 'POST' });
  assert.equal((await guest(path)).status, 410);
  assert.equal((await guest(`${path}/file?e=1`)).status, 410);
  await boss(`/admin/links/${link.id}/enable`, { method: 'POST' });
  assert.equal((await guest(path)).status, 302);
  await boss(`/admin/links/${link.id}/delete`, { method: 'POST' });
  assert.equal((await guest(path)).status, 404);
});

test('blocking a file, an IP or a user stops their links', async () => {
  const boss = await adminClient(); const guest = client('4.0.0.1'); const other = client('4.0.0.2');
  const a = await make(guest, id(11)); const b = await make(other, id(11)); const c = await make(guest, id(12));
  await boss(`/admin/links/${row(a).id}/block-file`, { method: 'POST' });
  assert.equal((await other(b)).status, 410);
  assert.equal((await other('/api/links', { json: { url: id(11) } })).status, 403);
  await boss(`/admin/links/${row(c).id}/block-ip`, { method: 'POST' });
  assert.equal((await other(c)).status, 410);
  assert.equal((await guest('/api/links', { json: { url: id(13) } })).status, 403);
  await boss('/admin/blocks/remove', { body: { kind: 'ip', value: '4.0.0.1' } });
  assert.equal((await guest('/api/links', { json: { url: id(13) } })).status, 201);

  const cat = client('4.0.0.3');
  await cat('/signup', { body: { email: 'cat@example.com', password: 'long-enough-3' } });
  const d = await make(cat, id(14));
  const user = db.get("SELECT id FROM users WHERE email = 'cat@example.com'").id;
  await boss(`/admin/users/${user}/block`, { method: 'POST' });
  assert.equal((await other(d)).status, 410);
  assert.equal((await cat('/dashboard')).location, '/login');
  assert.equal((await cat('/login', { body: { email: 'cat@example.com', password: 'long-enough-3' } })).status, 403);
  await boss(`/admin/users/${user}/unblock`, { method: 'POST' });
  const reset = await boss(`/admin/users/${user}/reset`, { method: 'POST' });
  const password = reset.text.match(/id="pw"[^>]*value="([^"]+)"/)[1];
  assert.equal((await cat('/login', { body: { email: 'cat@example.com', password } })).location, '/dashboard');
});

test('forms posted from another site are refused', async () => {
  const res = await client('5.0.0.1')('/login', { body: { email: 'x@y.zz', password: 'x' }, headers: { origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
});

test('file names cannot inject HTML', async () => {
  const guest = client('5.0.0.2');
  results.set(id(15), { status: 'ok', name: '<script>x</script>.zip', size: 1 });
  const page = await guest(await make(guest, id(15), { redirect_url: 'https://example.com' }));
  assert.doesNotMatch(page.text, /<script>x/);
});

test('public pages load and state the required notices', async () => {
  const guest = client('5.0.0.3');
  for (const path of ['/', '/login', '/signup', '/terms', '/privacy', '/disclaimer', '/healthz', '/assets/app.css', '/assets/fonts/onest-latin-wght-normal.woff2']) {
    assert.equal((await guest(path)).status, 200, path);
  }
  const home = (await guest('/')).text;
  for (const text of ['No login required', 'not a Google product', 'https://vitenest.com/contact', 'https://viterank.com', 'Pirated content']) assert.ok(home.includes(text), text);
  assert.equal((await guest('/nope')).status, 404);
});

test('one panel: the admin has both menus, a client only their own', async () => {
  const boss = await adminClient(); const dan = client('6.0.0.1');
  await dan('/signup', { body: { email: 'dan@example.com', password: 'long-enough-4' } });
  const mine = (await dan('/dashboard')).text; const all = (await boss('/admin')).text;
  assert.ok(!mine.includes('href="/admin')); assert.ok(all.includes('href="/admin/settings"') && all.includes('href="/dashboard/account"'));
  for (const path of ['/dashboard', '/dashboard/account', '/admin', '/admin/users', '/admin/blocks', '/admin/settings']) assert.equal((await boss(path)).status, 200, path);
  assert.ok(!(await boss('/admin/users')).text.includes('/reset" data-confirm="Reset the password for boss'));
  const path = await make(boss, id(20));
  assert.equal((await boss(`/dashboard/${path.split('/')[2]}`)).status, 200);
});

test('the admin adds a client and gives them a link', async () => {
  const boss = await adminClient(); const guest = client('6.0.0.2'); const eve = client('6.0.0.3');
  const path = await make(guest, id(21));
  const added = await boss('/admin/users', { body: { email: 'eve@example.com' } });
  const password = added.text.match(/id="pw"[^>]*value="([^"]+)"/)[1];
  assert.equal((await boss('/admin/users', { body: { email: 'eve@example.com' } })).status, 400);
  assert.match((await boss(`/admin/links/${row(path).id}/give`, { body: { email: 'nobody@example.com' } })).location, /given=no/);
  await boss(`/admin/links/${row(path).id}/give`, { body: { email: 'eve@example.com' } });
  assert.equal((await eve('/login', { body: { email: 'eve@example.com', password } })).location, '/dashboard');
  assert.equal((await eve(`/dashboard/${path.split('/')[2]}`)).status, 200);
});

test('ads and Tag Manager load on public pages only', async () => {
  const boss = await adminClient(); const guest = client('6.0.0.4');
  assert.ok((await guest('/')).text.includes('data-site="vn_'));
  assert.equal((await boss('/admin/settings', { body: { ads_on: '1', ad_code: 'hello', gtm_id: '' } })).status, 400);
  assert.equal((await boss('/admin/settings', { body: { ads_on: '1', ad_code: '', gtm_id: "GTM-1');alert(1)" } })).status, 400);
  const code = '<script async src="https://vitenest.com/embed.js" data-site="vn_test"></script>';
  await boss('/admin/settings', { body: { ads_on: '1', ad_code: code, gtm_id: 'gtm-abc1234', google_verify: '<meta name="google-site-verification" content="abcdefghijk123" />' } });
  for (const path of ['/', '/guides', '/google-docs-direct-download-link']) {
    const { text } = await guest(path);
    assert.ok(text.includes(code) && text.includes('GTM-ABC1234') && text.includes('content="abcdefghijk123"'), path);
  }
  for (const path of ['/login', '/signup', '/privacy', '/nope', '/d/missing0']) {
    const { text } = await guest(path);
    assert.ok(!text.includes('vn_test') && !text.includes('GTM-ABC'), path);
  }
  assert.ok(!(await boss('/dashboard')).text.includes('data-site='));
  await boss('/admin/settings', { body: { ad_code: code } });
  assert.ok(!(await guest('/')).text.includes('vn_test'));
});

test('documents export in the chosen format', async () => {
  const guest = client('6.0.0.5');
  // Plain links come back as Google's export address straight away.
  const go = async (url, format) => JSON.parse((await guest('/api/links', { json: { url, format } })).text).long;
  assert.match(await go(`https://docs.google.com/document/d/${id(22)}/edit`, 'pdf'), /document.*format=pdf/);
  assert.match(await go(`https://docs.google.com/spreadsheets/d/${id(23)}/edit`, 'bad'), /format=xlsx/);
  assert.match(await go(`https://docs.google.com/presentation/d/${id(24)}/edit`, 'pdf'), /export\/pdf$/);
});

test('every page in the sitemap works and has its own title and valid schema', async () => {
  const guest = client('6.0.0.6'); const titles = new Set();
  const urls = [...(await guest('/sitemap.xml')).text.matchAll(/<loc>([^<]+)/g)].map((m) => m[1]);
  assert.ok(urls.length > 14);
  for (const url of urls) {
    const { status, text } = await guest(new URL(url).pathname);
    assert.equal(status, 200, url);
    titles.add(text.match(/<title>([^<]+)/)[1]);
    assert.ok(text.includes(`rel="canonical" href="${url}"`), url);
    assert.equal(text.match(/<h1/g).length, 1, url);
    const schema = text.match(/ld\+json">(.*?)<\/script>/s);
    if (schema) JSON.parse(schema[1]);
  }
  assert.equal(titles.size, urls.length);
  for (const path of ['/robots.txt', '/llms.txt', '/favicon.ico', '/site.webmanifest', '/assets/og.png']) assert.equal((await guest(path)).status, 200, path);
});

test('every ad place with a ViteNest name is on a page once, and the ad list loads early', async () => {
  const guest = client('6.0.0.7');
  await (await adminClient())('/admin/settings', { body: { ads_on: '1', ad_code: '<script async src="https://vitenest.com/embed.js" data-site="vn_test"></script>', scroll_ads: '1', scroll_gap: '1.5', scroll_max: '8' } });
  const link = await make(guest, id(25), { redirect_url: 'https://example.com/thanks' });
  const pages = await Promise.all(['/', '/guides', '/google-docs-direct-download-link', link].map(async (path) => (await guest(path)).text));
  // The scroll place is added by the browser while people scroll; the page only carries its settings.
  assert.ok(pages[0].includes('<template id="scroll-ads" data-gap="1.5" data-max="8">'));
  for (const [key, , place, pcOnly] of AD_PLACES.filter(([key]) => key !== 'scroll')) {
    const counts = pages.map((text) => text.split(`id="ad-${key}"`).length - 1);
    assert.equal(Math.max(...counts), place ? 1 : 0, `${key}: ${counts}`);
    if (place) assert.ok(pages.some((text) => text.includes(`id="ad-${key}" data-place="${place}"${pcOnly ? ' data-pc' : ''}>`)), key);
  }
  // The ad code is in the head, after a preload of the ad list.
  const head = pages[0].slice(0, pages[0].indexOf('</head>'));
  assert.ok(head.includes('<link rel="preload" href="https://vitenest.com/embed/vn_test" as="fetch" crossorigin="anonymous">') && head.includes('data-site="vn_test"') && head.includes('<link rel="preconnect" href="https://ads.example">'));
});

test('empty ad places are outlined on localhost and for the admin only', async () => {
  const boss = await adminClient(); const guest = client('6.0.0.8');
  const headers = { 'x-forwarded-host': 'gdirectlink.com' };
  const outlined = async (as, path, options) => (await as(path, options)).text.includes('show-places');
  assert.ok(await outlined(guest, '/'));
  assert.ok(!await outlined(guest, '/', { headers }));
  assert.ok(!await outlined(guest, '/?places=1', { headers }));
  assert.ok(!await outlined(boss, '/', { headers }));
  assert.ok(await outlined(boss, '/?places=1', { headers }));
});

test('public pages link to the ViteNest tools in a new tab', async () => {
  const guest = client('6.0.0.9');
  for (const path of ['/', '/guides', '/google-docs-direct-download-link', '/terms']) {
    const links = (await guest(path)).text.match(/<a href="https:\/\/vitenest\.com\/tools" target="_blank" rel="noopener"/g) ?? [];
    assert.ok(links.length >= (path === '/terms' ? 3 : 4), `${path}: ${links.length}`);
  }
});

test('ad places use ViteNest names, and the converter has Paste and Clear', async () => {
  const { text } = await client('6.0.1.0')('/');
  assert.ok(text.includes('id="paste"') && text.includes('id="clear"') && text.includes('id="ad-result-top"') && text.includes('id="ad-result-bottom"'));
  assert.ok((await (await adminClient())('/admin/settings')).text.includes('<code>sidebar</code>'));
});

test('bulk page, Convert another and private caching', async () => {
  const guest = client('6.0.1.1');
  const page = await guest('/google-drive-bulk-link-converter');
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('data-mode="bulk"') && page.text.includes('id="urls"') && page.text.includes('data-again'));
  assert.ok(page.text.includes('id="ad-bulk-top"') && page.text.includes('id="ad-bulk-bottom"'));
  const res = await fetch(`${base}/`);
  assert.equal(res.headers.get('cache-control'), 'private, no-cache');
  const made = await fetch(`${base}/api/links`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '6.0.1.1' }, body: JSON.stringify({ url: `https://drive.google.com/file/d/${id(30)}/view` }) });
  assert.equal(made.headers.get('cache-control'), 'no-store');
  // Another visitor's page never contains the link.
  const code = new URL((await made.json()).url).pathname;
  assert.ok(!(await client('6.0.1.2')('/')).text.includes(code));
});

test('profile menu, tracking choice and email change', async () => {
  const dee = client('6.0.2.1');
  await dee('/signup', { body: { email: 'dee@example.com', password: 'long-enough-4' } });
  const home = await dee('/');
  assert.ok(home.text.includes('class="profile"') && home.text.includes('dee@example.com') && !home.text.includes('href="/signup">Sign up<'));
  assert.ok(home.text.includes('id="track" checked'));
  assert.ok(!(await client('6.0.2.9')('/')).text.includes('id="track" checked'));

  const kept = JSON.parse((await dee('/api/links', { json: { url: `https://drive.google.com/file/d/${id(31)}/view` } })).text);
  const loose = JSON.parse((await dee('/api/links', { json: { url: `https://drive.google.com/file/d/${id(32)}/view`, track: false } })).text);
  assert.ok(kept.manage && !loose.manage);
  const dash = await dee('/dashboard');
  assert.ok(dash.text.includes(new URL(kept.url).pathname.slice(3)) && loose.long?.startsWith('https://drive.usercontent.google.com/download?id=') && !kept.long);

  assert.equal((await dee('/dashboard/email', { body: { email: 'dee2@example.com', current: 'nope-nope' } })).location, '/dashboard/account?done=wrong');
  assert.equal((await dee('/dashboard/email', { body: { email: 'ana@example.com', current: 'long-enough-4' } })).location, '/dashboard/account?done=taken');
  assert.equal((await dee('/dashboard/email', { body: { email: 'dee2@example.com', current: 'long-enough-4' } })).location, '/dashboard/account?done=email');
  const again = client('6.0.2.2');
  assert.equal((await again('/login', { body: { email: 'dee2@example.com', password: 'long-enough-4' } })).status, 303);
});

test('plain links give a short and a long link, redirect and tracking only the short one', async () => {
  const guest = client('6.0.3.1');
  const plain = JSON.parse((await guest('/api/links', { json: { url: `https://drive.google.com/file/d/${id(33)}/view` } })).text);
  assert.equal(plain.long, `https://drive.usercontent.google.com/download?id=${id(33)}&export=download&confirm=t`);
  assert.ok(new URL(plain.url).pathname.startsWith('/d/'));
  const redirected = JSON.parse((await guest('/api/links', { json: { url: `https://drive.google.com/file/d/${id(34)}/view`, redirect_url: 'https://example.com/thanks' } })).text);
  assert.ok(redirected.long === null && new URL(redirected.url).pathname.startsWith('/d/'));
});

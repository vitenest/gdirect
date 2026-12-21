import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, newCode, stats, LINK_COUNTS } from './db.js';
import { createSettings, SettingError } from './settings.js';
import { adHostFinder } from './adhosts.js';
import { bySlug } from './guides.js';
import { sitemap, robots, llms } from './seo.js';
import { parseDriveUrl, downloadUrl, cleanFormat, probe as realProbe, withCache, LinkError } from './drive.js';
import { createAuth, createLimiter, hashPassword, checkPassword } from './auth.js';
import * as pages from './pages.js';
import * as admin from './admin-pages.js';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const MIN = 60_000;
const BOTS = /facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|skypeuripreview|pinterest|redditbot|googlebot|bingbot|yandex|baiduspider|applebot|crawler|spider/i;

const CREATE_ERRORS = {
  private: 'This file is private. In Google Drive open Share, set General access to “Anyone with the link”, then try again.',
  not_found: 'Google Drive says this file does not exist. Check the link, or whether the file was deleted.',
};

export function createApp({ dataDir, baseUrl, adminUser, adminPassword, trustProxy = 1, probe = realProbe, adHosts = adHostFinder() }) {
  const db = openDb(dataDir);
  const auth = createAuth(db, { adminUser, adminPassword });
  const settings = createSettings(db);
  const allow = createLimiter();
  const cachedProbe = withCache(probe);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);

  const shortUrl = (req, code) => `${req.base}/d/${code}`;
  const isBlocked = (kind, value) => Boolean(db.get('SELECT 1 FROM blocks WHERE kind = ? AND value = ?', kind, value ?? ''));

  const STRICT = "default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  // Ad networks load scripts, frames and images from many hosts, so pages with ads allow any https source.
  const WITH_ADS = "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
  /** For public pages only: never on pages that take a password or show someone's data. */
  const withTags = (req, res, next) => {
    req.tags = settings.read();
    // Outline the empty ad places on a developer's computer, and for the admin on request.
    req.tags.showPlaces = ['localhost', '127.0.0.1'].includes(req.hostname) || (req.isAdmin && req.query.places === '1');
    if (req.tags.gtmId || (req.tags.adsOn && req.tags.adCode)) res.set('Content-Security-Policy', WITH_ADS);
    req.tags.adHosts = req.tags.adsOn ? adHosts(req.tags.adCode, req.base && new URL(req.base).origin) : [];
    next();
  };

  app.use((req, res, next) => {
    req.base = baseUrl || `${req.protocol}://${req.host}`;
    res.set({
      // Pages can show who is logged in and the links they made, so shared caches must never keep them.
      'Cache-Control': 'private, no-cache',
      'Content-Security-Policy': STRICT,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    next();
  });
  app.get('/healthz', (_req, res) => res.type('text').send('ok'));
  app.use('/assets/fonts', express.static(path('../node_modules/@fontsource-variable/onest/files'), { maxAge: '365d', immutable: true }));
  app.use('/assets', express.static(path('../public'), { maxAge: '1h' }));
  app.get('/favicon.ico', (_req, res) => res.sendFile(path('../public/favicon.ico'), { maxAge: '1d' }));
  app.get('/site.webmanifest', (_req, res) => res.sendFile(path('../public/site.webmanifest'), { maxAge: '1d' }));
  app.get('/robots.txt', (req, res) => res.type('text').send(robots(req.base)));
  app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(sitemap(req.base)));
  app.get('/llms.txt', (req, res) => res.type('text/plain').send(llms(req.base)));

  app.use(express.urlencoded({ extended: false, limit: '20kb' }), express.json({ limit: '20kb' }));
  app.use((req, _res, next) => {
    // Node reports IPv4 as ::ffff:1.2.3.4 on a dual-stack socket. Keep one spelling so blocks match.
    req.clientIp = (req.ip ?? '').replace(/^::ffff:/i, '');
    next();
  });
  app.use(auth.load);
  app.use((req, res, next) => {
    req.body ??= {};
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    // Cross-site POSTs are refused. Browsers always send Origin on them.
    const from = req.get('origin');
    let host;
    try { host = from && new URL(from).host; } catch { host = 'invalid'; }
    if (from && host !== req.host && from !== baseUrl) {
      return res.status(403).send(pages.message(req, 'Request blocked', 'This form was sent from another site.'));
    }
    next();
  });

  // ---------- Creating links ----------

  function cleanRedirect(req, value) {
    const text = String(value ?? '').trim();
    if (!text) return null;
    let url;
    try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`); } catch { /* handled below */ }
    if (!url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.') || url.href.length > 2000 || url.username) {
      throw new LinkError('Enter a full web address for the redirect, like https://example.com/thanks.');
    }
    if ([req.host, baseUrl && new URL(baseUrl).host].includes(url.host) && url.pathname.startsWith('/d/')) {
      throw new LinkError('The redirect cannot point to another download link.');
    }
    return url.href;
  }
  const cleanDelay = (value) => Math.min(60, Math.max(3, Math.round(Number(value)) || 5));

  app.post('/api/links', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    // Logged-in people can choose not to keep a link in their dashboard.
    const owner = req.body.track === false ? null : req.user?.id ?? null;
    try {
      if (!allow(`create:${req.user?.id ?? req.clientIp}`, req.user ? 200 : 40, 60 * MIN)) {
        return res.status(429).json({ error: 'You have made a lot of links in the last hour. Please wait a while.' });
      }
      if (isBlocked('ip', req.clientIp)) return res.status(403).json({ error: 'You are blocked from creating links because of a policy violation.' });

      const parsed = parseDriveUrl(req.body.url);
      const redirect = cleanRedirect(req, req.body.redirect_url);
      if (isBlocked('file', parsed.fileId)) return res.status(403).json({ error: 'This file has been blocked for breaking our policy.' });

      const row = { kind: parsed.kind, file_id: parsed.fileId, resource_key: parsed.resourceKey, format: cleanFormat(parsed.kind, req.body.format) };
      let check = await probe(row);
      // An uploaded .docx opened in Docs has a docs.google.com URL but is really a plain file.
      if (check.status !== 'ok' && row.kind !== 'file') {
        const asFile = await probe({ ...row, kind: 'file' });
        if (asFile.status === 'ok') { row.kind = 'file'; row.format = null; check = asFile; }
      }
      if (CREATE_ERRORS[check.status]) return res.status(422).json({ error: CREATE_ERRORS[check.status] });

      const code = newCode();
      // Without a redirect or tracking people also get Google's own long address, which never passes through us.
      const plain = !redirect && !owner;
      db.run(`INSERT INTO links (code, kind, file_id, resource_key, file_name, file_size, redirect_url, redirect_delay, user_id, creator_ip, creator_ua, created_at, format, plain)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      code, row.kind, row.file_id, row.resource_key, check.name ?? null, check.size ?? null, redirect,
      cleanDelay(req.body.redirect_delay), owner, req.clientIp, (req.get('user-agent') ?? '').slice(0, 300), Date.now(), row.format, plain ? 1 : 0);

      const warnings = {
        quota: 'Google has paused downloads of this file because too many people fetched it recently. Your link will work once Google lifts that, usually within 24 hours.',
        unknown: 'We could not check this file with Google just now. Open the link once yourself before you share it.',
      };
      res.status(201).json({
        url: shortUrl(req, code),
        long: plain ? downloadUrl(row) : null,
        name: check.name ?? 'Google Drive file',
        size: pages.size(check.size),
        manage: owner ? `/dashboard/${code}` : null,
        warning: warnings[check.status] ?? null,
      });
    } catch (err) {
      if (err instanceof LinkError) return res.status(400).json({ error: err.message });
      throw err;
    }
  });

  // ---------- Download links ----------

  const visitor = (req) => createHash('sha256')
    .update(`${db.secret}${new Date().toISOString().slice(0, 10)}${req.clientIp}${req.get('user-agent')}`).digest('hex').slice(0, 16);

  function device(ua = '') {
    if (/ipad|tablet|android(?!.*mobile)/i.test(ua)) return 'Tablet';
    if (/mobi|iphone|android/i.test(ua)) return 'Phone';
    if (/windows|macintosh|linux|cros/i.test(ua)) return 'Computer';
    return 'Other';
  }

  function referrer(req) {
    try {
      const host = new URL(req.get('referer')).host;
      return host === req.host ? 'Direct or unknown' : host.replace(/^www\./, '').slice(0, 100);
    } catch { return 'Direct or unknown'; }
  }

  const record = (req, link, outcome, reason = null) => db.run(
    'INSERT INTO events (link_id, at, outcome, reason, visitor, device, referrer) VALUES (?, ?, ?, ?, ?, ?, ?)',
    link.id, Date.now(), outcome, reason, visitor(req), device(req.get('user-agent')), referrer(req)).lastInsertRowid;

  function liveLink(code) {
    const link = db.get('SELECT l.*, u.blocked AS owner_blocked FROM links l LEFT JOIN users u ON u.id = l.user_id WHERE code = ?', code);
    if (!link) return { gone: 'missing' };
    if (link.status === 'disabled' || link.owner_blocked || isBlocked('file', link.file_id)) return { gone: 'blocked' };
    if (link.status !== 'active') return { gone: link.status };
    return { link };
  }

  app.use('/d', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
    next();
  });

  app.get('/d/:code', withTags, async (req, res) => {
    const { link, gone } = liveLink(req.params.code);
    // Error pages have no content of ours to put ads next to, and ad networks forbid it.
    const noTags = () => { req.tags = undefined; res.set('Content-Security-Policy', STRICT); };
    if (gone) { noTags(); return res.status(gone === 'missing' ? 404 : 410).send(pages.goneLink(req, gone)); }
    // Browser prefetches and chat-app link previews are not people opening the link.
    if (/prefetch|prerender/i.test(`${req.get('sec-purpose')}${req.get('purpose')}`)) return res.status(503).end();
    if (BOTS.test(req.get('user-agent') ?? '')) return res.send(pages.linkPreview(req, link));

    // Download managers ask again for later chunks of the same download; count only the first.
    const counts = req.method === 'GET' && !/^bytes=[1-9]/.test(req.get('range') ?? '');
    const check = await cachedProbe(link);
    if (check.status === 'ok' && check.name && (check.name !== link.file_name || (check.size ?? null) !== link.file_size)) {
      link.file_name = check.name;
      link.file_size = check.size ?? null;
      db.run('UPDATE links SET file_name = ?, file_size = ? WHERE id = ?', link.file_name, link.file_size, link.id);
    }
    if (check.status !== 'ok' && check.status !== 'unknown') {
      noTags();
      if (counts) record(req, link, 'failed', check.status);
      return res.status(check.status === 'quota' ? 503 : 404).send(pages.failedDownload(req, check.status));
    }
    if (!link.redirect_url) {
      if (counts) record(req, link, 'started');
      return res.redirect(302, downloadUrl(link));
    }
    res.send(pages.startDownload(req, link, counts ? record(req, link, 'opened') : 0));
  });

  // The redirect page fetches the file through here, which marks that open as started.
  app.get('/d/:code/file', (req, res) => {
    const { link, gone } = liveLink(req.params.code);
    if (gone) return res.status(gone === 'missing' ? 404 : 410).send(pages.goneLink(req, gone));
    if (req.method === 'GET') {
      db.run("UPDATE events SET outcome = 'started' WHERE id = ? AND link_id = ? AND outcome = 'opened'",
        Math.trunc(Number(req.query.e)) || 0, link.id);
    }
    res.redirect(302, downloadUrl(link));
  });

  // ---------- Public pages ----------

  app.get('/', withTags, (req, res) => res.send(pages.home(req)));
  app.get('/guides', withTags, (req, res) => res.send(pages.guideIndex(req)));
  app.get('/terms', (req, res) => res.send(pages.terms(req)));
  app.get('/privacy', (req, res) => res.send(pages.privacy(req)));
  app.get('/disclaimer', (req, res) => res.send(pages.disclaimer(req)));

  // ---------- Accounts ----------

  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const cleanEmail = (value) => String(value ?? '').trim().toLowerCase();

  app.get(['/login', '/signup'], (req, res) => {
    if (req.user) return res.redirect(req.isAdmin ? '/admin' : '/dashboard');
    res.send(pages.account(req, req.path.startsWith('/signup') ? 'signup' : 'login'));
  });

  app.post('/signup', async (req, res) => {
    const email = cleanEmail(req.body.email);
    const password = String(req.body.password ?? '');
    const fail = (status, error) => res.status(status).send(pages.account(req, 'signup', { error, email }));
    if (!allow(`signup:${req.clientIp}`, 10, 60 * MIN)) return fail(429, 'Too many attempts. Please wait an hour.');
    if (isBlocked('ip', req.clientIp)) return fail(403, 'You are blocked from signing up because of a policy violation.');
    if (!EMAIL.test(email) || email.length > 200) return fail(400, 'Enter a valid email address.');
    if (password.length < 8 || password.length > 200) return fail(400, 'Use a password of at least 8 characters.');
    if (auth.isAdminEmail(email)) return fail(409, 'That email already has an account. Log in instead.');
    const hash = await hashPassword(password);
    const added = db.run('INSERT OR IGNORE INTO users (email, pass, created_at) VALUES (?, ?, ?)', email, hash, Date.now());
    if (!added.changes) return fail(409, 'That email already has an account. Log in instead.');
    auth.startUser(req, res, added.lastInsertRowid);
    res.redirect(303, '/dashboard');
  });

  app.post('/login', async (req, res) => {
    const email = cleanEmail(req.body.email);
    const fail = (status, error) => res.status(status).send(pages.account(req, 'login', { error, email }));
    const slow = 'Too many attempts. Please wait 15 minutes.';
    if (!allow(`login:${req.clientIp}`, 15, 15 * MIN)) return fail(429, slow);
    // Checked before the per-name limit, so nobody can lock the admin out by guessing.
    if (auth.checkAdmin(email, req.body.password)) {
      auth.startUser(req, res, await auth.adminAccount(), true);
      return res.redirect(303, '/admin');
    }
    if (!allow(`login:${email}`, 30, 15 * MIN)) return fail(429, slow);
    const user = db.get('SELECT * FROM users WHERE email = ?', email);
    if (!(await checkPassword(String(req.body.password ?? ''), user?.pass))) return fail(401, 'Wrong email or password.');
    if (user.blocked) return fail(403, 'This account is blocked for breaking our policy.');
    auth.startUser(req, res, user.id);
    res.redirect(303, '/dashboard');
  });

  app.post('/logout', (req, res) => {
    auth.end(req, res);
    res.redirect(303, '/');
  });

  // ---------- Panel: every client ----------

  app.use(['/dashboard', '/admin'], (req, res, next) => {
    // The opener policy stops a public page from opening the panel in a window and reading it.
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Cross-Origin-Opener-Policy': 'same-origin' });
    // Panel pages are only for real page visits, not for scripts (such as ads) on our public pages.
    const dest = req.get('sec-fetch-dest');
    if (dest && dest !== 'document') return res.status(403).type('text').send('Open this page in the browser.');
    if (!req.user) return res.redirect(303, '/login');
    next();
  });
  const days = (req) => ([7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30);

  app.get('/dashboard', (req, res) => {
    const links = db.all(`SELECT l.*, ${LINK_COUNTS} FROM links l WHERE user_id = ? AND status != 'removed' ORDER BY id DESC LIMIT 500`, req.user.id);
    res.send(pages.dashboard(req, links, stats(db, ['user', req.user.id], days(req))));
  });
  app.get('/dashboard/account', (req, res) => res.send(pages.profile(req, req.query.done)));

  app.post('/dashboard/email', async (req, res) => {
    const done = (code) => res.redirect(303, `/dashboard/account?done=${code}`);
    if (req.isAdmin) return res.redirect(303, '/dashboard/account');
    if (!allow(`password:${req.user.id}`, 10, 15 * MIN)) return done('slow');
    if (!(await checkPassword(String(req.body.current ?? ''), req.user.pass))) return done('wrong');
    const email = cleanEmail(req.body.email);
    if (!EMAIL.test(email) || email.length > 200) return done('bad');
    if (auth.isAdminEmail(email) || db.get('SELECT 1 FROM users WHERE email = ? AND id != ?', email, req.user.id)) return done('taken');
    db.run('UPDATE users SET email = ? WHERE id = ?', email, req.user.id);
    done('email');
  });

  app.post('/dashboard/password', async (req, res) => {
    const next = String(req.body.next ?? '');
    const done = (code) => res.redirect(303, `/dashboard/account?done=${code}`);
    if (req.isAdmin) return res.redirect(303, '/dashboard/account');
    if (!allow(`password:${req.user.id}`, 10, 15 * MIN)) return done('slow');
    if (!(await checkPassword(String(req.body.current ?? ''), req.user.pass))) return done('wrong');
    if (next.length < 8 || next.length > 200) return done('short');
    db.run('UPDATE users SET pass = ? WHERE id = ?', await hashPassword(next), req.user.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', req.user.id);
    auth.startUser(req, res, req.user.id);
    done('password');
  });

  app.param('own', (req, res, next, code) => {
    req.link = db.get("SELECT * FROM links WHERE code = ? AND user_id = ? AND status != 'removed'", code, req.user.id);
    if (!req.link) return res.status(404).send(pages.message(req, 'Link not found', 'It may have been deleted.'));
    next();
  });

  app.get('/dashboard/:own', (req, res) => {
    res.send(pages.linkDetail(req, req.link, stats(db, ['link', req.link.id], days(req)), {
      url: shortUrl(req, req.link.code), saved: req.query.saved === '1',
    }));
  });

  app.post('/dashboard/:own', (req, res) => {
    try {
      db.run('UPDATE links SET redirect_url = ?, redirect_delay = ? WHERE id = ?',
        cleanRedirect(req, req.body.redirect_url), cleanDelay(req.body.redirect_delay), req.link.id);
      res.redirect(303, `/dashboard/${req.link.code}?saved=1#redirect`);
    } catch (err) {
      if (!(err instanceof LinkError)) throw err;
      res.status(400).send(pages.linkDetail(req, { ...req.link, redirect_url: String(req.body.redirect_url) },
        stats(db, ['link', req.link.id], 30), { url: shortUrl(req, req.link.code), error: err.message }));
    }
  });

  app.post('/dashboard/:own/:action', (req, res, next) => {
    const { action } = req.params;
    if (action === 'pause') db.run("UPDATE links SET status = 'paused' WHERE id = ? AND status = 'active'", req.link.id);
    else if (action === 'resume') db.run("UPDATE links SET status = 'active' WHERE id = ? AND status = 'paused'", req.link.id);
    else if (action === 'delete') {
      // The record stays for the admin. A link an admin disabled keeps that status.
      db.run("UPDATE links SET status = 'removed' WHERE id = ? AND status != 'disabled'", req.link.id);
      return res.redirect(303, '/dashboard');
    } else return next();
    res.redirect(303, `/dashboard/${req.link.code}`);
  });

  // ---------- Panel: admin only ----------

  app.use('/admin', (req, res, next) => (req.isAdmin ? next() : res.redirect(303, '/dashboard')));

  const PER_PAGE = 50;
  const FILTERS = {
    all: '1',
    active: "l.status = 'active'",
    disabled: "l.status = 'disabled'",
    guest: 'l.user_id IS NULL',
    members: 'l.user_id IS NOT NULL',
    redirect: 'l.redirect_url IS NOT NULL',
  };
  const contains = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

  app.get('/admin', (req, res) => {
    const filter = Object.hasOwn(FILTERS, String(req.query.filter)) ? req.query.filter : 'all';
    const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
    const q = String(req.query.q ?? '').trim().slice(0, 300);
    // A whole short link or Drive link can be pasted into the search box.
    const term = q.match(/\/d\/([\w-]+)/)?.[1] ?? q.match(/[?&]id=([\w-]+)/)?.[1] ?? q;
    const columns = ['l.code', 'l.file_name', 'l.file_id', 'l.redirect_url', 'l.creator_ip', 'u.email'];
    const where = `${FILTERS[filter]} AND (? = '%%' OR ${columns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`;
    const args = Array(columns.length + 1).fill(contains(term));
    const from = 'FROM links l LEFT JOIN users u ON u.id = l.user_id';
    res.send(admin.links(req, {
      filter, q, page,
      pageCount: Math.max(1, Math.ceil(db.get(`SELECT COUNT(*) AS n ${from} WHERE ${where}`, ...args).n / PER_PAGE)),
      rows: db.all(`SELECT l.*, u.email, u.blocked AS owner_blocked,
        EXISTS (SELECT 1 FROM blocks b WHERE b.kind = 'file' AND b.value = l.file_id) AS file_blocked, ${LINK_COUNTS}
        ${from} WHERE ${where} ORDER BY l.id DESC LIMIT ${PER_PAGE} OFFSET ?`, ...args, (page - 1) * PER_PAGE),
      stats: stats(db, ['site', 0], days(req)),
    }));
  });

  const GIVEN = {
    yes: ['ok', 'The client now has this link in their panel.'],
    no: ['error', 'No client has that email. Add them under Clients first.'],
  };
  app.get('/admin/links/:id', (req, res) => {
    const link = db.get(`SELECT l.*, u.email, u.blocked AS owner_blocked,
      EXISTS (SELECT 1 FROM blocks b WHERE b.kind = 'file' AND b.value = l.file_id) AS file_blocked,
      EXISTS (SELECT 1 FROM blocks b WHERE b.kind = 'ip' AND b.value = l.creator_ip) AS ip_blocked
      FROM links l LEFT JOIN users u ON u.id = l.user_id WHERE l.id = ?`, Math.trunc(Number(req.params.id)) || 0);
    if (!link) return res.redirect(303, '/admin');
    res.send(admin.link(req, link, stats(db, ['link', link.id], days(req)), shortUrl(req, link.code), GIVEN[req.query.given]));
  });

  app.post('/admin/links/:id/:action', (req, res, next) => {
    const link = db.get('SELECT * FROM links WHERE id = ?', Math.trunc(Number(req.params.id)) || 0);
    if (!link) return res.redirect(303, '/admin');
    const block = (kind, value) => db.run('INSERT OR IGNORE INTO blocks VALUES (?, ?, ?)', kind, value, Date.now());
    switch (req.params.action) {
      case 'disable': db.run("UPDATE links SET status = 'disabled' WHERE id = ?", link.id); break;
      case 'enable': db.run("UPDATE links SET status = 'active' WHERE id = ? AND status = 'disabled'", link.id); break;
      case 'delete': db.run('DELETE FROM links WHERE id = ?', link.id); return res.redirect(303, '/admin');
      case 'block-file': block('file', link.file_id); break;
      case 'block-ip':
        if (link.creator_ip) {
          block('ip', link.creator_ip);
          db.run("UPDATE links SET status = 'disabled' WHERE creator_ip = ? AND user_id IS NULL AND status = 'active'", link.creator_ip);
        }
        break;
      case 'give': {
        const client = db.get('SELECT id FROM users WHERE email = ?', cleanEmail(req.body.email));
        if (client) db.run('UPDATE links SET user_id = ? WHERE id = ?', client.id, link.id);
        return res.redirect(303, `/admin/links/${link.id}?given=${client ? 'yes' : 'no'}`);
      }
      default: return next();
    }
    res.redirect(303, `/admin/links/${link.id}`);
  });

  const userList = (req, q, note) => admin.users(req, q, db.all(
      `SELECT u.*, (SELECT COUNT(*) FROM links l WHERE l.user_id = u.id) AS links FROM users u
       WHERE email LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 500`, contains(q)).filter((u) => !auth.isAdminEmail(u.email)), note);
  app.get('/admin/users', (req, res) => res.send(userList(req, String(req.query.q ?? '').trim().slice(0, 200))));

  const randomPassword = () => randomBytes(9).toString('base64url');
  app.post('/admin/users', async (req, res) => {
    const email = cleanEmail(req.body.email);
    const fail = (text) => res.status(400).send(userList(req, '', ['error', text]));
    if (!EMAIL.test(email) || email.length > 200) return fail('Enter a valid email address.');
    const password = randomPassword();
    const hash = await hashPassword(password);
    if (auth.isAdminEmail(email) || !db.run('INSERT OR IGNORE INTO users (email, pass, created_at) VALUES (?, ?, ?)', email, hash, Date.now()).changes) {
      return fail('That email already has an account.');
    }
    res.send(admin.newPassword(req, email, password, true));
  });

  app.post('/admin/users/:id/:action', async (req, res, next) => {
    const user = db.get('SELECT * FROM users WHERE id = ?', Math.trunc(Number(req.params.id)) || 0);
    if (!user || auth.isAdminEmail(user.email)) return res.redirect(303, '/admin/users');
    const endSessions = () => db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
    switch (req.params.action) {
      case 'block': db.run('UPDATE users SET blocked = 1 WHERE id = ?', user.id); endSessions(); break;
      case 'unblock': db.run('UPDATE users SET blocked = 0 WHERE id = ?', user.id); break;
      case 'delete':
        db.run("UPDATE links SET status = 'disabled' WHERE user_id = ?", user.id);
        db.run('DELETE FROM users WHERE id = ?', user.id);
        break;
      case 'reset': {
        const password = randomPassword();
        db.run('UPDATE users SET pass = ? WHERE id = ?', await hashPassword(password), user.id);
        endSessions();
        return res.send(admin.newPassword(req, user.email, password));
      }
      default: return next();
    }
    res.redirect(303, '/admin/users');
  });

  app.get('/admin/blocks', (req, res) => res.send(admin.blocks(req, db.all('SELECT * FROM blocks ORDER BY created_at DESC'))));
  app.post('/admin/blocks/remove', (req, res) => {
    db.run('DELETE FROM blocks WHERE kind = ? AND value = ?', String(req.body.kind ?? ''), String(req.body.value ?? ''));
    res.redirect(303, '/admin/blocks');
  });

  app.get('/admin/settings', (req, res) => res.send(admin.settings(req, settings.read(), req.query.saved && ['ok', 'Saved. The changes are live on your website.'])));
  app.post('/admin/settings', (req, res) => {
    try {
      settings.save(req.body);
      res.redirect(303, '/admin/settings?saved=1');
    } catch (err) {
      if (!(err instanceof SettingError)) throw err;
      res.status(400).send(admin.settings(req, {
        adsOn: Boolean(req.body.ads_on), adCode: String(req.body.ad_code ?? ''), gtmId: String(req.body.gtm_id ?? ''), googleVerify: String(req.body.google_verify ?? ''),
      }, ['error', err.message]));
    }
  });

  // ---------- Converter and guide pages ----------

  app.get('/:slug', (req, res, next) => (bySlug.has(req.params.slug) ? next() : next('route')), withTags,
    (req, res) => res.send(pages.guide(req, bySlug.get(req.params.slug))));

  // ---------- Fallbacks ----------

  app.use((req, res) => res.status(404).send(pages.message(req, 'Page not found', 'The address may be mistyped, or the page has moved.')));
  app.use((err, req, res, _next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    const text = status === 500 ? 'Something went wrong on our side. Please try again.' : 'That request could not be read.';
    if (req.path.startsWith('/api/')) return res.status(status).json({ error: text });
    res.status(status).send(pages.message(req, 'Something went wrong', text));
  });

  return { app, db };
}

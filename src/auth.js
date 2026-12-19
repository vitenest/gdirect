import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const sha = (value) => createHash('sha256').update(value).digest();
const HOUR = 3_600_000;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}

// Checked when the email is unknown, so a miss takes as long as a wrong password.
const DUMMY = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

export async function checkPassword(password, stored) {
  const [salt, hash] = (stored ?? DUMMY).split(':');
  const actual = await scrypt(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex')) && Boolean(stored);
}

export function createAuth(db, { adminUser, adminPassword }) {
  const adminEnabled = Boolean(adminUser && adminPassword);
  const adminEmail = String(adminUser ?? '').trim().toLowerCase();
  // Changing the admin credentials in the environment signs out old admin sessions.
  const adminTag = createHmac('sha256', db.secret).update(`${adminUser}\0${adminPassword}`).digest('hex');

  const cookies = (req) => Object.fromEntries((req.headers.cookie ?? '').split(';').map((part) => {
    const at = part.indexOf('=');
    return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
  }));
  const options = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });

  function start(req, res, name, hours, userId, tag) {
    const token = randomBytes(32).toString('base64url');
    db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
    db.run('INSERT INTO sessions VALUES (?, ?, ?, ?)', sha(token).toString('hex'), userId, tag, Date.now() + hours * HOUR);
    res.cookie(name, token, { ...options(req), maxAge: hours * HOUR });
  }
  const lookup = (req, name) => {
    const token = cookies(req)[name];
    return token && db.get('SELECT * FROM sessions WHERE token = ? AND expires_at > ?', sha(token).toString('hex'), Date.now());
  };

  return {
    adminEnabled,
    load(req, _res, next) {
      const session = lookup(req, 'gd_user');
      req.user = session?.user_id ? db.get('SELECT * FROM users WHERE id = ? AND blocked = 0', session.user_id) : undefined;
      req.isAdmin = Boolean(adminEnabled && req.user && session.admin_tag === adminTag);
      next();
    },
    startUser(req, res, userId, admin = false) {
      db.run('UPDATE users SET last_login = ? WHERE id = ?', Date.now(), userId);
      start(req, res, 'gd_user', admin ? 12 : 24 * 30, userId, admin ? adminTag : null);
    },
    /** The admin owns links like anyone else, so they get an account row with a password nobody knows. */
    async adminAccount() {
      const find = () => db.get('SELECT id FROM users WHERE email = ?', adminEmail);
      if (!find()) {
        db.run('INSERT OR IGNORE INTO users (email, pass, created_at) VALUES (?, ?, ?)', adminEmail, await hashPassword(randomBytes(32).toString('hex')), Date.now());
      }
      db.run('UPDATE users SET blocked = 0 WHERE email = ?', adminEmail);
      return find().id;
    },
    isAdminEmail: (email) => adminEnabled && email === adminEmail,
    end(req, res) {
      const token = cookies(req).gd_user;
      if (token) db.run('DELETE FROM sessions WHERE token = ?', sha(token).toString('hex'));
      res.clearCookie('gd_user', options(req));
    },
    checkAdmin(user, password) {
      const userOk = timingSafeEqual(sha(String(user ?? '').trim().toLowerCase()), sha(adminEmail));
      const passwordOk = timingSafeEqual(sha(String(password ?? '')), sha(adminPassword ?? ''));
      return adminEnabled && userOk && passwordOk;
    },
  };
}

/** Fixed-window counter in memory. Returns false once the limit is passed. */
export function createLimiter() {
  const hits = new Map();
  return (key, limit, windowMs) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    const entry = hits.get(key);
    if (!entry || entry.until < now) {
      hits.set(key, { n: 1, until: now + windowMs });
      return true;
    }
    entry.n += 1;
    return entry.n <= limit;
  };
}

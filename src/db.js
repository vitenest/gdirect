import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export function openDb(dir) {
  let db;
  try {
    if (dir !== ':memory:') mkdirSync(dir, { recursive: true });
    db = new DatabaseSync(dir === ':memory:' ? dir : join(dir, 'gdirect.db'));
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  } catch (err) {
    throw new Error(`Cannot open the database in "${dir}". Check that the volume exists and is writable.`, { cause: err });
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, pass TEXT NOT NULL,
      blocked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_login INTEGER
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      admin_tag TEXT, expires_at INTEGER NOT NULL
    );
    -- status: active | paused (by owner) | removed (by owner) | disabled (by admin)
    CREATE TABLE IF NOT EXISTS links (
      id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, file_id TEXT NOT NULL,
      resource_key TEXT, file_name TEXT, file_size INTEGER, redirect_url TEXT,
      redirect_delay INTEGER NOT NULL DEFAULT 5, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      creator_ip TEXT, creator_ua TEXT, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS links_user ON links(user_id);
    CREATE INDEX IF NOT EXISTS links_file ON links(file_id);
    -- one row per open; outcome moves from opened to started, or is failed
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, link_id INTEGER NOT NULL REFERENCES links(id) ON DELETE CASCADE,
      at INTEGER NOT NULL, outcome TEXT NOT NULL, reason TEXT, visitor TEXT, device TEXT, referrer TEXT
    );
    CREATE INDEX IF NOT EXISTS events_link ON events(link_id, at);
    CREATE TABLE IF NOT EXISTS blocks (
      kind TEXT NOT NULL, value TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (kind, value)
    );
  `);
  // Databases made before export formats existed.
  if (!db.prepare('PRAGMA table_info(links)').all().some((c) => c.name === 'format')) db.exec('ALTER TABLE links ADD COLUMN format TEXT');
  // plain = 1: the person was given Google's own address, which never passes through us.
  if (!db.prepare('PRAGMA table_info(links)').all().some((c) => c.name === 'plain')) db.exec('ALTER TABLE links ADD COLUMN plain INTEGER NOT NULL DEFAULT 0');
  db.prepare("INSERT OR IGNORE INTO meta VALUES ('secret', ?)").run(randomBytes(32).toString('hex'));

  const statements = new Map();
  const prep = (sql) => {
    if (!statements.has(sql)) statements.set(sql, db.prepare(sql));
    return statements.get(sql);
  };
  return {
    get: (sql, ...args) => prep(sql).get(...args),
    all: (sql, ...args) => prep(sql).all(...args),
    run: (sql, ...args) => prep(sql).run(...args),
    secret: db.prepare("SELECT value FROM meta WHERE key = 'secret'").get().value,
    close: () => db.close(),
  };
}

// No 0/O, 1/l/I: codes get read aloud and retyped.
const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
export function newCode() {
  let code = '';
  while (code.length < 8) {
    for (const byte of randomBytes(16)) {
      if (byte < ALPHABET.length * 4 && code.length < 8) code += ALPHABET[byte % ALPHABET.length];
    }
  }
  return code;
}

const COUNTS = `COUNT(*) AS opened,
  COALESCE(SUM(outcome = 'started'), 0) AS started,
  COALESCE(SUM(outcome = 'failed'), 0) AS failed`;

/** Per-link counts for list queries that alias links as l. */
export const LINK_COUNTS = `
  (SELECT COUNT(*) FROM events e WHERE e.link_id = l.id) AS opened,
  (SELECT COUNT(*) FROM events e WHERE e.link_id = l.id AND outcome = 'started') AS started,
  (SELECT COUNT(*) FROM events e WHERE e.link_id = l.id AND outcome = 'failed') AS failed`;

const DAY = 86_400_000;

const SCOPES = {
  link: 'link_id = ?',
  user: "link_id IN (SELECT id FROM links WHERE user_id = ? AND status != 'removed')",
  site: '? = 0',
};

/** scope: ['link', id], ['user', id] or ['site', 0] */
export function stats(db, [scope, id], days) {
  const where = SCOPES[scope];
  const today = Math.floor(Date.now() / DAY);
  const since = (today - days + 1) * DAY;
  const group = (column) => db.all(
    `SELECT ${column} AS label, COUNT(*) AS n FROM events
     WHERE ${where} AND at >= ? AND ${column} IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 6`, id, since);
  const byDay = new Map(db.all(
    `SELECT at / ${DAY} AS day, ${COUNTS} FROM events WHERE ${where} AND at >= ? GROUP BY 1`, id, since)
    .map((row) => [row.day, row]));
  return {
    days,
    total: db.get(`SELECT ${COUNTS}, COUNT(DISTINCT visitor) AS visitors FROM events WHERE ${where} AND at >= ?`, id, since),
    daily: Array.from({ length: days }, (_, i) => {
      const day = today - days + 1 + i;
      return { opened: 0, started: 0, failed: 0, ...byDay.get(day), date: new Date(day * DAY).toISOString().slice(0, 10) };
    }),
    devices: group('device'),
    referrers: group('referrer'),
    reasons: group('reason'),
  };
}

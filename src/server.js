import { createApp } from './app.js';

const env = process.env;
const trust = env.TRUST_PROXY ?? '1';
const { app, db } = createApp({
  dataDir: env.DATA_DIR || './data',
  baseUrl: env.BASE_URL ? new URL(env.BASE_URL).origin : null,
  adminUser: env.ADMIN_USERNAME,
  adminPassword: env.ADMIN_PASSWORD,
  trustProxy: /^\d+$/.test(trust) ? Number(trust) : trust,
});
if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD) {
  console.warn('Admin panel is off. Set ADMIN_USERNAME and ADMIN_PASSWORD to turn it on.');
}

const port = Number(env.PORT) || 3000;
const server = app.listen(port, (err) => {
  if (err) throw err;
  console.log(`GDirect is running on port ${port}`);
});
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => { db.close(); process.exit(0); });
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}

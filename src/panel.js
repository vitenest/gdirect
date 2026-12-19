// The one panel that clients and the admin share. The admin gets extra menu items.
// Panel pages never load ads or Tag Manager.

import { html, shell, logo, post } from './ui.js';

const icon = (d) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const LINK = 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1';
const ITEMS = {
  links: ['/dashboard', 'My links', LINK],
  account: ['/dashboard/account', 'Account', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4-5 8-5s7 1 8 5'],
};
const ADMIN_ITEMS = {
  all: ['/admin', 'All links', 'M4 20V10m5 10V4m6 16v-8m5 8V7'],
  users: ['/admin/users', 'Clients', 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 19c.5-3 3-4.500 6-4.500s5.500 1.500 6 4.500M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.800c1.700.6 2.700 2 3 4.200'],
  blocks: ['/admin/blocks', 'Blocked', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.700 5.700l12.600 12.600'],
  settings: ['/admin/settings', 'Ads and tags', 'M4 5h16v11H4zM8 20h8M8 9h5M8 12h3'],
};

const menu = (items, current) => Object.entries(items).map(([key, [href, label, d]]) => html`<a href="${href}"${key === current ? html` aria-current="page"` : ''}>${icon(d)}${label}</a>`);

export const panel = (req, { title, current, body }) => shell({
  title: `${title} | GDirect`, noindex: true, cls: 'soft',
  body: html`<div class="panel-layout"><header class="side"><a class="brand" href="/">${logo}<span>GDirect</span></a>
<nav aria-label="Panel">${req.isAdmin && html`<span class="side-label">Admin</span>${menu(ADMIN_ITEMS, current)}<span class="side-label">Your account</span>`}${menu(ITEMS, current)}</nav>
<div class="side-end"><small>${req.user.email}</small>${post('/logout', 'Log out', { cls: 'link' })}</div></header>
<main class="app">${body}</main></div>`,
});

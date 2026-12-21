import { html, out, post, status, analytics, num, date, dateTime, size } from './ui.js';
import { panel } from './panel.js';
import { downloadUrl } from './drive.js';
import { AD_PLACES, SCROLL_GAPS, SCROLL_MAX } from './settings.js';

const FILTERS = { all: 'All', active: 'Active', disabled: 'Disabled', guest: 'Guest', members: 'Logged in', redirect: 'With redirect' };
const name = (l) => l.file_name ?? 'Unnamed file';
const owner = (l) => l.email ?? 'Guest';
const stopped = (l) => (l.file_blocked ? html`<small>File blocked</small>` : l.owner_blocked ? html`<small>Client blocked</small>` : '');
const DELETE = 'Delete this link and its analytics for good? It stops working and the record is gone. Use Disable if you want to keep the record.';

export function links(req, { filter, q, page, pageCount, rows, stats }) {
  const href = (changes) => `/admin?${new URLSearchParams({ filter, q, page: 1, ...changes })}`;
  return panel(req, {
    title: 'All links', current: 'all',
    body: html`<h1>All links</h1>${analytics(stats, '/admin', 'Whole website')}
<div class="bar filters" id="links"><nav class="seg" aria-label="Filter">${Object.entries(FILTERS).map(([key, label]) => html`<a href="${href({ filter: key })}#links"${key === filter ? html` aria-current="true"` : ''}>${label}</a>`)}</nav>
<form class="search" action="/admin#links"><input type="hidden" name="filter" value="${filter}"><input type="search" name="q" value="${q}" placeholder="File, link, email or IP" aria-label="Search links"><button class="btn outline">Search</button></form></div>
${rows.length ? html`<div class="scroll"><table class="links"><thead><tr><th>File</th><th>Made by</th><th>Status</th><th class="n">Opened</th><th class="n">Started</th><th class="n">Failed</th><th>Created</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
${rows.map((l) => html`<tr><td><a class="name" href="/admin/links/${l.id}">${name(l)}</a><small>${l.plain ? html`/d/${l.code} <span class="tag-google" title="They were also given Google’s own long address. Disabling this link cannot stop that one.">+ Google link</span>` : html`/d/${l.code}`}${l.file_size && html`, ${size(l.file_size)}`}${l.redirect_url && html`, then ${new URL(l.redirect_url).host}`}</small></td>
<td>${owner(l)}<small>${l.creator_ip}</small></td><td>${status(l.status)}${stopped(l)}</td>
<td class="n">${num(l.opened)}</td><td class="n">${num(l.started)}</td><td class="n">${num(l.failed)}</td><td class="nowrap">${date(l.created_at)}</td>
<td><div class="actions">${l.status === 'disabled' ? post(`/admin/links/${l.id}/enable`, 'Enable') : post(`/admin/links/${l.id}/disable`, 'Disable')}${post(`/admin/links/${l.id}/delete`, 'Delete', { cls: 'btn danger', confirm: DELETE })}</div></td></tr>`)}
</tbody></table></div>` : html`<p class="empty panel">${q || filter !== 'all' ? 'No links match this search.' : 'No links have been made yet.'}</p>`}
${pageCount > 1 && html`<nav class="pager" aria-label="Pages">${page > 1 && html`<a class="btn outline" href="${href({ page: page - 1 })}#links">Previous</a>`}<span>Page ${page} of ${pageCount}</span>${page < pageCount && html`<a class="btn outline" href="${href({ page: page + 1 })}#links">Next</a>`}</nav>`}`,
  });
}

export const link = (req, l, stats, url, note) => panel(req, {
  title: name(l), current: 'all',
  body: html`<p><a href="/admin">← All links</a></p>
<div class="bar"><h1 class="filename">${name(l)}</h1><div>${status(l.status)}${stopped(l)}</div></div>
${note && html`<p class="${note[0]}" role="status">${note[1]}</p>`}
<dl class="facts panel">
<div><dt>Link</dt><dd>${l.plain ? html`${out(url, url)}<br>${out(downloadUrl(l), 'and Google’s own long link')}<small class="muted block">They chose no redirect and no tracking, so they also got Google’s long link. Disabling stops the short link, but not the long one. Block the file so nobody can convert it again, and report it to Google if it breaks the rules.</small>` : out(url, url)}</dd></div>
<div><dt>File on Google Drive</dt><dd>${l.kind === 'file' ? out(`https://drive.google.com/file/d/${l.file_id}/view${l.resource_key ? `?resourcekey=${l.resource_key}` : ''}`, l.file_id) : out(downloadUrl(l), l.file_id)}${l.file_size && html` (${size(l.file_size)})`}</dd></div>
<div><dt>Redirect</dt><dd>${l.redirect_url ? html`${l.redirect_url} after ${l.redirect_delay} seconds` : 'None'}</dd></div>
<div><dt>Made by</dt><dd>${owner(l)}, ${dateTime(l.created_at)}</dd></div>
<div><dt>IP address</dt><dd>${l.creator_ip || 'Unknown'}${l.ip_blocked && html` (blocked)`}</dd></div>
<div><dt>Browser</dt><dd>${l.creator_ua || 'Unknown'}</dd></div></dl>
<div class="actions">
${l.status === 'disabled' ? post(`/admin/links/${l.id}/enable`, 'Enable link') : post(`/admin/links/${l.id}/disable`, 'Disable link')}
${!l.file_blocked && post(`/admin/links/${l.id}/block-file`, 'Block this file', { confirm: 'Block this file? Every link to it stops working and no one can make a new one.' })}
${l.creator_ip && !l.ip_blocked && post(`/admin/links/${l.id}/block-ip`, 'Block this IP', { confirm: 'Block this IP address? Its guest links are disabled and it cannot make new links or accounts.' })}
${post(`/admin/links/${l.id}/delete`, 'Delete link', { cls: 'btn danger', confirm: DELETE })}</div>
<section class="panel"><h2>Give this link to a client</h2><p class="muted">The client sees its analytics in their own panel and can edit it.</p>
<form method="post" action="/admin/links/${l.id}/give" class="inline"><div class="grow"><label for="email">Client’s email</label><input id="email" name="email" type="email" required></div><button class="btn outline">Give link</button></form></section>
${analytics(stats, `/admin/links/${l.id}`)}`,
});

export const users = (req, q, rows, note) => panel(req, {
  title: 'Clients', current: 'users',
  body: html`<div class="bar"><h1>Clients</h1>
<form class="search" action="/admin/users"><input type="search" name="q" value="${q}" placeholder="Email" aria-label="Search clients"><button class="btn outline">Search</button></form></div>
<section class="panel"><h2>Add a client</h2><p class="muted">They log in on the same page as you and see only their own links and analytics.</p>
${note && html`<p class="${note[0]}" role="status">${note[1]}</p>`}
<form method="post" action="/admin/users" class="inline"><div class="grow"><label for="email">Client’s email</label><input id="email" name="email" type="email" required></div><button class="btn primary">Add client</button></form></section>
${rows.length ? html`<div class="scroll"><table class="links"><thead><tr><th>Email</th><th>Status</th><th class="n">Links</th><th>Joined</th><th>Last login</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
${rows.map((u) => html`<tr><td><a class="name" href="/admin?${new URLSearchParams({ q: u.email })}#links">${u.email}</a></td>
<td><span class="status ${u.blocked ? 'bad' : 'ok'}">${u.blocked ? 'Blocked' : 'Active'}</span></td><td class="n">${num(u.links)}</td><td class="nowrap">${date(u.created_at)}</td><td class="nowrap">${date(u.last_login)}</td>
<td><div class="actions">${u.blocked ? post(`/admin/users/${u.id}/unblock`, 'Unblock') : post(`/admin/users/${u.id}/block`, 'Block', { confirm: `Block ${u.email}? They are logged out and all their links stop working.` })}
${post(`/admin/users/${u.id}/reset`, 'Reset password', { confirm: `Reset the password for ${u.email}? Their current password stops working.` })}
${post(`/admin/users/${u.id}/delete`, 'Delete', { cls: 'btn danger', confirm: `Delete ${u.email} for good? Their links are disabled but stay in your records.` })}</div></td></tr>`)}
</tbody></table></div>` : html`<p class="empty panel">${q ? 'No clients match this search.' : 'No clients yet. Add one above, or wait for people to sign up.'}</p>`}`,
});

export const newPassword = (req, email, password, added) => panel(req, {
  title: 'Password', current: 'users',
  body: html`<h1>${added ? 'Client added' : 'Password reset'}</h1>
<p>Send this password to <b>${email}</b>. It is shown only once. They can change it under Account.</p>
<div class="row share"><input id="pw" type="text" readonly value="${password}" aria-label="New password"><button type="button" class="btn primary" data-copy="#pw">Copy password</button></div>
<p><a href="/admin/users">← Clients</a></p>`,
});

export const blocks = (req, rows) => panel(req, {
  title: 'Blocked', current: 'blocks',
  body: html`<h1>Blocked files and IP addresses</h1>
<p class="muted">Block a file or an IP address from the page of any link. Blocked clients are listed under Clients.</p>
${rows.length ? html`<div class="scroll"><table class="links"><thead><tr><th>Type</th><th>Value</th><th>Blocked on</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
${rows.map((b) => html`<tr><td>${b.kind === 'ip' ? 'IP address' : 'File'}</td><td><a class="name" href="/admin?${new URLSearchParams({ q: b.value })}#links">${b.value}</a></td><td class="nowrap">${dateTime(b.created_at)}</td>
<td><div class="actions">${post('/admin/blocks/remove', 'Unblock', { fields: { kind: b.kind, value: b.value } })}</div></td></tr>`)}
</tbody></table></div>` : html`<p class="empty panel">Nothing is blocked.</p>`}`,
});

export const settings = (req, s, note) => panel(req, {
  title: 'Ads and tags', current: 'settings',
  body: html`<h1>Ads and tags</h1>${note && html`<p class="${note[0]}" role="status">${note[1]}</p>`}
<form method="post" action="/admin/settings" class="settings">
<section class="panel"><h2>ViteNest ads</h2><p class="muted">Paste the line from your ViteNest ad manager. It is added to the home, guide and download pages, and the ads you set in ViteNest appear there.</p>
<label class="check"><input type="checkbox" name="ads_on" value="1"${s.adsOn ? html` checked` : ''}><span>Show ads on the website</span></label>
<div><label for="ad_code">Ad code</label><textarea id="ad_code" name="ad_code" rows="3" spellcheck="false">${s.adCode}</textarea></div></section>
<section class="panel"><h2>More ads while scrolling</h2><p class="muted">On long pages, such as the home page and the guides, a new ad place is added between paragraphs and sections just before people scroll to it. Fill it in ViteNest with the keys <code>scroll</code> for computers and <code>scroll-mobile</code> for phones and tablets. Every copy shows an ad from that place.</p>
<label class="check"><input type="checkbox" name="scroll_ads" value="1"${s.scrollAds ? html` checked` : ''}><span>Add ads while people scroll</span></label>
<div class="pair"><div><label for="scroll_gap">Space between ads</label><select id="scroll_gap" name="scroll_gap">${SCROLL_GAPS.map((g) => html`<option value="${g}"${g === s.scrollGap ? html` selected` : ''}>At least ${g} screen${g === '1' ? '' : 's'}</option>`)}</select></div>
<div><label for="scroll_max">Most extra ads on one page</label><select id="scroll_max" name="scroll_max">${SCROLL_MAX.map((m) => html`<option value="${m}"${m === s.scrollMax ? html` selected` : ''}>${m}</option>`)}</select></div></div>
<p class="muted">Too many ads push people away and can break ad network rules: Google AdSense wants more content than ads on every page. One and a half screens apart is a safe start.</p></section>
<section class="panel"><h2>Google Tag Manager</h2><p class="muted">Leave it empty to turn Tag Manager off.</p>
<div class="short"><label for="gtm_id">Container ID</label><input id="gtm_id" name="gtm_id" type="text" value="${s.gtmId}" placeholder="GTM-ABC1234" spellcheck="false"></div></section>
<section class="panel"><h2>Google Search Console</h2><p class="muted">Choose the “HTML tag” method in Search Console and paste the tag here to prove the site is yours.</p>
<div class="short"><label for="google_verify">Verification tag</label><input id="google_verify" name="google_verify" type="text" value="${s.googleVerify}" spellcheck="false"></div></section>
<button class="btn primary">Save</button></form>
<section class="panel"><h2>Ad places on this website</h2>
<p class="muted">ViteNest finds its standard places (top, sidebar, in text, after content, footer) by itself. For the places below, press “Add your own place” in ViteNest and use the key. Visitors never see a place without an ad.</p>
<p><a class="btn outline" href="/?places=1" target="_blank">See the places on the home page</a></p><p class="muted">Only you see the outlines. Add <code>?places=1</code> to the address of a guide or download page to see them there.</p>
<p class="muted">Each place has a key for computers and a key for phones and tablets, so you can give them different ads and sizes. Visitors only get the one that fits their screen.</p>
<div class="scroll"><table><thead><tr><th>Where it shows</th><th>Computer key</th><th>Size</th><th>Phone and tablet key</th><th>Size</th></tr></thead><tbody>
${AD_PLACES.map(([key, where, pc, mobile]) => html`<tr><td>${where}</td><td><code>${key}</code></td><td>${pc}</td><td>${mobile ? html`<code>${key}-mobile</code>` : html`<span class="muted">Computers only</span>`}</td><td>${mobile ?? ""}</td></tr>`)}
</tbody></table></div>
<p class="muted">For an ad fixed to the bottom of the screen, add a sticky bottom place in ViteNest. Ads and Tag Manager never load on the login page or in this panel, so outside scripts cannot see passwords.</p></section>`,
});

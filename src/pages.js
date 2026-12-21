import { html, shell, logo, out, post, status, analytics, num, date, size, ad, CONTACT, toolsLink, toolsBand, tile } from './ui.js';
import { homeBody, faqList } from './home.js';
import { panel } from './panel.js';
import { FORMATS } from './drive.js';
import { GUIDES } from './guides.js';
import { homeSchema, guideSchema, listSchema } from './seo.js';

export { size };

const home_ = (req) => (req.isAdmin ? '/admin' : '/dashboard');
const menuLinks = html`<a href="/#how">How it works</a><a href="/#analytics">Analytics</a><a href="/guides">Converters and guides</a><a href="/#questions">Questions</a>${toolsLink('More tools')}`;
const avatar = (req) => html`<span class="avatar" aria-hidden="true">${req.user.email.slice(0, 1).toUpperCase()}</span>`;
const userLinks = (req) => html`${req.isAdmin ? html`<a href="/admin">Admin panel</a>` : ''}<a href="/dashboard">My links and analytics</a><a href="/dashboard/account">Account settings</a>${post('/logout', 'Log out', { cls: 'link out' })}`;
const header = (req) => html`<header class="top"><div class="wrap">
<a class="brand" href="/">${logo}<span>GDirect</span></a>
<nav class="sections" aria-label="Sections">${menuLinks}</nav>
<nav class="account" aria-label="Account">${req.user
    ? html`<details class="profile"><summary aria-label="Your account">${avatar(req)}</summary><div class="profile-panel"><p class="who">${avatar(req)}<span><b>Signed in</b><small>${req.user.email}</small></span></p>${userLinks(req)}</div></details>`
    : html`<a href="/login">Log in</a><a class="btn primary" href="/signup">Sign up</a>`}</nav>
<details class="menu"><summary aria-label="Open menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-open" d="M4 7h16M4 12h16M4 17h16"/><path class="i-close" d="M6 6l12 12M18 6 6 18"/></svg></summary>
<div class="menu-panel"><nav aria-label="Menu">${menuLinks}</nav>
<div class="menu-account${req.user ? ' signed-in' : ''}">${req.user
    ? html`<p class="who">${avatar(req)}<span><b>Signed in</b><small>${req.user.email}</small></span></p>${userLinks(req)}`
    : html`<a class="btn outline" href="/login">Log in</a><a class="btn primary" href="/signup">Sign up free</a>`}</div></div></details>
</div></header>`;

const guideLinks = (group) => GUIDES.filter((g) => g.group === group).map((g) => html`<a href="/${g.slug}">${g.name}</a>`);
const footer = html`<footer class="foot"><div class="wrap">
<div class="foot-main">
<div><a class="brand" href="/">${logo}<span>GDirect</span></a>
<p class="foot-about">Free Google Drive direct download link generator. Turn any shared Drive file into a link that starts the download straight away, with no preview page. No login required.</p></div>
<nav aria-label="Converters"><h2>Converters</h2>${guideLinks('convert')}</nav>
<nav aria-label="Guides"><h2>Guides</h2>${guideLinks('guide')}<a href="/guides">All pages</a></nav>
<nav aria-label="Company"><h2>GDirect</h2><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/disclaimer">Disclaimer</a>${out(CONTACT, 'Contact us')}</nav>
<div class="foot-tools"><h2>ViteNest</h2><p>GDirect is part of the ViteNest ecosystem.</p>${toolsLink('Explore more tools', 'btn outline-dark')}</div>
</div>
<p class="independent"><strong>GDirect is not a Google product.</strong> We are a separate, independent company. We are not affiliated with, endorsed by, linked to or representing Google in any way. Google Drive is a trademark of Google LLC.</p>
<div class="foot-bottom"><p>© ${new Date().getFullYear()} GDirect. All rights reserved.</p><p>A product of ${out('https://vitenest.com', 'ViteNest')}<span aria-hidden="true"> · </span>Developed by ${out('https://viterank.com', 'ViteRank')}</p></div>
</div></footer>`;

// req.tags and req.base are set by the app. Tags are only there on pages that may load ads.
const page = (req, options) => shell({
  ...options, tags: req.tags, canonical: options.noindex ? undefined : req.base + (req.path === '/' ? '/' : req.path.replace(/\/$/, '')),
  body: html`${header(req)}<main>${options.body}</main>${footer}${req.tags?.adsOn && req.tags.scrollAds && options.body?.toString().includes('class="ad') ? html`<template id="scroll-ads" data-gap="${req.tags.scrollGap}" data-max="${req.tags.scrollMax}"></template>` : ''}`,
});

const delays = (selected = 5) => [...new Set([3, 5, 10, 20, 30, 60, selected])].sort((a, b) => a - b)
  .map((s) => html`<option value="${s}"${s === selected ? html` selected` : ''}>${s} seconds</option>`);

const formatOptions = html`${Object.entries(FORMATS).map(([kind, formats]) => Object.entries(formats).map(([value, label]) => html`<option value="${value}" data-kind="${kind}">${label}</option>`))}`;
export const BULK_MAX = 20;
const toolForm = (redirect = false, bulk = false, user = false) => html`<form class="tool" id="generator" data-mode="${bulk ? 'bulk' : 'one'}" data-user="${user ? '1' : '0'}" toolname="convert_google_drive_link" tooldescription="Convert a Google Drive, Docs, Sheets or Slides share link into a direct download link. The file must be shared as Anyone with the link." novalidate>
<div class="stripe" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
<div class="modes" role="group" aria-label="How many links"><button type="button" data-mode="one" aria-pressed="${bulk ? 'false' : 'true'}">One link</button><button type="button" data-mode="bulk" aria-pressed="${bulk ? 'true' : 'false'}">Bulk links</button></div>
<div class="one-only"><label for="url">Google Drive share link</label>
<div class="row"><div class="field"><input id="url" name="url" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Paste your link here" required>
<button type="button" class="field-btn" id="paste" hidden>Paste</button><button type="button" class="field-btn clear" id="clear" aria-label="Clear the link" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>
<button class="btn primary">Convert link</button></div></div>
<div class="bulk-only"><label for="urls">Google Drive share links, one per line (up to ${BULK_MAX})</label>
<textarea id="urls" name="urls" rows="5" spellcheck="false" autocomplete="off" placeholder="https://drive.google.com/file/d/…\nhttps://drive.google.com/file/d/…"></textarea>
<div class="bulk-bar"><span id="bulk-count" aria-live="polite">No links yet</span><button class="btn primary" id="bulk-go">Convert all</button></div></div>
<div class="redirect-fields" id="format-field" hidden><div><label for="format">Download as</label><select id="format" name="format">${formatOptions}</select></div></div>
<label class="check"><input type="checkbox" id="use-redirect"${redirect ? html` checked` : ''}><span>Send people to a page after the download starts</span></label>
<div class="redirect-fields" id="redirect-fields" hidden>
<div><label for="redirect_url">Page to open</label><input id="redirect_url" name="redirect_url" type="text" inputmode="url" autocomplete="off" placeholder="https://example.com/thanks"></div>
<div><label for="redirect_delay">Open it after</label><select id="redirect_delay" name="redirect_delay">${delays()}</select></div>
</div>
<label class="check"><input type="checkbox" id="track"${user ? html` checked` : ''}><span>Track opens and downloads <small class="tag">${user ? 'Saved to your dashboard' : 'Login needed'}</small></span></label>
<p class="track-note" id="track-note" hidden>You need to be logged in to track links, so your links and their numbers stay private to you. <a href="/login">Log in</a> or <a href="/signup">sign up</a>. Converting links works without logging in.</p>
<p class="error" id="error" role="alert" hidden></p>
<div class="result-wrap" id="result" hidden>${ad('result-gap-1')}${ad('result-gap-2')}${ad('result-gap-3')}${ad('result-top')}<div class="result" aria-live="polite">
<p class="file"><b id="r-name"></b> <span id="r-size"></span></p>
<p class="link-label" id="r-short-label" hidden>Short link</p>
<div class="row"><input id="r-url" type="text" readonly aria-label="Your short direct link"><button type="button" class="btn primary" data-copy="#r-url">Copy link</button></div>
<div id="r-long-box" hidden><p class="link-label">Long Google Drive link</p>
<div class="row"><input id="r-long" type="text" readonly aria-label="Your long Google Drive download link"><button type="button" class="btn outline" data-copy="#r-long">Copy long link</button></div></div><p class="warning" id="r-warning" hidden></p><p id="r-manage" hidden><a href="/dashboard">See its opens and downloads</a></p>
<button type="button" class="again" data-again>Convert another link</button>
</div>${ad('result-bottom')}</div>
<div class="result-wrap" id="bulk-result" hidden>${ad('bulk-gap-1')}${ad('bulk-gap-2')}${ad('bulk-gap-3')}${ad('bulk-top')}<div class="result bulk" aria-live="polite">
<div class="bar"><p class="file"><b id="b-summary"></b></p><div class="b-copies"><button type="button" class="btn primary" id="b-copy" disabled>Copy all short links</button><button type="button" class="btn outline" id="b-copy-long" hidden>Copy all long links</button></div></div>
<ol class="bulk-list" id="b-list"></ol>
<button type="button" class="again" data-again>Convert more links</button>
</div>${ad('bulk-bottom')}</div></form>`;
const generator = (req) => toolForm(false, false, Boolean(req.user));

const policyNote = html`<p class="fine">Pirated content is not allowed. We record every link and remove the ones that break our <a href="/terms">terms</a>.</p>`;

export const home = (req) => page(req, {
  title: 'Google Drive Direct Download Link Generator | GDirect',
  description: 'Convert a Google Drive share link into a direct download link that skips the preview and virus scan page. Free, no login required. Add a redirect or analytics.',
  cls: 'home', schema: homeSchema(req.base), body: homeBody(req, generator(req), policyNote),
});

// ---------- Converters and guides ----------

const block = (b) => {
  if (typeof b === 'string') return html`<p>${b}</p>`;
  return b.h ? html`<h2>${b.h}</h2>` : html`<pre><code>${b.code}</code></pre>`;
};
const cards = (guides) => html`<ul class="cards">${guides.map((g) => html`<li><a href="/${g.slug}"><h3>${g.name}</h3><p>${g.lead}</p></a></li>`)}</ul>`;

export const guide = (req, g) => {
  const same = GUIDES.filter((x) => x !== g && x.group === g.group);
  return page(req, {
    title: g.title, description: g.description, schema: guideSchema(req.base, g),
    body: html`${ad('top-banner', 'wrap')}<div class="converter"><div class="converter-grid">${ad('tool-left', 'rail')}<div class="converter-main">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">GDirect</a><span>/</span><a href="/guides">Converters and guides</a></nav>
<h1>${g.h1}</h1><p class="lead">${g.lead}</p>${toolForm(g.redirect, g.bulk, Boolean(req.user))}
<p class="nologin"><span><strong>No login required.</strong> Analytics needs a free account.</span></p>${policyNote}</div>${ad('tool-right', 'rail')}</div></div>
${ad('below-tool', 'wrap')}
<div class="wrap reading"><article><h2>How to do it</h2><ol class="how">${g.steps.map((s) => html`<li>${s}</li>`)}</ol>${ad('article-middle')}
${g.body.map(block)}</article>
<aside aria-label="More pages"><h2>${g.group === 'convert' ? 'Other converters' : 'Other guides'}</h2><nav>${same.map((x) => html`<a href="/${x.slug}">${x.name}</a>`)}</nav>${ad('article-side')}</aside></div>
${ad('article-end', 'wrap')}
<section class="wrap block faq"><h2>Questions</h2>${faqList(g.faqs)}</section>
<section class="wrap block"><h2 class="more">${g.group === 'convert' ? 'Helpful guides' : 'Converters'}</h2>${cards(GUIDES.filter((x) => x.group !== g.group).slice(0, 6))}</section>${ad('page-end', 'wrap')}${toolsBand}`,
  });
};

export const guideIndex = (req) => page(req, {
  title: 'Google Drive Link Converters and Guides | GDirect',
  description: 'Converters for Google Drive videos, PDFs, Docs, Sheets and Slides, and guides for the virus scan notice, download quota and direct link format.',
  schema: listSchema(req.base),
  body: html`${ad('top-banner', 'wrap')}<section class="wrap guide-index"><h1>Converters and guides</h1><p class="lead">Pick the kind of file you want to share, or read how Google Drive downloads work.</p>
<h2>Converters</h2>${cards(GUIDES.filter((g) => g.group === 'convert'))}${ad('below-tool')}
<h2>Guides</h2>${cards(GUIDES.filter((g) => g.group === 'guide'))}</section>${ad('page-end', 'wrap')}${toolsBand}`,
});

// ---------- Download pages ----------

const notice = (req, title, text, { extra = '', before = '', after = '', ...options } = {}) => page(req, {
  title: `${title} | GDirect`, noindex: true, cls: 'soft', ...options,
  body: html`${before}<section class="wrap notice"><div><h1>${title}</h1><p class="lead">${text}</p>${extra}</div></section>${after}`,
});
export const message = (req, title, text) => notice(req, title, text, { extra: html`<a class="btn primary" href="/">Go to the home page</a>` });

export const goneLink = (req, why) => {
  const [title, text] = {
    missing: ['This link does not exist', 'Check that you copied all of it, or ask the person who sent it for a new one.'],
    blocked: ['This link was removed', 'It was disabled for breaking our policy. If you think this is a mistake, contact us.'],
    paused: ['This link is paused', 'The person who made it has paused downloads for now.'],
    removed: ['This link was deleted', 'The person who made it has deleted it. Ask them for a new one.'],
  }[why];
  return notice(req, title, text, { extra: out(CONTACT, 'Contact us', 'btn outline') });
};

export const failedDownload = (req, why) => {
  const [title, text] = {
    private: ['This file is private', 'The owner has not shared it with everyone. Ask them to set it to “Anyone with the link” in Google Drive.'],
    not_found: ['This file is no longer there', 'It was deleted or moved in Google Drive. Ask the person who sent the link for a new one.'],
    quota: ['This file is over its download limit', 'Google has paused downloads because too many people fetched it recently. Try again later, usually within 24 hours.'],
  }[why];
  return notice(req, title, text, { extra: html`<a class="btn primary" href="/d/${req.params.code}">Try again</a>` });
};

const fileTitle = (link) => link.file_name ?? 'Google Drive file';

export const linkPreview = (_req, link) => shell({
  title: fileTitle(link), description: `Download${link.file_size ? ` (${size(link.file_size)})` : ''} with GDirect`, noindex: true,
  body: html`<p>${fileTitle(link)}</p>`,
});

export const startDownload = (req, link, event) => {
  const href = `/d/${link.code}/file?e=${event}`;
  return notice(req, 'Your download is starting', html`<b>${fileTitle(link)}</b>${link.file_size ? html` <span class="muted">${size(link.file_size)}</span>` : ''}`, {
    before: html`${ad('download-left', 'rail rail-left')}${ad('download-right', 'rail rail-right')}${ad('download-top', 'wrap')}`, after: ad('download-bottom', 'wrap'),
    head: html`<noscript><meta http-equiv="refresh" content="0;url=${href}"></noscript>`,
    extra: html`<div id="start" data-file="${href}" data-next="${link.redirect_url}" data-delay="${link.redirect_delay}">
<p>Next you will go to <b>${new URL(link.redirect_url).host}</b><span id="count"></span>. Your download will keep going.</p>
<div class="actions"><a class="btn primary" href="${link.redirect_url}" rel="noopener nofollow">Continue now</a><a class="btn outline" href="${href}">Download again</a></div>
<p class="fine">That page is run by someone else, not by GDirect. ${out(CONTACT, 'Report this link')}</p></div>`,
  });
};

// ---------- Accounts ----------

export const account = (req, mode, { error, email } = {}) => {
  const signup = mode === 'signup';
  return page(req, {
    title: `${signup ? 'Sign up' : 'Log in'} | GDirect`, cls: 'soft',
    body: html`<section class="wrap narrow"><div class="card"><h1>${signup ? 'Create your account' : 'Log in'}</h1>
<p>You only need an account for analytics and editing links. <a href="/">Make a link without one</a>.</p>
<form method="post" action="/${mode}" class="stack">
${error && html`<p class="error" role="alert">${error}</p>`}
<div><label for="email">${signup ? 'Email' : 'Email or username'}</label><input id="email" name="email" type="${signup ? 'email' : 'text'}" autocomplete="${signup ? 'email' : 'username'}" autocapitalize="none" value="${email}" required></div>
<div><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}"${signup ? html` minlength="8"` : ''} required>
${signup && html`<small>At least 8 characters.</small>`}</div>
<button class="btn primary">${signup ? 'Create account' : 'Log in'}</button>
${signup && html`<p class="fine">By signing up you accept our <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>`}
</form>
<p>${signup ? html`Already have an account? <a href="/login">Log in</a>` : html`New here? <a href="/signup">Create an account</a>. Forgot your password? ${out(CONTACT, 'Contact us')}.`}</p></div></section>`,
  });
};

const DONE = {
  password: ['ok', 'Password changed.'], email: ['ok', 'Email changed. Use it the next time you log in.'],
  taken: ['error', 'That email already has an account.'], bad: ['error', 'Enter a valid email address.'], wrong: ['error', 'Your current password was not right.'],
  short: ['error', 'Use a new password of at least 8 characters.'], slow: ['error', 'Too many attempts. Please wait 15 minutes.'],
};

export const dashboard = (req, links, stats) => panel(req, {
  title: 'My links', current: 'links',
  body: html`<h1>My links</h1>
<div class="tiles">${tile('Links made', links.length)}${tile('Opened, last 30 days', stats.total.opened)}${tile('Downloads started', stats.total.started, 'blue')}${tile('Failed', stats.total.failed, 'red')}</div>
<section class="panel convert-here"><h2>Convert a link</h2>${generator(req)}</section>
${links.length ? html`<h2 class="list-title">Your links <small>Open one for its chart, devices and sources</small></h2><div class="scroll"><table class="links"><thead><tr><th>File</th><th>Status</th><th class="n">Opened</th><th class="n">Started</th><th class="n">Failed</th><th>Created</th></tr></thead><tbody>
${links.map((l) => html`<tr><td><a class="name" href="/dashboard/${l.code}">${fileTitle(l)}</a><small>/d/${l.code}${l.redirect_url && html`, then ${new URL(l.redirect_url).host}`}</small></td>
<td>${status(l.status)}</td><td class="n">${num(l.opened)}</td><td class="n">${num(l.started)}</td><td class="n">${num(l.failed)}</td><td class="nowrap">${date(l.created_at)}</td></tr>`)}
</tbody></table></div>` : html`<p class="empty panel">No links yet. Paste a Google Drive link above, and its opens and downloads will show up here.</p>`}`,
});

export const profile = (req, done) => {
  const note = Object.hasOwn(DONE, String(done)) && DONE[done];
  return panel(req, {
    title: 'Account', current: 'account',
    body: html`<h1>Account</h1>${note && html`<p class="${note[0]} banner" role="status">${note[1]}</p>`}<section class="panel"><h2>${req.user.email}</h2>
${req.isAdmin ? html`<p class="muted">You are the admin. Your username and password are set in the container’s environment (<code>ADMIN_USERNAME</code> and <code>ADMIN_PASSWORD</code>).</p>` : html`<p class="muted">Your email is also your username for logging in.</p>
<form method="post" action="/dashboard/email" class="inline"><h3>Change email</h3>
<div><label for="email">New email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
<div><label for="email-pass">Current password</label><input id="email-pass" name="current" type="password" autocomplete="current-password" required></div>
<button class="btn outline">Change email</button></form>
<form method="post" action="/dashboard/password" class="inline"><h3>Change password</h3>
<div><label for="current">Current password</label><input id="current" name="current" type="password" autocomplete="current-password" required></div>
<div><label for="next">New password</label><input id="next" name="next" type="password" autocomplete="new-password" minlength="8" required></div>
<button class="btn outline">Change password</button></form>`}</section>`,
  });
};

export const linkDetail = (req, link, stats, { url, saved, error }) => panel(req, {
  title: fileTitle(link), current: 'links',
  body: html`<p><a href="/dashboard">← My links</a></p>
<div class="bar"><h1 class="filename">${fileTitle(link)}</h1>${status(link.status)}</div>
${link.status === 'disabled' && html`<p class="error">We disabled this link for breaking our policy. ${out(CONTACT, 'Contact us')} if you think this is a mistake.</p>`}
<div class="row share"><input id="share" type="text" readonly value="${url}" aria-label="Direct link"><button type="button" class="btn primary" data-copy="#share">Copy link</button></div>
${analytics(stats, `/dashboard/${link.code}`)}
<section class="panel" id="redirect"><h2>Redirect</h2><p class="muted">Leave the page empty to download without a redirect.</p>
${saved && html`<p class="ok" role="status">Redirect saved.</p>`}${error && html`<p class="error" role="alert">${error}</p>`}
<form method="post" action="/dashboard/${link.code}" class="inline">
<div class="grow"><label for="redirect_url">Page to open</label><input id="redirect_url" name="redirect_url" type="text" inputmode="url" value="${link.redirect_url}" placeholder="https://example.com/thanks"></div>
<div><label for="redirect_delay">Open it after</label><select id="redirect_delay" name="redirect_delay">${delays(link.redirect_delay)}</select></div>
<button class="btn outline">Save redirect</button></form></section>
<div class="actions">
${link.status === 'active' && post(`/dashboard/${link.code}/pause`, 'Pause link')}
${link.status === 'paused' && post(`/dashboard/${link.code}/resume`, 'Resume link')}
${link.status !== 'disabled' && post(`/dashboard/${link.code}/delete`, 'Delete link', { cls: 'btn danger', confirm: 'Delete this link? It stops working for everyone and you cannot get it back.' })}
</div>`,
});

// ---------- Policies ----------

const LEGAL_DESCRIPTIONS = {
  'Terms of use': 'The rules for using GDirect, the free Google Drive direct download link generator: what you may share, how links are removed and what we cannot promise.',
  'Privacy policy': 'What GDirect records when you convert a Google Drive link or open a download link, how long we keep it, and how analytics work without storing visitor IP addresses.',
  Disclaimer: 'GDirect is an independent tool, not a Google product. Files stay on Google Drive, are not scanned by us, and Google sets the size and download limits.',
};
const legal = (req, title, body) => page(req, {
  title: `${title} | GDirect`, description: LEGAL_DESCRIPTIONS[title],
  body: html`<article class="wrap legal"><h1>${title}</h1><p class="muted">Last updated 19 December 2026</p>${body}</article>`,
});

export const terms = (req) => legal(req, 'Terms of use', html`
<p>GDirect is a product of ViteNest. By creating or opening a GDirect link you accept these terms.</p>
<h2>What you may not share</h2>
<p><strong>Do not use GDirect for pirated content.</strong> If you do, your links will be removed and you will be blocked. You also may not use it for:</p>
<ul><li>films, shows, music, games, software, books or courses you have no right to share</li><li>malware, phishing pages or anything meant to deceive people</li><li>private information about other people without their permission</li><li>anything illegal where you live or where your visitors live</li></ul>
<h2>We keep a record and can remove any link</h2>
<p>We record every link made here, including links made without an account. We can disable or delete any GDirect link, block a file so it cannot be converted again, and block an account or a guest, at any time and without notice. A removed GDirect link stops working for everyone.</p>
<p>When you choose no redirect and no tracking, you also get Google’s own long download address next to your GDirect link. We cannot switch that address off, so we block the file from being converted again and may report it to Google.</p>
<h2>Redirects</h2>
<p>A redirect must lead to a page that is safe and is what your visitor would expect. We remove links that redirect to scams or malware.</p>
<h2>Files stay on Google Drive</h2>
<p>We do not host, copy or store files. Downloads come directly from Google Drive, so Google’s own terms and download limits also apply to them.</p>
<h2>No guarantee</h2>
<p>The service is free and provided as it is. Links can stop working if Google changes how Drive works, if a file is deleted or made private, or if Google limits its downloads.</p>
<h2>Report a link</h2>
<p>If a link shares your work without permission or breaks these terms, send us the link through our ${out(CONTACT, 'contact page')}.</p>`);

export const privacy = (req) => legal(req, 'Privacy policy', html`
<p>This is what GDirect records and why. We do not sell this information.</p>
<h2>When you create a link</h2>
<p>We save the Google Drive file address, the file’s name and size, your redirect address, the time, your IP address and your browser type. This applies with and without an account. We use it to run the link and to act on abuse.</p>
<h2>When someone opens a link</h2>
<p>We save the time, whether the download started or failed, the type of device, and the website they came from. We do not save the visitor’s IP address. We store a scrambled code made from it that changes every day, so we can count visitors without identifying them. The person who made the link sees totals only.</p>
<h2>When you make an account</h2>
<p>We save your email address and a scrambled version of your password that we cannot read.</p>
<h2>Cookies and browser storage</h2>
<p>We set one cookie to keep you logged in. The list of links made on your device is kept in your own browser, and you can clear it on the home page.</p>
<h2>Ads and measurement</h2>
<p>GDirect is paid for by ads. They are delivered through ViteNest and its advertising partners, and we may use Google Tag Manager to measure visits. These services can set their own cookies and receive your IP address, browser type and the page you are on. They load on public pages, and never on the login page or in your panel. You can block them with your browser’s settings.</p>
<h2>Google</h2>
<p>We check with Google Drive that a file can be downloaded, and then your browser downloads it from Google directly. Google handles that request under its own privacy policy.</p>
<h2>How long we keep it</h2>
<p>When you delete a link it stops working, but we keep its record so we can deal with abuse reports. To have your account or data deleted, use our ${out(CONTACT, 'contact page')}.</p>`);

export const disclaimer = (req) => legal(req, 'Disclaimer', html`
<h2>We are not Google</h2>
<p>GDirect is not a Google product. ViteNest and ViteRank are separate companies from Google. We are not affiliated with, endorsed by, linked to or representing Google in any way. Google, Google Drive, Google Docs, Google Sheets and Google Slides are trademarks of Google LLC, named here only to explain what the service works with.</p>
<h2>No pirated content</h2>
<p><strong>Do not use GDirect for pirated content or you will be removed or blocked.</strong> We record every link, including links made by guests, and any link can be disabled or deleted at any time.</p>
<h2>Files are not checked for viruses</h2>
<p>Google does not scan very large files for viruses and normally shows a notice saying so. GDirect links skip that notice, and we do not scan files ourselves. Only download files from people you trust, and scan them on your own device before opening them.</p>
<h2>Files belong to the people who share them</h2>
<p>We do not own, host or review the files behind GDirect links or the pages they redirect to. The person who made a link is responsible for it. To report one, use our ${out(CONTACT, 'contact page')}.</p>`);

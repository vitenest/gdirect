// Templating plus the pieces shared by the public site, the dashboard and the admin panel.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AD_PLACES } from './settings.js';

// Changes whenever the CSS or JS does, so browsers never run a stale copy after a deploy.
const version = createHash('sha256')
  .update(readFileSync(new URL('../public/app.css', import.meta.url)))
  .update(readFileSync(new URL('../public/app.js', import.meta.url)))
  .digest('hex').slice(0, 10);

class Safe { constructor(value) { this.value = value; } toString() { return this.value; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const render = (value) => {
  if (value === null || value === undefined || value === false || value === true) return '';
  if (value instanceof Safe) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return String(value).replace(/[&<>"']/g, (c) => ESC[c]);
};
/** Tagged template that escapes every value unless it came from html`` itself. */
export const html = (strings, ...values) => new Safe(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));

export const CONTACT = 'https://vitenest.com/contact';
export const TOOLS = 'https://vitenest.com/tools';
export const num = (n) => Number(n ?? 0).toLocaleString('en-US');
export const date = (ms) => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Never');
export const dateTime = (ms) => (ms ? `${date(ms)}, ${new Date(ms).toISOString().slice(11, 16)} UTC` : 'Never');
export function size(bytes) {
  if (!bytes) return null;
  const unit = Math.min(4, Math.floor(Math.log2(bytes) / 10));
  const value = bytes / 1024 ** unit;
  return `${unit && value < 100 ? value.toFixed(1) : Math.round(value)} ${['bytes', 'KB', 'MB', 'GB', 'TB'][unit]}`;
}

export const out = (href, label, cls) => html`<a href="${href}" target="_blank" rel="noopener"${cls ? html` class="${cls}"` : ''}>${label}</a>`;

export const logo = html`<svg class="mark" viewBox="0 0 40 40" aria-hidden="true"><path d="M10 2h10a18 18 0 0 1 0 36H10a8 8 0 0 1-8-8V10a8 8 0 0 1 8-8z" fill="#1a73e8"/><path d="M15.500 8h7v10H29L19 29.500 9 18h6.500z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M38 20a18 18 0 0 1-18 18v-4a14 14 0 0 0 14-14z" fill="#fbbc04"/></svg>`;

const arrow = html`<svg class="ext" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/** A link to the ViteNest tools page, opened in a new tab. */
export const toolsLink = (label, cls) => out(TOOLS, html`${label}${arrow}`, cls);
export const toolsBand = html`<section class="wrap tools-band" aria-labelledby="more-tools"><div><h2 id="more-tools">More free tools from ViteNest</h2>
<p>GDirect is part of the ViteNest ecosystem. Explore more practical online tools for everyday digital work.</p></div>${toolsLink('Explore all ViteNest tools', 'btn white')}</section>`;

/**
 * A spot that ViteNest fills with the ad of its standard place of the same name. It takes no room until it holds
 * an ad, unless tags.showPlaces is on. public/app.js adds the ad host when the spot comes near the screen.
 */
const places = new Map(AD_PLACES.map(([key, , place, pcOnly]) => [key, { place, pcOnly }]));
export const ad = (key, cls = '') => {
  const { place, pcOnly } = places.get(key);
  return place ? html`<div class="ad ${cls}" id="ad-${key}" data-place="${place}"${pcOnly ? html` data-pc` : ''}></div>` : '';
};

/** HTML an admin typed in. Never pass visitor input here. */
const trusted = (code) => new Safe(code);
const jsonLd = (data) => html`<script type="application/ld+json">${new Safe(JSON.stringify(data).replace(/</g, '\\u003c'))}</script>`;
const gtmHead = (id) => html`<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');</script>`;
const gtmBody = (id) => html`<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${id}" height="0" width="0" title="Tag Manager" hidden></iframe></noscript>`;

/** tags: site settings, passed only on public pages that may load ads and Tag Manager. */
export function shell({ title, description, body, cls = '', noindex = false, head = '', canonical, schema, tags }) {
  return String(html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${description && html`<meta name="description" content="${description}"><meta property="og:description" content="${description}">`}
<meta property="og:title" content="${title}"><meta property="og:site_name" content="GDirect">
${canonical && html`<link rel="canonical" href="${canonical}"><meta property="og:url" content="${canonical}"><meta property="og:type" content="website"><meta property="og:image" content="${new URL('/assets/og.png', canonical).href}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`}
${tags?.googleVerify && html`<meta name="google-site-verification" content="${tags.googleVerify}">`}
${tags?.gtmId && gtmHead(tags.gtmId)}
${noindex && html`<meta name="robots" content="noindex">`}
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/assets/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/onest-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/app.css?v=${version}">
<script src="/assets/app.js?v=${version}" defer></script>
${schema && jsonLd(schema)}
${head}
${tags?.adsOn && adHead(tags.adCode, tags.adHosts)}</head>
<body class="${cls}${tags?.showPlaces && ' show-places'}">${tags?.gtmId && gtmBody(tags.gtmId)}${body}</body>
</html>`);
}

/** Opens the connection to the ad server and fetches its list of ads while the page is still loading. */
function adHead(code, hosts = []) {
  const src = code.match(/src=["'](https:\/\/[^"']+\/embed\.js)["']/)?.[1];
  const site = code.match(/data-site=["']([\w-]+)["']/)?.[1];
  if (!src || !site) return trusted(code);
  const origin = new URL(src).origin;
  return html`<link rel="preconnect" href="${origin}" crossorigin><link rel="preload" href="${origin}/embed/${site}" as="fetch" crossorigin="anonymous">${hosts.map((host) => html`<link rel="preconnect" href="${host}">`)}${trusted(code)}`;
}

/** A button that posts. Destructive ones ask first through data-confirm. */
export const post = (action, label, { confirm, cls = 'btn quiet', fields = {} } = {}) => html`
<form method="post" action="${action}"${confirm ? html` data-confirm="${confirm}"` : ''}>
${Object.entries(fields).map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}">`)}
<button class="${cls}">${label}</button></form>`;

const STATUS = {
  active: ['Active', 'ok'], paused: ['Paused', 'wait'], disabled: ['Disabled', 'bad'], removed: ['Deleted by user', 'off'],
};
export const status = (value) => html`<span class="status ${STATUS[value][1]}">${STATUS[value][0]}</span>`;

export const tile = (label, value, tone = '') => html`<div class="tile"><span class="tile-label ${tone}">${label}</span><strong>${num(value)}</strong></div>`;

// ---------- Analytics ----------

const REASONS = {
  private: 'File is private', not_found: 'File was deleted or moved', quota: 'Google download limit reached',
};

function niceMax(value) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value / 4));
  return [1, 1.5, 2, 2.5, 5, 10].map((m) => m * step * 4).find((m) => m >= value && Number.isInteger(m / 4));
}

export function chart(daily) {
  const W = 760; const H = 230; const left = 44; const top = 12; const base = 196;
  const max = niceMax(Math.max(...daily.map((d) => d.started + d.failed)));
  const band = (W - left) / daily.length;
  const bar = Math.min(24, Math.max(3, band * 0.62));
  const height = (n) => (n / max) * (base - top);
  const day = (iso) => new Date(`${iso}T00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const every = Math.ceil(daily.length / 7);
  // Rounded at the data end, square at the baseline.
  const column = (x, y, h, round) => {
    const r = round ? Math.min(4, h, bar / 2) : 0;
    return `M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${y + h}z`;
  };
  return html`<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Downloads started and failed per day. The same numbers are in the table below.">
${[0, 1, 2, 3, 4].map((i) => {
    const y = base - (i / 4) * (base - top);
    return html`<line x1="${left}" x2="${W}" y1="${y}" y2="${y}" class="grid"/><text x="${left - 10}" y="${y + 4}" class="tick end">${num((max / 4) * i)}</text>`;
  })}
${daily.map((d, i) => {
    const slot = left + i * band;
    const x = slot + (band - bar) / 2;
    const started = height(d.started);
    const gap = d.started && d.failed ? 2 : 0;
    const failed = d.failed ? Math.max(2, height(d.failed) - gap) : 0;
    return html`<g class="day" data-tip="${day(d.date)}|${d.opened}|${d.started}|${d.failed}">
<rect x="${slot}" y="${top}" width="${band}" height="${base - top}" class="hit"/>
${d.started ? html`<path d="${column(x, base - started, started, !d.failed)}" class="started"/>` : ''}
${d.failed ? html`<path d="${column(x, base - started - gap - failed, failed, true)}" class="failed"/>` : ''}
${i % every === 0 ? html`<text x="${slot + band / 2}" y="${base + 22}" class="tick mid">${day(d.date)}</text>` : ''}</g>`;
  })}
</svg><div class="tip" hidden></div></div>`;
}

const breakdown = (title, rows, empty, label = (v) => v) => html`<section class="breakdown"><h3>${title}</h3>
${rows.length ? html`<ul>${rows.map((r) => html`<li><span>${label(r.label)}</span><b>${num(r.n)}</b></li>`)}</ul>` : html`<p class="muted">${empty}</p>`}</section>`;

export function analytics(stats, path, title = 'Analytics') {
  const t = stats.total;
  return html`<section class="analytics">
<div class="bar"><h2>${title}</h2><nav class="seg" aria-label="Time range">
${[7, 30, 90].map((d) => html`<a href="${path}?days=${d}"${d === stats.days ? html` aria-current="true"` : ''}>${d} days</a>`)}</nav></div>
<div class="tiles">${tile('Opened', t.opened)}${tile('Downloads started', t.started, 'blue')}${tile('Failed', t.failed, 'red')}${tile('Visitors, counted daily', t.visitors)}</div>
<div class="panel"><div class="bar"><h3>Downloads per day</h3><p class="legend"><span class="blue">Started</span><span class="red">Failed</span></p></div>
${t.opened ? chart(stats.daily) : html`<p class="empty">No opens in the last ${stats.days} days.</p>`}
${t.opened ? html`<details class="data"><summary>Show as a table</summary><div class="scroll"><table><thead><tr><th>Day (UTC)</th><th class="n">Opened</th><th class="n">Started</th><th class="n">Failed</th></tr></thead><tbody>
${stats.daily.filter((d) => d.opened).reverse().map((d) => html`<tr><td>${d.date}</td><td class="n">${num(d.opened)}</td><td class="n">${num(d.started)}</td><td class="n">${num(d.failed)}</td></tr>`)}
</tbody></table></div></details>` : ''}</div>
<div class="three">
${breakdown('Why downloads failed', stats.reasons, 'No failures.', (v) => REASONS[v] ?? v)}
${breakdown('Came from', stats.referrers, 'Nothing yet.')}
${breakdown('Device', stats.devices, 'Nothing yet.')}
</div></section>`;
}

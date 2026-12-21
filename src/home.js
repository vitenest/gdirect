// The home page. Product visuals are drawn in HTML and hidden from screen readers.

import { html, logo, chart, num, ad, toolsBand } from './ui.js';
import { GUIDES, HOME_FAQ } from './guides.js';

const icon = (d) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICONS = {
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  down: 'M12 4v12m-5-5 5 5 5-5M5 20h14',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
};
const tick = html`<svg class="tick-icon" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14" fill="#34a853"/><path d="m8 14.5 4 4 8-8.5" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// ---------- Geometric backdrop ----------

const CORNERS = {
  tl: (x, y) => `M${x} ${y}h100a100 100 0 0 1-100 100z`,
  tr: (x, y) => `M${x + 100} ${y}v100a100 100 0 0 1-100-100z`,
  bl: (x, y) => `M${x} ${y + 100}v-100a100 100 0 0 1 100 100z`,
  br: (x, y) => `M${x + 100} ${y + 100}h-100a100 100 0 0 1 100-100z`,
};
const quarter = (corner, column, row, fill) => html`<path d="${CORNERS[corner](column * 100, row * 100)}" fill="${fill}"/>`;
const tilesLeft = html`<svg class="shapes left" viewBox="0 0 300 400">
${quarter('br', 0, 0, '#0b57d0')}${quarter('bl', 1, 1, '#fbbc04')}${quarter('tr', 0, 1, '#aecbfa')}<circle cx="50" cy="250" r="50" fill="#ea4335"/>${quarter('tl', 1, 2, '#0b57d0')}${quarter('br', 0, 3, '#34a853')}${quarter('tr', 1, 3, '#aecbfa')}${quarter('bl', 2, 2, '#34a853')}${quarter('tl', 2, 3, '#fbbc04')}</svg>`;
const tilesRight = html`<svg class="shapes right" viewBox="0 0 300 400">
${quarter('bl', 2, 0, '#0b57d0')}${quarter('tl', 2, 1, '#34a853')}${quarter('br', 1, 1, '#ea4335')}<circle cx="250" cy="250" r="50" fill="#fbbc04"/>${quarter('tr', 1, 2, '#0b57d0')}${quarter('bl', 2, 3, '#ea4335')}${quarter('tl', 1, 3, '#aecbfa')}${quarter('br', 0, 2, '#fbbc04')}${quarter('tr', 0, 3, '#34a853')}</svg>`;

// ---------- Product scene ----------

const SAMPLE = [[12, 1], [18, 0], [15, 2], [24, 1], [31, 3], [27, 0], [22, 1], [29, 2], [36, 1], [33, 0], [41, 4], [38, 1], [35, 2], [44, 1]]
  .map(([started, failed], i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, opened: started + failed, started, failed: 0 }));
const total = (key) => num(SAMPLE.reduce((sum, d) => sum + d[key], 0));

const progress = html`<i class="progress"></i>`;
const fileRow = (text) => html`<div class="file-row"><span class="file-icon">${icon(ICONS.file)}</span><div><b>Wedding film.mov</b><small>${text}</small></div></div>`;

const scene = html`<div class="scene" aria-hidden="true">${tilesLeft}${tilesRight}
<div class="window main-window"><div class="window-bar">${logo}<span class="address">gdirect/dashboard</span></div>
<div class="window-body"><div class="bar"><h3>Wedding film.mov</h3><span class="status ok">Active</span></div>
<div class="nums"><div><span>Opened</span><strong>${total('opened')}</strong></div><div><span>Downloaded</span><strong>${total('started')}</strong></div><div><span>Visitors</span><strong>391</strong></div></div>
<div class="bar"><small>Downloads per day, example data</small></div>${chart(SAMPLE)}</div></div>
<div class="phone"><div class="screen">${logo}<b>Your download is starting</b>${fileRow('6.0 GB')}${progress}<p>Next you will go to <strong>yourwebsite.com</strong></p></div></div>
<div class="toast">${tick}<div><b>Download started</b><small>On a phone, just now</small></div></div>
</div>`;

// ---------- Sections ----------

const compare = html`<section class="wrap block" id="how"><div class="heading"><h2>Skip everything between the click and the file</h2>
<p>Google Drive normally opens a preview page, and large files come with a warning. Your GDirect link goes straight to the download.</p></div>
<div class="versus">
<figure class="before"><div class="picture" aria-hidden="true">
<div class="window w1"><div class="window-bar"><span class="address">Preview</span></div><div class="ghost"><span class="file-icon">${icon(ICONS.file)}</span><p>No preview available</p><span class="fake">Download</span></div></div>
<div class="window w2"><p><b>Can’t scan this file for viruses</b></p><p>This file is too large to scan. Would you still like to download it?</p><span class="fake">Download anyway</span></div></div>
<figcaption><h3>A normal Drive link</h3><p>Open the preview, press download, read the warning, then press download again.</p></figcaption></figure>
<figure class="after"><div class="picture" aria-hidden="true"><div class="window"><div class="window-bar"><span class="address">gdirect/d/x7Kp2mQa</span><span class="down">${icon(ICONS.down)}</span></div><div class="popover">${fileRow('6.0 GB, downloading')}${progress}</div></div></div>
<figcaption><h3>A GDirect link</h3><p>Click once. The file downloads.</p></figcaption></figure>
</div></section>`;

const steps = html`<section class="wrap block"><div class="heading"><h2>Ready in three steps</h2></div>
<ol class="steps">
<li><div class="picture" aria-hidden="true"><div class="pill-row">${icon(ICONS.globe)}<span>Anyone with the link</span>${tick}</div></div><h3>Share the file in Drive</h3><p>Set it to “Anyone with the link”, then copy the link.</p></li>
<li><div class="picture" aria-hidden="true"><div class="pill-row">${icon(ICONS.link)}<span>drive.google.com/file/d/1Ka0…</span></div></div><h3>Paste it here</h3><p>We check that the file can be downloaded and show you its name and size.</p></li>
<li><div class="picture" aria-hidden="true"><div class="pill-row"><span>gdirect/d/x7Kp2mQa</span><em>Copied</em></div></div><h3>Send your new link</h3><p>Use it on your website, in a message or anywhere else.</p></li>
</ol></section>`;

const features = html`<section class="wrap block"><div class="heading"><h2>Made for people who share real files</h2></div>
<div class="bento">
<div class="sun wide"><div class="picture flow" aria-hidden="true"><span class="node">${icon(ICONS.down)}File downloads</span>${icon(ICONS.arrow)}<span class="node">${icon(ICONS.globe)}Your page opens</span></div><h3>Redirect after the download</h3><p>Send people to your website, a thank you page or your channel once the file starts. You choose the page and the delay.</p></div>
<div class="sky"><div class="picture huge" aria-hidden="true">1 click</div><h3>From link to download</h3><p>Files come straight from Google Drive. Drive’s own size and download limits still apply.</p></div>
<div class="plain"><div class="picture types" aria-hidden="true"><span>ZIP</span><span>MP4</span><span>PDF</span><span>DOCX</span><span>XLSX</span><span>PPTX</span></div><h3>Any file in Drive</h3><p>Google Docs, Sheets and Slides can download as Word, Excel, PowerPoint or PDF.</p></div>
<div class="leaf wide"><div class="picture controls" aria-hidden="true"><span>Link is active<u class="on"></u></span><span>Redirect to yourwebsite.com<u class="on"></u></span></div><h3>Change a link after you share it</h3><p>Log in to edit the redirect, pause the link or delete it. The address stays the same.</p></div>
</div></section>`;

const share = (label, value, max) => html`<li><span>${label}</span><b>${value}</b><svg viewBox="0 0 100 4" preserveAspectRatio="none"><rect width="100" height="4" rx="2" class="track"/><rect width="${(value / max) * 100}" height="4" rx="2" class="fill"/></svg></li>`;
const insights = (req) => html`<section class="wrap block" id="analytics"><div class="insights"><div class="say"><h2>See how your links are used</h2>
<p>Count opens and downloads, and see where visitors come from and which device they use. It’s free with an account.</p>
<a class="btn white" href="${req.user ? '/dashboard' : '/signup'}">${req.user ? 'Open your dashboard' : 'Create a free account'}</a></div>
<div class="reports" aria-hidden="true">
<div class="report"><h3>Came from</h3><ul>${share('youtube.com', 214, 214)}${share('Direct or unknown', 121, 214)}${share('reddit.com', 89, 214)}</ul></div>
<div class="report"><h3>Devices</h3><ul>${share('Phone', 268, 268)}${share('Computer', 139, 268)}${share('Tablet', 17, 268)}</ul></div>
<small>Example data</small></div></div></section>`;

export const faqList = (faqs) => html`<div>${faqs.map(([question, answer]) => html`<details><summary>${question}</summary><p>${answer}</p></details>`)}</div>`;
const questions = html`<section class="wrap block faq" id="questions"><h2>Questions</h2>${faqList(HOME_FAQ)}</section>`;

const closing = html`<section class="closing"><div aria-hidden="true">${tilesLeft}${tilesRight}</div><h2>Make your first direct link</h2><p>Free, with no login required.</p><a class="btn white" href="#generator">Paste a Drive link</a></section>`;

export const homeBody = (req, generator, policyNote) => html`${ad('top-banner', 'wrap')}<section class="stage">${ad('tool-left', 'rail rail-left')}${ad('tool-right', 'rail rail-right')}<div class="pitch">
<h1>Google Drive direct download link generator</h1>
<p class="sub">Turn a Google Drive share link into a direct download link, without the preview and the “can’t scan for viruses” page.</p>
${generator}
<p class="nologin">${tick}<span><strong>No login required.</strong> You only log in for extras like analytics.</span></p>
${policyNote}
<nav class="chips" aria-label="Converters"><span>Convert something</span>${GUIDES.filter((g) => g.group === 'convert').map((g) => html`<a href="/${g.slug}">${g.chip}</a>`)}</nav>
<section id="recent" class="recent" hidden><div class="bar"><h2>Made in this browser <small>Only you can see this list</small></h2><button type="button" class="link" id="clear-recent">Clear list</button></div><ul></ul></section>
</div>${scene}</section>
${ad('below-tool', 'wrap')}${compare}${ad('middle-1', 'wrap')}${steps}${ad('middle-4', 'wrap')}${features}${toolsBand}${ad('middle-2', 'wrap')}${insights(req)}${ad('middle-3', 'wrap')}${questions}${ad('page-end', 'wrap')}${closing}`;

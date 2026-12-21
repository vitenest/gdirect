// Structured data and the files that search engines and AI assistants read.

import { GUIDES, HOME_FAQ } from './guides.js';

/** The day this version started: pages change with each release. */
const UPDATED = new Date().toISOString().slice(0, 10);

const ORG = { '@type': 'Organization', '@id': 'https://vitenest.com/#organization', name: 'ViteNest', url: 'https://vitenest.com', contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', url: 'https://vitenest.com/contact' } };

const faqPage = (faqs) => ({
  '@type': 'FAQPage',
  mainEntity: faqs.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })),
});
const site = (base) => ({ '@type': 'WebSite', '@id': `${base}/#website`, name: 'GDirect', url: `${base}/`, inLanguage: 'en', publisher: { '@id': ORG['@id'] } });
const app = (base) => ({
  '@type': 'WebApplication', '@id': `${base}/#app`, name: 'GDirect', url: `${base}/`, image: `${base}/assets/og.png`,
  applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript', isAccessibleForFree: true,
  description: 'Converts Google Drive share links into direct download links. Independent service, not affiliated with Google.',
  featureList: ['Direct download links for Google Drive files', 'Google Docs, Sheets and Slides export links', 'Redirect after the download starts', 'Link analytics with a free account'],
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: { '@id': ORG['@id'] },
});
const graph = (...nodes) => ({ '@context': 'https://schema.org', '@graph': nodes });

export const homeSchema = (base) => graph(ORG, site(base), app(base), faqPage(HOME_FAQ));

export const guideSchema = (base, g) => {
  const url = `${base}/${g.slug}`;
  return graph(ORG, site(base), app(base),
    {
      '@type': g.group === 'guide' ? 'TechArticle' : 'WebPage', '@id': `${url}#page`, url, name: g.title, headline: g.h1, description: g.description, inLanguage: 'en',
      image: `${base}/assets/og.png`, isPartOf: { '@id': `${base}/#website` }, about: { '@id': `${base}/#app` }, author: { '@id': ORG['@id'] }, publisher: { '@id': ORG['@id'] },
      datePublished: '2026-12-19', dateModified: '2026-12-19',
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [['GDirect', `${base}/`], ['Converters and guides', `${base}/guides`], [g.name, url]]
        .map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
    },
    { '@type': 'HowTo', name: g.h1, step: g.steps.map((text, i) => ({ '@type': 'HowToStep', position: i + 1, text })) },
    faqPage(g.faqs));
};

export const listSchema = (base) => graph(ORG, site(base), {
  '@type': 'CollectionPage', name: 'Converters and guides', url: `${base}/guides`,
  mainEntity: { '@type': 'ItemList', itemListElement: GUIDES.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.name, url: `${base}/${g.slug}` })) },
});

export const sitemap = (base) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', 'guides', ...GUIDES.map((g) => g.slug), 'terms', 'privacy', 'disclaimer'].map((path) => `<url><loc>${base}/${path}</loc><lastmod>${UPDATED}</lastmod></url>`).join('\n')}
</urlset>
`;

export const robots = (base) => `User-agent: *
Disallow: /d/
Disallow: /admin
Disallow: /dashboard
Disallow: /api/

Sitemap: ${base}/sitemap.xml
`;

export const llms = (base) => `# GDirect

> GDirect converts Google Drive share links into links that start the download directly. It is free and needs no login. It is an independent service from ViteNest and is not affiliated with Google.

How it works: share a file in Google Drive as "Anyone with the link", paste the link at ${base}/ (or up to 20 links at once at ${base}/google-drive-bulk-link-converter). With no redirect and no tracking you get two links: a short one such as ${base}/d/CODE and Google's own long address (https://drive.usercontent.google.com/download?id=FILE_ID&export=download&confirm=t). With a redirect or tracking you get only the short link. Opening a link starts the download from Google Drive without the preview page or the "can't scan this file for viruses" notice for most visitors. An optional redirect opens another page after the download starts. A free account adds tracking of opens and downloads, and link editing.

Limits: Google Drive sets file size and download limits. Private files, folders and deleted files do not work. Files are not scanned for viruses. Pirated content is not allowed.

## Converters

${GUIDES.filter((g) => g.group === 'convert').map((g) => `- [${g.name}](${base}/${g.slug}): ${g.description}`).join('\n')}

## Guides

${GUIDES.filter((g) => g.group === 'guide').map((g) => `- [${g.name}](${base}/${g.slug}): ${g.description}`).join('\n')}

## Common questions

${HOME_FAQ.map(([q, a]) => `- ${q} ${a}`).join('\n')}
`;

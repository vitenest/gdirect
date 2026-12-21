// Site settings the admin edits in the panel. Stored in the meta table.

export const DEFAULT_AD_CODE = '<script async src="https://vitenest.com/embed.js" data-site="vn_fbbe87f4de75f4a8411e3af6"></script>';
const DEFAULTS = { ads_on: '1', ad_code: DEFAULT_AD_CODE, gtm_id: '', google_verify: '', scroll_ads: '1', scroll_gap: '1.5', scroll_max: '8' };
/** Choices for ads added while people scroll: space between ads in screen heights, and most per page. */
export const SCROLL_GAPS = ['1', '1.5', '2', '3'];
export const SCROLL_MAX = ['3', '5', '8', '12', '20'];

/**
 * Places in our pages. ViteNest fills a place whose name matches one of its standard places
 * (top, sidebar, in-text, after-content, footer), with the ad set for the visitor's device.
 * A place with no ViteNest name (null) is left out, because ViteNest puts its own ad there by itself.
 * [key (also the element id ad-KEY), where, ViteNest place or null, computers only]
 */
export const AD_PLACES = [
  ['top-banner', 'Top of every page, under the menu', null, false],
  ['tool-left', 'Left of the converter', 'sidebar', true],
  ['tool-right', 'Right of the converter', 'sidebar', true],
  ['result-gap-1', 'Between the converter and the new link (1 of 3). Gets a new ad every time someone converts', 'in-text', false],
  ['result-gap-2', 'Between the converter and the new link (2 of 3)', 'in-text', false],
  ['result-gap-3', 'Between the converter and the new link (3 of 3)', 'in-text', false],
  ['result-top', 'Just above the new direct link, after someone converts', 'top', false],
  ['result-bottom', 'Under the new direct link, after someone converts', 'in-text', false],
  ['bulk-gap-1', 'Between the converter and the list of new links (1 of 3), after a bulk convert', 'in-text', false],
  ['bulk-gap-2', 'Between the converter and the list of new links (2 of 3)', 'in-text', false],
  ['bulk-gap-3', 'Between the converter and the list of new links (3 of 3)', 'in-text', false],
  ['bulk-top', 'Just above the list of new links, after a bulk convert', 'top', false],
  ['bulk-bottom', 'Under the list of new links, after a bulk convert', 'in-text', false],
  ['below-tool', 'Under the converter', 'in-text', false],
  ['middle-1', 'Home page, after the comparison', 'in-text', false],
  ['middle-4', 'Home page, after the three steps', 'in-text', false],
  ['middle-2', 'Home page, after the features', 'in-text', false],
  ['middle-3', 'Home page, before the questions', 'in-text', false],
  ['article-middle', 'Inside a guide, after its steps', 'in-text', false],
  ['scroll', 'Added again and again while people scroll down long pages. Set the spacing above', 'in-text', false],
  ['article-side', 'Beside a guide, under the list of pages', null, false],
  ['article-end', 'End of a guide', null, false],
  ['page-end', 'End of the home, converter and guide pages', null, false],
  ['download-top', 'Download page, above the file', null, false],
  ['download-bottom', 'Download page, under the file', null, false],
  ['download-left', 'Download page, left of the file', 'sidebar', true],
  ['download-right', 'Download page, right of the file', 'sidebar', true],
];
/** Where ViteNest's own places go when GDirect has no place of that name. */
export const OWN_PLACES = { 'top-banner': 'top', 'article-side': 'sidebar', 'article-end': 'after-content', 'page-end': 'after-content', 'download-top': 'top', 'download-bottom': 'after-content' };
/** Width that separates computers from phones and tablets, as ViteNest counts it. */
export const DESKTOP_MIN = 1024;

export class SettingError extends Error {}

export function createSettings(db) {
  const get = (key) => db.get('SELECT value FROM meta WHERE key = ?', `setting:${key}`)?.value ?? DEFAULTS[key];
  const set = (key, value) => db.run('INSERT INTO meta VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', `setting:${key}`, value);
  return {
    read: () => ({
      adsOn: get('ads_on') === '1', adCode: get('ad_code'), gtmId: get('gtm_id'), googleVerify: get('google_verify'),
      scrollAds: get('scroll_ads') === '1', scrollGap: get('scroll_gap'), scrollMax: get('scroll_max'),
    }),
    save(form) {
      const adCode = String(form.ad_code ?? '').trim();
      const gtmId = String(form.gtm_id ?? '').trim().toUpperCase();
      let googleVerify = String(form.google_verify ?? '').trim();
      // Search Console shows a whole meta tag; accept that too.
      googleVerify = googleVerify.match(/content=["']([^"']+)["']/)?.[1] ?? googleVerify;
      if (adCode && !/<script[\s>]/i.test(adCode)) throw new SettingError('The ad code must be a <script> tag. Copy the whole line from ViteNest.');
      if (gtmId && !/^GTM-[A-Z0-9]{4,12}$/.test(gtmId)) throw new SettingError('The Tag Manager ID looks like GTM-ABC1234.');
      if (googleVerify && !/^[\w-]{10,100}$/.test(googleVerify)) throw new SettingError('The Search Console code is not right. Paste the whole HTML tag from Google.');
      set('ads_on', form.ads_on ? '1' : '0');
      set('scroll_ads', form.scroll_ads ? '1' : '0');
      if (SCROLL_GAPS.includes(String(form.scroll_gap))) set('scroll_gap', String(form.scroll_gap));
      if (SCROLL_MAX.includes(String(form.scroll_max))) set('scroll_max', String(form.scroll_max));
      set('ad_code', adCode);
      set('gtm_id', gtmId);
      set('google_verify', googleVerify);
    },
  };
}

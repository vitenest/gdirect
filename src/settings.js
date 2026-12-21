// Site settings the admin edits in the panel. Stored in the meta table.

export const DEFAULT_AD_CODE = '<script async src="https://vitenest.com/embed.js" data-site="vn_fbbe87f4de75f4a8411e3af6"></script>';
const DEFAULTS = { ads_on: '1', ad_code: DEFAULT_AD_CODE, gtm_id: '', google_verify: '', scroll_ads: '1', scroll_gap: '1.5', scroll_max: '8' };
/** Choices for ads added while people scroll: space between ads in screen heights, and most per page. */
export const SCROLL_GAPS = ['1', '1.5', '2', '3'];
export const SCROLL_MAX = ['3', '5', '8', '12', '20'];

/**
 * Places in our pages that an ad manager can fill by key, or by the CSS selector #ad-KEY.
 * Each place has a key for computers (1024 px and wider) and, unless it only fits a wide screen,
 * a second key ending in -mobile for phones and tablets. Only the key for the visitor's screen is on the page.
 * [key, where, computer size, phone and tablet size or null]
 */
export const AD_PLACES = [
  ['top-banner', 'Top of the home, converter and guide pages, under the menu. Use this or ViteNest’s own top place, not both', '728 × 90', '320 × 50 or 320 × 100'],
  ['tool-left', 'Left of the converter', '160 × 600', null],
  ['tool-right', 'Right of the converter', '160 × 600', null],
  ['result-top', 'Above the new direct link, after someone converts', '728 × 90', '320 × 100'],
  ['result-bottom', 'Under the new direct link, after someone converts', '728 × 90', '300 × 250'],
  ['bulk-top', 'Above the list of new links, after a bulk convert', '728 × 90', '320 × 100'],
  ['bulk-bottom', 'Under the list of new links, after a bulk convert', '728 × 90', '300 × 250'],
  ['below-tool', 'Under the converter', '728 × 90', '300 × 250'],
  ['middle-1', 'Home page, after the comparison', '970 × 250 or 728 × 90', '300 × 250'],
  ['middle-4', 'Home page, after the three steps', '970 × 250 or 728 × 90', '300 × 250'],
  ['middle-2', 'Home page, after the features', '970 × 250 or 728 × 90', '300 × 250'],
  ['middle-3', 'Home page, before the questions', '970 × 250 or 728 × 90', '300 × 250'],
  ['article-middle', 'Inside a guide, after its steps', '728 × 90', '300 × 250'],
  ['article-side', 'Beside a guide, under the list of pages', '300 × 250', null],
  ['article-end', 'After a guide, before its questions', '728 × 90', '300 × 250'],
  ['page-end', 'End of the home, converter and guide pages', '970 × 250 or 728 × 90', '300 × 250'],
  ['scroll', 'Added again and again while people scroll down long pages, between paragraphs and sections. Turn it on and set the spacing above', '728 × 90 or 300 × 250', '300 × 250'],
  ['download-top', 'Download page, above the file. Use this or ViteNest’s own top place, not both', '728 × 90', '320 × 100'],
  ['download-bottom', 'Download page, under the file', '728 × 90 or 300 × 250', '300 × 250'],
  ['download-left', 'Download page, left of the file (wide screens)', '160 × 600', null],
  ['download-right', 'Download page, right of the file (wide screens)', '160 × 600', null],
];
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

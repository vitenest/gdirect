// Site settings the admin edits in the panel. Stored in the meta table.

export const DEFAULT_AD_CODE = '<script async src="https://vitenest.com/embed.js" data-site="vn_fbbe87f4de75f4a8411e3af6"></script>';
const DEFAULTS = { ads_on: '1', ad_code: DEFAULT_AD_CODE, gtm_id: '', google_verify: '' };

/** Places in our pages that an ad manager can fill by key, or by the CSS selector #ad-KEY. */
export const AD_PLACES = [
  ['top-banner', 'Top of the home, converter and guide pages, under the menu. Use this or ViteNest’s own top place, not both', '728 × 90 or 320 × 50', 'All'],
  ['tool-left', 'Left of the converter', '160 × 600', 'Desktop'],
  ['tool-right', 'Right of the converter', '160 × 600', 'Desktop'],
  ['below-tool', 'Under the converter', '728 × 90, or 300 × 250 on phones', 'All'],
  ['middle-1', 'Home page, after the comparison', '970 × 250 or 728 × 90', 'All'],
  ['middle-4', 'Home page, after the three steps', '970 × 250 or 728 × 90', 'All'],
  ['middle-2', 'Home page, after the features', '970 × 250 or 728 × 90', 'All'],
  ['middle-3', 'Home page, before the questions', '970 × 250 or 728 × 90', 'All'],
  ['article-middle', 'Inside a guide, after its steps', '728 × 90 or 300 × 250', 'All'],
  ['article-side', 'Beside a guide, under the list of pages', '300 × 250', 'All'],
  ['article-end', 'After a guide, before its questions', '728 × 90 or 300 × 250', 'All'],
  ['page-end', 'End of the home, converter and guide pages', '970 × 250 or 728 × 90', 'All'],
  ['download-top', 'Download page, above the file. Use this or ViteNest’s own top place, not both', '728 × 90 or 320 × 100', 'All'],
  ['download-bottom', 'Download page, under the file', '300 × 250', 'All'],
  ['download-left', 'Download page, left of the file', '160 × 600', 'Wide screens'],
  ['download-right', 'Download page, right of the file', '160 × 600', 'Wide screens'],
];

export class SettingError extends Error {}

export function createSettings(db) {
  const get = (key) => db.get('SELECT value FROM meta WHERE key = ?', `setting:${key}`)?.value ?? DEFAULTS[key];
  const set = (key, value) => db.run('INSERT INTO meta VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', `setting:${key}`, value);
  return {
    read: () => ({ adsOn: get('ads_on') === '1', adCode: get('ad_code'), gtmId: get('gtm_id'), googleVerify: get('google_verify') }),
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
      set('ad_code', adCode);
      set('gtm_id', gtmId);
      set('google_verify', googleVerify);
    },
  };
}

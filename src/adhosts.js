// Finds the hosts that the ads set in ViteNest load from, so pages can open connections to them early.
// The list is fetched in the background at most every 15 minutes; a page never waits for it.

const EVERY = 15 * 60 * 1000;

export function adHostFinder(fetchImpl = fetch) {
  let key = '';
  let hosts = [];
  let next = 0;
  return (adCode, siteOrigin) => {
    const src = adCode?.match(/src=["'](https:\/\/[^"']+\/embed\.js)["']/)?.[1];
    const site = adCode?.match(/data-site=["']([\w-]+)["']/)?.[1];
    if (!src || !site || !/^https:/.test(siteOrigin ?? '')) return [];
    const id = `${src} ${site} ${siteOrigin}`;
    if (id !== key) { key = id; hosts = []; next = 0; }
    if (Date.now() >= next) {
      next = Date.now() + EVERY;
      fetchImpl(`${new URL(src).origin}/embed/${encodeURIComponent(site)}`, { headers: { origin: siteOrigin }, signal: AbortSignal.timeout(8000) })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data || id !== key) return;
          const found = new Set();
          for (const slot of data.slots ?? []) {
            for (const ad of slot.ads ?? []) {
              for (const [, host] of String(ad.code ?? '').matchAll(/(?:src|href)=["'](https:\/\/[a-z0-9.-]+)/gi)) found.add(host.toLowerCase());
              if (/^https:\/\//.test(ad.mediaUrl ?? '')) found.add(new URL(ad.mediaUrl).origin);
            }
          }
          hosts = [...found].slice(0, 6);
        })
        .catch(() => { /* try again next time */ });
    }
    return hosts;
  };
}

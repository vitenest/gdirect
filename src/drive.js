// Everything that knows how Google Drive URLs behave lives here.

const ID = /^[\w-]{20,120}$/;
const HOSTS = new Set(['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com']);

export class LinkError extends Error {}

/** Turn whatever the user pasted into { kind, fileId, resourceKey }. */
export function parseDriveUrl(input) {
  const text = String(input ?? '').trim();
  if (!text) throw new LinkError('Paste a Google Drive link first.');
  if (ID.test(text)) return { kind: 'file', fileId: text, resourceKey: null };

  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new LinkError('That does not look like a link. Copy it from Share → Copy link in Google Drive.');
  }
  if (!HOSTS.has(url.hostname.toLowerCase())) {
    throw new LinkError('Only drive.google.com and docs.google.com links work here.');
  }
  if (/\/folders\//.test(url.pathname)) {
    throw new LinkError('That is a folder. Open the folder and share a single file, or zip it first.');
  }

  const fileId = url.pathname.match(/\/d\/([\w-]+)/)?.[1] ?? url.searchParams.get('id');
  if (!fileId || !ID.test(fileId)) {
    throw new LinkError('We could not find a file in that link. Copy it from Share → Copy link in Google Drive.');
  }
  const kind = url.pathname.match(/\/(document|spreadsheets|presentation)\//)?.[1] ?? 'file';
  const key = url.searchParams.get('resourcekey');
  return { kind, fileId, resourceKey: key && /^[\w-]{1,80}$/.test(key) ? key : null };
}

/** Export formats for Google's own document types. The first one is the default. */
export const FORMATS = {
  document: { docx: 'Word (DOCX)', pdf: 'PDF', odt: 'OpenDocument (ODT)', txt: 'Plain text (TXT)' },
  spreadsheets: { xlsx: 'Excel (XLSX)', pdf: 'PDF', csv: 'CSV, first tab' },
  presentation: { pptx: 'PowerPoint (PPTX)', pdf: 'PDF' },
};
export const cleanFormat = (kind, format) => (FORMATS[kind] ? (Object.hasOwn(FORMATS[kind], String(format)) ? format : Object.keys(FORMATS[kind])[0]) : null);

/** The URL that makes Google send the file itself, with no preview or scan notice. */
export function downloadUrl({ kind, file_id, resource_key, format }) {
  const key = resource_key ? `&resourcekey=${resource_key}` : '';
  switch (kind) {
    case 'document': return `https://docs.google.com/document/d/${file_id}/export?format=${cleanFormat(kind, format)}${key}`;
    case 'spreadsheets': return `https://docs.google.com/spreadsheets/d/${file_id}/export?format=${cleanFormat(kind, format)}${key}`;
    case 'presentation': return `https://docs.google.com/presentation/d/${file_id}/export/${cleanFormat(kind, format)}${key && key.replace('&', '?')}`;
    default: return `https://drive.usercontent.google.com/download?id=${file_id}&export=download&confirm=t${key}`;
  }
}

function fileName(disposition) {
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try { return decodeURIComponent(encoded); } catch { /* fall through to the plain name */ }
  }
  const plain = disposition.match(/filename="([^"]*)"/i)?.[1];
  // fetch() exposes header bytes as latin1; Drive sends UTF-8.
  return plain ? Buffer.from(plain, 'latin1').toString('utf8') : null;
}

/**
 * Ask Google for one byte and report whether a real download would start.
 * status: ok | private | not_found | quota | unknown
 * "unknown" means we could not tell (timeout, our server rate limited), not that the file is bad.
 */
export async function probe(link, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(downloadUrl(link), {
      headers: { Range: 'bytes=0-0', 'Accept-Language': 'en', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(7000),
    });
    const disposition = res.headers.get('content-disposition') ?? '';
    if (res.ok && /attachment/i.test(disposition)) {
      const size = Number(res.headers.get('content-range')?.split('/')[1]) || null;
      await res.body?.cancel();
      return { status: 'ok', name: fileName(disposition), size };
    }
    if (/^https:\/\/accounts\.google\.com\//.test(res.url)) {
      await res.body?.cancel();
      return { status: 'private' };
    }
    const body = (await res.text()).slice(0, 200_000);
    if (/quota exceeded|too many users have (viewed|downloaded)/i.test(body)) return { status: 'quota' };
    if (res.status === 404 || res.status === 410) return { status: 'not_found' };
    if (res.status === 401 || res.status === 403 || /you need access|request access/i.test(body)) return { status: 'private' };
    return { status: 'unknown' };
  } catch {
    return { status: 'unknown' };
  }
}

/** Wrap a probe with a short memory, so a popular link does not hit Google on every open. */
export function withCache(probeImpl) {
  const cache = new Map();
  return async (link) => {
    const key = `${link.kind}:${link.file_id}:${link.format ?? ''}`;
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.result;
    const result = await probeImpl(link);
    if (cache.size > 5000) cache.clear();
    cache.set(key, { result, until: Date.now() + (result.status === 'ok' ? 60_000 : 15_000) });
    return result;
  };
}

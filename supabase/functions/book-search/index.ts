// 本の検索の中継 (Supabase Edge Function / Deno)
//   GET ?q=こころ                       → { items: SearchHit[] }   楽天ブックス、なければNDLサーチ
//   GET ?isbn=978...&detail=1&cover=URL → { detail: { pages, heightMm, spineColor } }  NDLサーチと表紙の色で補う
// APIのキーはこの関数の中だけで使い、ブラウザには出さない。
//
// 必要な秘密の値 (supabase secrets set で入れる):
//   RAKUTEN_APP_ID       楽天ウェブサービスのアプリID
//   RAKUTEN_ACCESS_KEY   楽天ウェブサービスのアクセスキー
//   RAKUTEN_REFERER      アプリに登録した「許可されたWebサイト」のURL (例 https://hondana.example.com/)
//   ALLOWED_ORIGINS      呼んでよい画面のオリジン。カンマ区切り (空なら制限しない)
// 任意:
//   RAKUTEN_ENDPOINT     楽天の書籍検索APIのURL (変わったときだけ)

import jpeg from 'npm:jpeg-js@0.4.4'

const RAKUTEN_ENDPOINT =
  Deno.env.get('RAKUTEN_ENDPOINT') ?? 'https://openapi.rakuten.co.jp/services/api/BooksBook/Search/20170404'
const NDL_OPENSEARCH = 'https://ndlsearch.ndl.go.jp/api/opensearch'
const COVER_HOSTS = ['thumbnail.image.rakuten.co.jp', 'ndlsearch.ndl.go.jp']

// ---------- CORS ----------

function corsHeaders(req: Request): Record<string, string> {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const origin = req.headers.get('origin') ?? ''
  const allow = allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : allowed[0]
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    Vary: 'Origin',
  }
}

function json(req: Request, body: unknown, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  })
}

// ---------- 小さな道具 ----------

const cache = new Map<string, { at: number; value: unknown }>()
const TTL = 6 * 60 * 60 * 1000
async function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return hit.value as T
  const value = await make()
  if (cache.size > 2000) cache.clear()
  cache.set(key, { at: Date.now(), value })
  return value
}

function cleanIsbn(s: string) {
  return s.normalize('NFKC').replace(/[^0-9Xx]/g, '').toUpperCase()
}
function isbn10to13(s: string) {
  const core = '978' + s.slice(0, 9)
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1)
  return core + ((10 - (sum % 10)) % 10)
}
function toIsbn13(s: string | null | undefined): string | null {
  if (!s) return null
  const c = cleanIsbn(s)
  if (/^97[89]\d{10}$/.test(c)) return c
  if (/^\d{9}[\dX]$/.test(c)) return isbn10to13(c)
  return null
}

const RAKUTEN_SIZE: Record<string, string> = {
  '1': '単行本', '2': '文庫', '3': '新書', '4': '全集', '5': '事典',
  '6': '図鑑', '7': '絵本', '9': 'コミック', '10': 'ムック',
  単行本: '単行本', 文庫: '文庫', 新書: '新書', '全集・双書': '全集', 'ムックその他': 'ムック', コミック: 'コミック',
}

function yearOf(s: string | null | undefined): number | null {
  const m = /(\d{4})/.exec(s ?? '')
  return m ? Number(m[1]) : null
}

function parseNdlSize(extent: string | null | undefined): number | null {
  const m = /(\d+(?:\.\d+)?)\s*cm/i.exec(extent ?? '')
  return m ? Math.round(Number(m[1]) * 10) : null
}
function parseNdlPages(extent: string | null | undefined): number | null {
  const all = [...(extent ?? '').matchAll(/(\d+)\s*p/gi)].map((m) => Number(m[1]))
  return all.length ? Math.max(...all) : null
}

function hsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  return { s, l }
}
function toHex(n: number) {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
}
/** 彩りのある色を重く数え、白い余白や黒い文字に引っぱられにくくする */
function dominantColor(data: Uint8Array, step = 3): string | null {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i + 3 < data.length; i += 4 * step) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const { s, l } = hsl(r, g, b)
    if (l > 0.94 || l < 0.04) continue
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const w = 1 + s * 3
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    e.n += w; e.r += r * w; e.g += g * w; e.b += b * w
    buckets.set(key, e)
  }
  let best: { n: number; r: number; g: number; b: number } | null = null
  for (const e of buckets.values()) if (!best || e.n > best.n) best = e
  if (!best) return null
  return '#' + toHex(best.r / best.n) + toHex(best.g / best.n) + toHex(best.b / best.n)
}

function decodeXml(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .trim()
}
function tag(xml: string, name: string, attr?: RegExp): string | null {
  const re = new RegExp(`<${name}(\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g')
  for (const m of xml.matchAll(re)) {
    if (!attr || attr.test(m[1] ?? '')) return decodeXml(m[2])
  }
  return null
}

// ---------- 楽天ブックス ----------

interface Hit {
  isbn13: string | null
  title: string
  titleKana: string | null
  author: string
  authorKana: string | null
  publisher: string | null
  publishedYear: number | null
  format: string | null
  coverUrl: string | null
  source: 'rakuten' | 'ndl'
}

async function rakuten(params: Record<string, string>): Promise<Hit[] | null> {
  const appId = Deno.env.get('RAKUTEN_APP_ID')
  const accessKey = Deno.env.get('RAKUTEN_ACCESS_KEY')
  if (!appId || !accessKey) return null
  const url = new URL(RAKUTEN_ENDPOINT)
  url.searchParams.set('applicationId', appId)
  url.searchParams.set('accessKey', accessKey)
  url.searchParams.set('format', 'json')
  url.searchParams.set('formatVersion', '2')
  url.searchParams.set('hits', '30')
  url.searchParams.set('outOfStockFlag', '1')
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const headers: Record<string, string> = { Accept: 'application/json' }
  const referer = Deno.env.get('RAKUTEN_REFERER')
  if (referer) {
    headers.Referer = referer
    headers.Origin = new URL(referer).origin
  }
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) })
  if (res.status === 429) throw new Error('rakuten busy')
  if (!res.ok) {
    console.error('rakuten', res.status, (await res.text()).slice(0, 300))
    return null
  }
  const body = await res.json()
  const items: Record<string, unknown>[] = (body.Items ?? body.items ?? []).map((x: Record<string, unknown>) =>
    (x.Item as Record<string, unknown>) ?? x,
  )
  return items.map((it) => ({
    isbn13: toIsbn13(String(it.isbn ?? '')),
    title: String(it.title ?? '').trim(),
    titleKana: (it.titleKana as string) || null,
    author: String(it.author ?? '').replace(/\/+/g, '、').trim(),
    authorKana: (it.authorKana as string)?.replace(/\/+/g, ' ') || null,
    publisher: (it.publisherName as string) || null,
    publishedYear: yearOf(it.salesDate as string),
    format: RAKUTEN_SIZE[String(it.size ?? '')] ?? null,
    coverUrl: ((it.largeImageUrl as string) || (it.mediumImageUrl as string) || '').replace(/\?_ex=\d+x\d+$/, '') || null,
    source: 'rakuten' as const,
  })).filter((h) => h.title)
}

// ---------- NDLサーチ ----------

async function ndlSearch(params: Record<string, string>): Promise<{ hits: Hit[]; extents: Map<string, string> }> {
  const url = new URL(NDL_OPENSEARCH)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  url.searchParams.set('cnt', '30')
  url.searchParams.set('mediatype', 'books')
  const res = await fetch(url, { headers: { Accept: 'application/rss+xml' }, signal: AbortSignal.timeout(8000) })
  const extents = new Map<string, string>()
  if (!res.ok) return { hits: [], extents }
  const xml = await res.text()
  const hits: Hit[] = []
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1]
    const isbn13 = toIsbn13(tag(item, 'dc:identifier', /ISBN/i))
    const extent = tag(item, 'dc:extent')
    if (isbn13 && extent) extents.set(isbn13, extent)
    const title = tag(item, 'dc:title') ?? tag(item, 'title')
    if (!title) continue
    hits.push({
      isbn13,
      title,
      titleKana: tag(item, 'dcndl:titleTranscription'),
      author: (tag(item, 'author') ?? tag(item, 'dc:creator') ?? '').replace(/\s*著$/, '').replace(/,\s*/g, '、'),
      authorKana: tag(item, 'dcndl:creatorTranscription'),
      publisher: tag(item, 'dc:publisher'),
      publishedYear: yearOf(tag(item, 'dcterms:issued') ?? tag(item, 'dc:date')),
      format: null,
      coverUrl: isbn13 ? `https://ndlsearch.ndl.go.jp/thumbnail/${isbn13}.jpg` : null,
      source: 'ndl',
    })
  }
  return { hits, extents }
}

// ---------- 処理 ----------

async function search(q: string): Promise<Hit[]> {
  const isbn = toIsbn13(q)
  if (isbn) {
    const r = await rakuten({ isbn }).catch(() => null)
    if (r?.length) return r
    return (await ndlSearch({ isbn })).hits
  }
  let r = await rakuten({ title: q, sort: 'standard' }).catch(() => null)
  if (r && r.length < 3) {
    const byAuthor = await rakuten({ author: q, sort: 'standard' }).catch(() => null)
    if (byAuthor?.length) r = [...r, ...byAuthor]
  }
  if (r?.length) return dedupe(r)
  return dedupe((await ndlSearch({ any: q })).hits)
}

function dedupe(hits: Hit[]): Hit[] {
  const seen = new Set<string>()
  return hits.filter((h) => {
    const k = h.isbn13 ?? `${h.title}|${h.author}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

async function coverColor(coverUrl: string | null, isbn13: string): Promise<string | null> {
  const candidates = [coverUrl, `https://ndlsearch.ndl.go.jp/thumbnail/${isbn13}.jpg`].filter(Boolean) as string[]
  for (const c of candidates) {
    let u: URL
    try {
      u = new URL(c)
    } catch {
      continue
    }
    if (u.protocol !== 'https:' || !COVER_HOSTS.includes(u.hostname)) continue
    try {
      const res = await fetch(u, { signal: AbortSignal.timeout(6000) })
      if (!res.ok) continue
      const buf = new Uint8Array(await res.arrayBuffer())
      if (buf.length > 3_000_000 || buf[0] !== 0xff || buf[1] !== 0xd8) continue
      const img = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 64 })
      const color = dominantColor(img.data)
      if (color) return color
    } catch {
      /* 次の候補へ */
    }
  }
  return null
}

async function detail(isbn13: string, cover: string | null) {
  const [ndl, color] = await Promise.all([
    ndlSearch({ isbn: isbn13 }).catch(() => ({ hits: [], extents: new Map<string, string>() })),
    coverColor(cover, isbn13),
  ])
  const extent = ndl.extents.get(isbn13) ?? null
  return {
    pages: parseNdlPages(extent),
    heightMm: parseNdlSize(extent),
    spineColor: color,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'GET') return json(req, { error: 'method' }, 405)
  const url = new URL(req.url)
  try {
    const isbnParam = url.searchParams.get('isbn')
    if (url.searchParams.get('detail') === '1' && isbnParam) {
      const isbn13 = toIsbn13(isbnParam)
      if (!isbn13) return json(req, { error: 'isbn' }, 400)
      const cover = url.searchParams.get('cover')
      const d = await cached(`d:${isbn13}:${cover ?? ''}`, () => detail(isbn13, cover))
      return json(req, { detail: d }, 200, 86400)
    }
    const q = (url.searchParams.get('q') ?? isbnParam ?? '').trim().slice(0, 100)
    if (!q) return json(req, { items: [] })
    const items = await cached(`q:${q}`, () => search(q))
    return json(req, { items }, 200, 3600)
  } catch (e) {
    console.error(e)
    return json(req, { error: 'search failed' }, 502)
  }
})

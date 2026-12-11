import { SUPABASE_ANON_KEY, SUPABASE_URL, SEARCH_ENABLED } from '../config'
import type { BookInput } from '../db/repo'

export interface SearchHit extends BookInput {
  isbn13: string | null
  source: 'rakuten' | 'ndl' | 'google'
}

async function call(params: Record<string, string>, signal?: AbortSignal) {
  const url = new URL(`${SUPABASE_URL}/functions/v1/book-search`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${SUPABASE_ANON_KEY}`, apikey: SUPABASE_ANON_KEY },
    signal,
  })
  if (!res.ok) throw new Error(`検索できませんでした (${res.status})`)
  return res.json()
}

/** 書名・著者名・ISBNで探す (楽天ブックス → だめならNDLサーチ) */
export async function searchBooks(q: string, signal?: AbortSignal): Promise<SearchHit[]> {
  if (!SEARCH_ENABLED) return []
  const json = await call({ q }, signal)
  return (json.items ?? []) as SearchHit[]
}

/** 選んだ本のページ数・大きさ・背表紙の色を補う */
export async function bookDetail(isbn13: string, coverUrl?: string | null): Promise<Partial<BookInput>> {
  if (!SEARCH_ENABLED) return {}
  const params: Record<string, string> = { isbn: isbn13, detail: '1' }
  if (coverUrl) params.cover = coverUrl
  const json = await call(params)
  return (json.detail ?? {}) as Partial<BookInput>
}

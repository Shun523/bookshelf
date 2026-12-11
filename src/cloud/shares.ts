import { getSupabase } from './supabase'
import type { Book, Review, ShelfEntry, ShelfItem } from '../types'

export interface ShareRow {
  id: string
  slug: string
  include_reviews: boolean
  created_at: string
  revoked_at: string | null
}

export interface SavedShareRow {
  share_id: string
  slug: string
  display_name: string
  revoked: boolean
}

async function sb() {
  const c = await getSupabase()
  if (!c) throw new Error('クラウドの設定がありません')
  return c
}

/** 推測されにくい10文字のリンク名 */
export function makeSlug(len = 10): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789'
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

export async function listShares(): Promise<ShareRow[]> {
  const c = await sb()
  const { data, error } = await c.from('shares').select('id, slug, include_reviews, created_at, revoked_at').order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function createShare(includeReviews: boolean): Promise<ShareRow> {
  const c = await sb()
  const { data: u } = await c.auth.getUser()
  if (!u.user) throw new Error('ログインが必要です')
  const { data, error } = await c
    .from('shares')
    .insert({ user_id: u.user.id, slug: makeSlug(), include_reviews: includeReviews })
    .select()
    .single()
  if (error) throw error
  return data as ShareRow
}

export async function revokeShare(id: string) {
  const c = await sb()
  const { error } = await c.from('shares').update({ revoked_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

export async function saveDisplayName(name: string) {
  const c = await getSupabase()
  if (!c) return
  const { data: u } = await c.auth.getUser()
  if (!u.user) return
  await c.from('profiles').upsert({ user_id: u.user.id, display_name: name })
}

export async function listSavedShares(): Promise<SavedShareRow[]> {
  const c = await sb()
  const { data, error } = await c.rpc('my_saved_shares')
  if (error) throw error
  return (data as SavedShareRow[]) ?? []
}

export async function forgetSavedShare(shareId: string) {
  const c = await sb()
  const { error } = await c.from('saved_shares').delete().eq('share_id', shareId)
  if (error) throw error
}

export async function rememberShare(slug: string) {
  const c = await sb()
  const { error } = await c.rpc('save_share', { p_slug: slug })
  if (error) throw error
}

export interface SharedShelf {
  ownerName: string
  includeReviews: boolean
  isMine: boolean
  isSaved: boolean
  entries: ShelfEntry[]
}

/** 共有リンクの本棚を読む。止めたリンク・ないリンクは null */
export async function getSharedShelf(slug: string): Promise<SharedShelf | null> {
  const c = await sb()
  const { data, error } = await c.rpc('get_shared_shelf', { p_slug: slug })
  if (error) throw error
  if (!data) return null
  const d = data as {
    owner_name: string
    include_reviews: boolean
    is_mine: boolean
    is_saved: boolean
    items: Record<string, unknown>[]
  }
  const entries: ShelfEntry[] = (d.items ?? []).map((r) => {
    const book: Book = {
      id: r.book_id as string,
      isbn13: (r.isbn13 as string) ?? null,
      title: r.title as string,
      author: (r.author as string) ?? '',
      authorKana: (r.author_kana as string) ?? null,
      publisher: (r.publisher as string) ?? null,
      publishedYear: (r.published_year as number) ?? null,
      pages: (r.pages as number) ?? null,
      heightMm: (r.height_mm as number) ?? null,
      format: (r.format as string) ?? null,
      coverUrl: (r.cover_url as string) ?? null,
      spineColor: (r.spine_color as string) ?? null,
      source: 'manual',
      updatedAt: 0,
    }
    const item: ShelfItem = {
      id: r.item_id as string,
      bookId: book.id,
      status: r.status as ShelfItem['status'],
      shelvedAt: Number(r.shelved_at),
      finishedOn: (r.finished_on as string) ?? null,
      rating: Number(r.rating ?? 0),
      override: (r.override as ShelfItem['override']) ?? null,
      createdAt: 0,
      updatedAt: 0,
      deletedAt: null,
    }
    const review: Review | undefined =
      typeof r.review_body === 'string'
        ? {
            id: item.id,
            shelfItemId: item.id,
            bookId: book.id,
            body: r.review_body,
            hasSpoiler: false,
            visibility: 'private',
            writtenOn: (r.written_on as string) ?? null,
            updatedAt: 0,
            deletedAt: null,
          }
        : undefined
    return { item, book, review }
  })
  return { ownerName: d.owner_name, includeReviews: d.include_reviews, isMine: d.is_mine, isSaved: d.is_saved, entries }
}

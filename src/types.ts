export type Status = 'reading' | 'read' | 'tsundoku'
export type SortMode = 'shelved' | 'finished' | 'author' | 'color'
export type Visibility = 'private' | 'public'
export type BookSource = 'rakuten' | 'ndl' | 'google' | 'manual'

export const STATUSES: Status[] = ['reading', 'read', 'tsundoku']
export const STATUS_LABEL: Record<Status, string> = {
  reading: '読んでる',
  read: '読んだ',
  tsundoku: '積読',
}
export const SORT_LABEL: Record<SortMode, string> = {
  shelved: '追加した順',
  finished: '読み終えた順',
  author: '著者順',
  color: '背表紙の色順',
}

/** 書誌。ISBNのある本は id = "isbn:" + isbn13 で、全員で1行を共有する */
export interface Book {
  id: string
  isbn13: string | null
  title: string
  titleKana?: string | null
  author: string
  authorKana?: string | null
  publisher?: string | null
  publishedYear?: number | null
  pages?: number | null
  heightMm?: number | null
  format?: string | null
  coverUrl?: string | null
  spineColor?: string | null
  source: BookSource
  updatedAt: number
}

/** 書誌のうち、利用者が「書誌を直す」で上書きできる項目 */
export type BiblioFields = Pick<
  Book,
  'title' | 'titleKana' | 'author' | 'authorKana' | 'publisher' | 'publishedYear' | 'pages' | 'heightMm' | 'format' | 'spineColor'
>

/** 自分の棚に入れた本1冊ごとの記録 */
export interface ShelfItem {
  id: string
  bookId: string
  status: Status
  /** その段に入った日時 (ms)。状態を変えると上書き */
  shelvedAt: number
  /** 読み終えた日 YYYY-MM-DD */
  finishedOn: string | null
  rating: number
  /** 共有の書誌行を直したときの自分だけの上書き */
  override?: Partial<BiblioFields> | null
  createdAt: number
  updatedAt: number
  deletedAt: number | null
}

/** 感想。棚の記録1つに1件 (id は shelfItemId と同じ) */
export interface Review {
  id: string
  shelfItemId: string
  bookId: string
  body: string
  hasSpoiler: boolean
  visibility: Visibility
  /** 書いた日 YYYY-MM-DD */
  writtenOn: string | null
  updatedAt: number
  deletedAt: number | null
}

/** 画面に出すときに使う、書誌と棚の記録を合わせたもの */
export interface ShelfEntry {
  item: ShelfItem
  book: Book
  review?: Review
}

/** 他人の公開感想 (サーバーから受け取る形) */
export interface OtherReview {
  reviewId: string
  displayName: string
  rating: number
  finishedOn: string | null
  body: string
  hasSpoiler: boolean
  updatedAt: string
  fromSavedShare: boolean
}

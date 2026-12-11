import type { Book } from '../types'

const STRIP = /[\s　・･\-‐‑–—―:：;；,，、。.．!！?？'"“”‘’「」『』()（）\[\]［］【】〈〉《》〔〕/／]/g

/** カタカナをひらがなに */
export function kataToHira(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
}

/** 書名・著者名を比べるための正規化 (全角半角・大小・空白・記号をそろえる) */
export function normalizeText(s: string | null | undefined): string {
  if (!s) return ''
  return kataToHira(s.normalize('NFKC').toLowerCase()).replace(STRIP, '')
}

/** 同じ本かどうかを決める鍵。ISBN-13 があればそれ、なければ書名＋著者名 */
export function matchKey(book: Pick<Book, 'isbn13' | 'title' | 'author'>): string {
  if (book.isbn13) return `isbn:${book.isbn13}`
  return `t:${normalizeText(book.title)}|${normalizeText(book.author)}`
}

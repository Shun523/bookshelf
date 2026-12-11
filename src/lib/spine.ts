import type { Book } from '../types'
import { textColorOn } from './color'

/** 判型ごとの高さ (mm) */
export const FORMAT_HEIGHT: Record<string, number> = {
  文庫: 148,
  新書: 173,
  四六判: 188,
  単行本: 188,
  B6判: 182,
  A5判: 210,
  B5判: 257,
  A4判: 297,
  コミック: 176,
  全集: 210,
  事典: 257,
  図鑑: 257,
  絵本: 260,
  ムック: 280,
}

export const FORMATS = ['文庫', '新書', '四六判', 'B6判', 'A5判', 'B5判', 'A4判', 'コミック'] as const

/** 楽天ブックスの size コード → 判型 */
export const RAKUTEN_SIZE: Record<string, string> = {
  '1': '単行本', '2': '文庫', '3': '新書', '4': '全集', '5': '事典',
  '6': '図鑑', '7': '絵本', '9': 'コミック', '10': 'ムック',
  単行本: '単行本', 文庫: '文庫', 新書: '新書', 'コミック': 'コミック',
}

export const DEFAULT_PAGES = 240
export const DEFAULT_HEIGHT = 188

export function heightMm(book: Pick<Book, 'heightMm' | 'format'>): number {
  if (book.heightMm && book.heightMm > 50 && book.heightMm < 500) return book.heightMm
  if (book.format && FORMAT_HEIGHT[book.format]) return FORMAT_HEIGHT[book.format]
  return DEFAULT_HEIGHT
}

/** 厚み = ページ数 ÷ 2 × 0.085mm ＋ 表紙分1.2mm (不明なら240ページ) */
export function thicknessMm(pages: number | null | undefined): number {
  const p = pages && pages > 0 ? pages : DEFAULT_PAGES
  return (p / 2) * 0.085 + 1.2
}

/** 奥行き (表紙の幅)。判型の縦横比から決める */
export function depthMm(h: number): number {
  return Math.round(h * 0.69)
}

/** 画面幅から「1mmを何ピクセルで描くか」を1つ決める */
export function pxPerMm(viewportWidth: number): number {
  if (viewportWidth < 600) return 0.82
  return Math.min(1.12, Math.max(0.86, viewportWidth / 1350))
}

/** 本の文字列から決まる小さな数 (色や模様を本ごとに固定するため) */
export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 布装の色。書名から決まる */
export const CLOTH_COLORS = [
  '#7a1f24', '#8c2f1b', '#a0522d', '#b5862a', '#6b6a2a', '#2f5a3a',
  '#1f4a4a', '#22395e', '#2c2c54', '#4b2a5a', '#5e2340', '#3d2b1f',
  '#56473a', '#2b2b2b', '#7b6b4f', '#40523d',
]

export function clothColor(title: string): string {
  return CLOTH_COLORS[hashString(title || '無題') % CLOTH_COLORS.length]
}

export type SpinePattern = 'foil-band' | 'top-band' | 'title-rule'
const PATTERNS: SpinePattern[] = ['foil-band', 'top-band', 'title-rule']

export function spinePattern(key: string): SpinePattern {
  return PATTERNS[hashString(key + '#pattern') % 3]
}

/** 出版社のマークの型 (丸・菱・角・盾) */
export function publisherMark(publisher: string | null | undefined): 'circle' | 'diamond' | 'square' | 'shield' | null {
  if (!publisher) return null
  return (['circle', 'diamond', 'square', 'shield'] as const)[hashString(publisher) % 4]
}

export interface SpineLook {
  heightMm: number
  thicknessMm: number
  depthMm: number
  color: string
  text: string
  pattern: SpinePattern
  mark: ReturnType<typeof publisherMark>
}

export function spineLook(book: Book): SpineLook {
  const h = heightMm(book)
  const color = book.spineColor || clothColor(book.title)
  return {
    heightMm: h,
    thicknessMm: thicknessMm(book.pages),
    depthMm: depthMm(h),
    color,
    text: textColorOn(color),
    pattern: spinePattern(book.id),
    mark: publisherMark(book.publisher),
  }
}

/** NDLの「大きさ」(例: "15cm", "21 cm", "19×26cm") から高さmmを取る */
export function parseNdlSize(extent: string | null | undefined): number | null {
  if (!extent) return null
  const s = extent.normalize('NFKC')
  const m = /(\d+(?:\.\d+)?)\s*(?:[x×]\s*(\d+(?:\.\d+)?))?\s*cm/i.exec(s)
  if (!m) return null
  return Math.round(Number(m[1]) * 10)
}

/** NDLの「ページ数」(例: "302p", "xii, 245p", "302ページ") からページ数を取る */
export function parseNdlPages(extent: string | null | undefined): number | null {
  if (!extent) return null
  const s = extent.normalize('NFKC')
  const m = /(\d+)\s*(?:p\b|ページ|頁)/i.exec(s)
  return m ? Number(m[1]) : null
}

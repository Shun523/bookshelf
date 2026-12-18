// 革に金の箔押しをした古書の表紙を画像にする (1冊ごとに1回だけ描いて使い回す)
import type { Book } from '../types'
import type { SpineLook } from './spine'
import { ART_H, ART_W, COVER_FONT, canDraw, drawCoverColor } from './coverArt'

type CoverBook = Pick<Book, 'title' | 'author' | 'coverUrl'>

const cache = new Map<string, string | null>()
const pending = new Map<string, Promise<string | null>>()

/** 表紙の文字に使う書体を読み込む (間に合わなければ代わりの明朝で描く) */
async function loadFont(text: string) {
  try {
    await Promise.race([
      Promise.all([document.fonts.load(`800 40px ${COVER_FONT}`, text), document.fonts.load(`600 28px ${COVER_FONT}`, text)]),
      new Promise((r) => setTimeout(r, 2500)),
    ])
  } catch {
    /* noop */
  }
}

/** 表紙画像は CORS で読めたときだけ額に入れる (読めないと canvas が書き出せなくなるため) */
function loadPlate(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url || !/^https:\/\//.test(url)) return Promise.resolve(null)
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const t = setTimeout(() => resolve(null), 4000)
    img.onload = () => {
      clearTimeout(t)
      resolve(img.naturalWidth > 0 ? img : null)
    }
    img.onerror = () => {
      clearTimeout(t)
      resolve(null)
    }
    img.src = url
  })
}

function toUrl(c: HTMLCanvasElement): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      c.toBlob((b) => resolve(b ? URL.createObjectURL(b) : null), 'image/webp', 0.9)
    } catch {
      resolve(null)
    }
  })
}

function keyOf(book: CoverBook, look: SpineLook) {
  return [book.title, book.author ?? '', book.coverUrl ?? '', look.color].join('|')
}

export function peekCoverArt(book: CoverBook, look: SpineLook) {
  return cache.get(keyOf(book, look))
}

export function coverArt(book: CoverBook, look: SpineLook): Promise<string | null> {
  if (!canDraw()) return Promise.resolve(null)
  const key = keyOf(book, look)
  if (cache.has(key)) return Promise.resolve(cache.get(key)!)
  let p = pending.get(key)
  if (!p) {
    p = (async () => {
      await loadFont(book.title + (book.author ?? ''))
      const plate = await loadPlate(book.coverUrl)
      let url: string | null = null
      try {
        url = await toUrl(drawCoverColor({ book, look, plate }, ART_W, ART_H))
      } catch {
        url = null
      }
      cache.set(key, url)
      pending.delete(key)
      return url
    })()
    pending.set(key, p)
  }
  return p
}

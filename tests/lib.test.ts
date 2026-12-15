import { describe, it, expect } from 'vitest'
import { toIsbn13, isValidIsbn13, isbn10to13, looksLikeIsbn, cleanIsbn } from '../src/lib/isbn'
import { matchKey, normalizeText, kataToHira } from '../src/lib/normalize'
import { colorSortKey, textColorOn, hexToRgb, dominantColor } from '../src/lib/color'
import { heightMm, thicknessMm, parseNdlSize, parseNdlPages, clothColor, CLOTH_COLORS } from '../src/lib/spine'
import { packRows } from '../src/lib/rows'
import { sortEntries } from '../src/lib/sort'
import { incomingWins } from '../src/sync/merge'
import type { Book, ShelfEntry, ShelfItem } from '../src/types'

describe('ISBN', () => {
  it('10桁を13桁にする', () => {
    expect(isbn10to13('4101010013')).toBe('9784101010014')
    expect(toIsbn13('4-10-101001-3')).toBe('9784101010014')
  })
  it('チェックディジットを確かめる', () => {
    expect(isValidIsbn13('9784101010014')).toBe(true)
    expect(isValidIsbn13('9784101010015')).toBe(false)
    expect(toIsbn13('1234')).toBeNull()
  })
  it('ハイフンや全角を取り除く', () => {
    expect(cleanIsbn('978-4-10-101001-4')).toBe('9784101010014')
    expect(looksLikeIsbn('978-4-10-101001-4')).toBe(true)
    expect(looksLikeIsbn('こころ')).toBe(false)
  })
})

describe('同じ本の見分け', () => {
  it('ISBNがあればISBNで', () => {
    expect(matchKey({ isbn13: '9784101010014', title: 'こころ', author: '夏目漱石' })).toBe('isbn:9784101010014')
  })
  it('ISBNがなければ書名と著者を揃えて', () => {
    const a = matchKey({ isbn13: null, title: 'ココロ', author: '夏目 漱石' })
    const b = matchKey({ isbn13: null, title: 'ｺｺﾛ', author: '夏目漱石' })
    expect(a).toBe(b)
    expect(kataToHira('カタカナ')).toBe('かたかな')
    expect(normalizeText('Ａ Ｂ！')).toBe('ab')
  })
})

describe('色', () => {
  it('赤 → 青 → 黒 の順', () => {
    const red = colorSortKey('#b02020'), blue = colorSortKey('#2040b0'), black = colorSortKey('#111111'), white = colorSortKey('#f5f5f5')
    expect(red).toBeLessThan(blue)
    expect(blue).toBeLessThan(white)
    expect(white).toBeLessThan(black)
  })
  it('明るい背には暗い字', () => {
    expect(textColorOn('#f0e0c0')).toBe('#1f150c')
    expect(textColorOn('#202020')).toBe('#f6ecd8')
    expect(hexToRgb('#ff8000')).toEqual([255, 128, 0])
  })
  it('画像の主な色を取る', () => {
    const px = new Uint8ClampedArray(4 * 100)
    for (let i = 0; i < 100; i++) px.set(i < 70 ? [200, 30, 30, 255] : [255, 255, 255, 255], i * 4)
    const c = dominantColor(px, 1)!
    const [r, g] = hexToRgb(c)!
    expect(r).toBeGreaterThan(150)
    expect(g).toBeLessThan(80)
  })
})

describe('背表紙の寸法', () => {
  it('判型から高さ', () => {
    expect(heightMm({ heightMm: null, format: '文庫' })).toBe(148)
    expect(heightMm({ heightMm: 200, format: '文庫' })).toBe(200)
  })
  it('ページ数から厚み', () => {
    expect(thicknessMm(400)).toBeGreaterThan(thicknessMm(100))
    expect(thicknessMm(null)).toBe(thicknessMm(240))
  })
  it('国立国会図書館の形態を読む', () => {
    expect(parseNdlSize('302p ; 15cm')).toBe(150)
    expect(parseNdlPages('302p ; 15cm')).toBe(302)
  })
  it('書名から布の色を決める (毎回同じ)', () => {
    expect(clothColor('こころ')).toBe(clothColor('こころ'))
    expect(CLOTH_COLORS).toContain(clothColor('坊っちゃん'))
  })
})

describe('棚の段に詰める', () => {
  it('幅を超えたら次の段へ', () => {
    const rows = packRows([30, 30, 30, 30], (n) => n, 70, 0)
    expect(rows).toEqual([[30, 30], [30, 30]])
  })
})

describe('同期の勝ち負け', () => {
  it('新しい方を残す', () => {
    expect(incomingWins(undefined, { updatedAt: 1 })).toBe(true)
    expect(incomingWins({ updatedAt: 5 }, { updatedAt: 3 })).toBe(false)
    expect(incomingWins({ updatedAt: 5 }, { updatedAt: 7 })).toBe(true)
  })
})

function entry(id: string, b: Partial<Book>, i: Partial<ShelfItem> = {}): ShelfEntry {
  const book: Book = {
    id: 'b' + id, isbn13: null, title: id, titleKana: null, author: '', authorKana: null, publisher: null,
    publishedYear: null, pages: null, heightMm: null, format: null, coverUrl: null, spineColor: null,
    source: 'manual', updatedAt: 0, ...b,
  }
  const item = {
    id, bookId: book.id, status: 'read', shelvedAt: 0, finishedOn: null, rating: 0, override: null,
    createdAt: 0, updatedAt: 0, deletedAt: null, ...i,
  } as ShelfItem
  return { item, book }
}

describe('並べ替え', () => {
  const list = [
    entry('a', { author: '夏目漱石', authorKana: 'ナツメ ソウセキ', spineColor: '#111111' }, { shelvedAt: 3, finishedOn: '2024-05-01' }),
    entry('b', { author: '芥川龍之介', authorKana: 'アクタガワ リュウノスケ', spineColor: '#b02020' }, { shelvedAt: 1, finishedOn: null }),
    entry('c', { author: '宮沢賢治', authorKana: 'ミヤザワ ケンジ', spineColor: '#2040b0' }, { shelvedAt: 2, finishedOn: '2023-01-01' }),
  ]
  const ids = (m: Parameters<typeof sortEntries>[1]) => sortEntries(list, m).map((e) => e.item.id).join('')
  it('入れた順', () => expect(ids('shelved')).toBe('bca'))
  it('読み終えた順 (日付なしは右端)', () => expect(ids('finished')).toBe('cab'))
  it('著者の五十音順', () => expect(ids('author')).toBe('bac'))
  it('色の順 (黒は右端)', () => expect(ids('color')).toBe('bca'))
})

import { appendDictation } from '../src/lib/speech'
describe('音声入力をつなぐ', () => {
  it('日本語は空白を入れずにつなぐ', () => {
    expect(appendDictation('', ' 一文目。 ')).toBe('一文目。')
    expect(appendDictation('一文目。', '二文目。')).toBe('一文目。二文目。')
    expect(appendDictation('改行\n', '次')).toBe('改行\n次')
    expect(appendDictation('use', 'Python')).toBe('use Python')
    expect(appendDictation('そのまま', '  ')).toBe('そのまま')
  })
})

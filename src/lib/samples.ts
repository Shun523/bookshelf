import type { BookInput } from '../db/repo'
import type { Status } from '../types'

/** 試しに並べる見本 (著作権の切れた名作) */
export const SAMPLE_BOOKS: (BookInput & { status: Status; rating?: number; finishedOn?: string; review?: string })[] = [
  { title: '吾輩は猫である', author: '夏目漱石', authorKana: 'なつめ そうせき', publisher: '見本文庫', format: '文庫', pages: 560, status: 'read', rating: 4, finishedOn: '2026-03-14', review: '猫の目から見た人間たちの理屈っぽさが、いま読んでも可笑しい。' },
  { title: '銀河鉄道の夜', author: '宮沢賢治', authorKana: 'みやざわ けんじ', publisher: '見本文庫', format: '文庫', pages: 180, status: 'read', rating: 5, finishedOn: '2026-05-02' },
  { title: '羅生門・鼻', author: '芥川龍之介', authorKana: 'あくたがわ りゅうのすけ', publisher: '見本文庫', format: '文庫', pages: 140, status: 'read', rating: 3, finishedOn: '2026-07-20' },
  { title: 'こころ', author: '夏目漱石', authorKana: 'なつめ そうせき', publisher: '見本書房', format: '四六判', pages: 380, status: 'read', rating: 5, finishedOn: '2026-09-09' },
  { title: '山月記・李陵', author: '中島敦', authorKana: 'なかじま あつし', publisher: '見本文庫', format: '文庫', pages: 250, status: 'reading' },
  { title: '檸檬', author: '梶井基次郎', authorKana: 'かじい もとじろう', publisher: '見本新書', format: '新書', pages: 200, status: 'reading' },
  { title: '人間失格', author: '太宰治', authorKana: 'だざい おさむ', publisher: '見本文庫', format: '文庫', pages: 170, status: 'tsundoku' },
  { title: '高瀬舟', author: '森鷗外', authorKana: 'もり おうがい', publisher: '見本書房', format: 'A5判', pages: 120, status: 'tsundoku' },
  { title: '草枕', author: '夏目漱石', authorKana: 'なつめ そうせき', publisher: '見本書房', format: '四六判', pages: 240, status: 'tsundoku' },
]

/** 見本の本を棚に並べる。すでにある本は飛ばす */
export async function placeSamples(): Promise<number> {
  const { addToShelf, setRating, saveReview } = await import('../db/repo')
  let added = 0
  for (const s of SAMPLE_BOOKS) {
    const { itemId, existed } = await addToShelf(s, { status: s.status, finishedOn: s.finishedOn ?? undefined })
    if (existed) continue
    added++
    if (s.rating) await setRating(itemId, s.rating)
    if (s.review) await saveReview(itemId, { body: s.review })
    await new Promise((r) => setTimeout(r, 120))
  }
  return added
}

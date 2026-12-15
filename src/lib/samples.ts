import type { BookInput } from '../db/repo'
import type { Status } from '../types'

/** 試しに並べる見本 (著作権の切れた名作) */
interface SampleOutput {
  /** 何日前に読んだか */
  daysAgo: number
  page: number
  section?: string
  body: string
}

export const SAMPLE_BOOKS: (BookInput & { status: Status; rating?: number; finishedOn?: string; review?: string; outputs?: SampleOutput[] })[] = [
  { title: '吾輩は猫である', author: '夏目漱石', authorKana: 'なつめ そうせき', publisher: '見本文庫', format: '文庫', pages: 560, status: 'read', rating: 4, finishedOn: '2026-03-14', review: '猫の目から見た人間たちの理屈っぽさが、いま読んでも可笑しい。' },
  { title: '銀河鉄道の夜', author: '宮沢賢治', authorKana: 'みやざわ けんじ', publisher: '見本文庫', format: '文庫', pages: 180, status: 'read', rating: 5, finishedOn: '2026-05-02' },
  { title: '羅生門・鼻', author: '芥川龍之介', authorKana: 'あくたがわ りゅうのすけ', publisher: '見本文庫', format: '文庫', pages: 140, status: 'read', rating: 3, finishedOn: '2026-07-20' },
  { title: 'こころ', author: '夏目漱石', authorKana: 'なつめ そうせき', publisher: '見本書房', format: '四六判', pages: 380, status: 'read', rating: 5, finishedOn: '2026-09-09' },
  { title: '山月記・李陵', author: '中島敦', authorKana: 'なかじま あつし', publisher: '見本文庫', format: '文庫', pages: 250, status: 'reading', outputs: [
    { daysAgo: 3, page: 12, section: '山月記', body: '李徴は役人の地位を捨てて詩で名を残そうとしたが、思うようにいかず姿を消した。' },
    { daysAgo: 1, page: 24, section: '山月記', body: '虎になった理由を、李徴自身は「臆病な自尊心と尊大な羞恥心」のせいだと語る。' },
  ] },
  { title: '檸檬', author: '梶井基次郎', authorKana: 'かじい もとじろう', publisher: '見本新書', format: '新書', pages: 200, status: 'reading', outputs: [
    { daysAgo: 0, page: 14, body: '重苦しい気分が、レモン一つの色と重さで少し晴れる。気分の変わり方の描写が細かい。' },
  ] },
  { title: '人間失格', author: '太宰治', authorKana: 'だざい おさむ', publisher: '見本文庫', format: '文庫', pages: 170, status: 'tsundoku' },
  { title: '高瀬舟', author: '森鷗外', authorKana: 'もり おうがい', publisher: '見本書房', format: 'A5判', pages: 120, status: 'tsundoku' },
  { title: '草枕', author: '夏目漱石', authorKana: 'なつめ そうせき', publisher: '見本書房', format: '四六判', pages: 240, status: 'paused' },
]

/** 見本の本を棚に並べる。すでにある本は飛ばす */
export async function placeSamples(): Promise<number> {
  const { addToShelf, setRating, saveReview, addOutput } = await import('../db/repo')
  const { todayLocal } = await import('./dates')
  let added = 0
  for (const s of SAMPLE_BOOKS) {
    const { itemId, existed } = await addToShelf(s, { status: s.status, finishedOn: s.finishedOn ?? undefined })
    if (existed) continue
    added++
    if (s.rating) await setRating(itemId, s.rating)
    if (s.review) await saveReview(itemId, { body: s.review })
    for (const o of s.outputs ?? []) {
      const d = new Date()
      d.setDate(d.getDate() - o.daysAgo)
      await addOutput(itemId, { body: o.body, page: o.page, section: o.section ?? null, date: todayLocal(d) })
    }
    await new Promise((r) => setTimeout(r, 120))
  }
  return added
}

// 画面全体をブラウザなしで組み立てて、本を入れる・開く・感想を書く・閉じるを通す
import { describe, it, expect, beforeAll } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { indexedDB, IDBKeyRange } from 'fake-indexeddb'
import { HondanaDB, useDbForTests, useIndexedDbImpl, db } from '../src/db/schema'
import { App } from '../src/App'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(async () => {
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  class RO { constructor(private cb: ResizeObserverCallback) {} observe(el: Element) { this.cb([{ target: el, contentRect: { width: 1100 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver) } unobserve() {} disconnect() {} }
  ;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO
  class IO { constructor(private cb: IntersectionObserverCallback) {} observe(el: Element) { this.cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], this as unknown as IntersectionObserver) } unobserve() {} disconnect() {} takeRecords() { return [] } }
  ;(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = IO
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1100 })
  window.scrollTo = () => {}
  Element.prototype.scrollTo = function () {}
  useIndexedDbImpl(indexedDB, IDBKeyRange)
  const d = new HondanaDB()
  await d.open()
  useDbForTests(d)
})

// act の中ではまとめて描き直すので、短く区切って時間を進める
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 250) await act(() => new Promise((r) => setTimeout(r, 250)))
}
const byText = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(t))

describe('画面', () => {
  it('空の本棚 → 見本を並べる → 開いて感想を書く → 閉じる', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(<App />))
    await wait(800)
    if (!document.body.textContent) console.log('HTML:', host.innerHTML.slice(0, 500))
    expect(document.body.textContent).toContain('まだ本がありません')
    expect(document.body.textContent).toContain('読書中')
    expect(document.body.textContent).toContain('未読')

    await act(async () => byText('見本の本を並べてみる')!.click())
    await wait(2500)
    const spines = document.querySelectorAll('button[aria-label$="を開く"]')
    expect(spines.length).toBe(9)
    expect(document.body.textContent).not.toContain('まだ本がありません')
    // 机に読書中の本が進み具合つきで出る
    expect(document.querySelectorAll('.desk-card')).toHaveLength(2)
    expect(document.body.textContent).toContain('p.24 / 250・10%')
    expect(document.body.textContent).toContain('最近のアウトプット')

    const first = spines[0] as HTMLButtonElement
    await act(async () => first.click())
    await wait(4500)
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    const ta = document.querySelector('textarea[aria-label="感想"]') as HTMLTextAreaElement
    expect(ta).not.toBeNull()
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      set.call(ta, 'とてもよかった')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await wait(1300)
    const reviews = await db.reviews.toArray()
    expect(reviews.some((r) => r.body === 'とてもよかった')).toBe(true)

    await act(async () => (document.querySelector('button[aria-label="閉じる"]') as HTMLButtonElement).click())
    await wait(4500)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  }, 40000)

  it('本を追加の画面で手入力できる', async () => {
    await act(async () => byText('本を追加')!.click())
    await wait(300)
    expect(document.body.textContent).toContain('書名（必須）')
    await act(async () => (document.querySelector('.sheet .x') as HTMLButtonElement).click())
    await wait(300)
  })

  it('記録する → 話して入力 → 残す', async () => {
    // ブラウザの音声認識の代わり
    let live: FakeRec | null = null
    class FakeRec {
      lang = ''; continuous = false; interimResults = false; maxAlternatives = 1
      onresult: ((e: unknown) => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      start() { live = this }
      stop() { this.onend?.() }
      abort() { this.onend?.() }
    }
    ;(window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FakeRec

    const before = await db.outputs.count()
    const logsBefore = await db.logs.count()
    await act(async () => byText('記録する')!.click())
    await wait(500)
    const ta = document.querySelector('textarea[aria-label="要約・気づき"]') as HTMLTextAreaElement
    expect(ta).not.toBeNull()
    expect(document.activeElement).toBe(ta)
    // 最近の読書中の本が選ばれている
    expect(document.querySelector('.book-chips [aria-checked="true"]')).not.toBeNull()

    const mic = document.querySelector('button[aria-label="話して入力する"]') as HTMLButtonElement
    expect(mic).not.toBeNull()
    await act(async () => mic.click())
    expect(live).not.toBeNull()
    expect((live as unknown as FakeRec).lang).toBe('ja-JP')
    await act(async () => {
      live!.onresult!({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: '主人公は' } }] })
    })
    expect(document.body.textContent).toContain('主人公は')
    await act(async () => {
      live!.onresult!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: '主人公は罪を告白しない。' } }] })
    })
    expect(ta.value).toBe('主人公は罪を告白しない。')
    await act(async () => (document.querySelector('button[aria-label="音声入力を止める"]') as HTMLButtonElement).click())

    const pageInput = document.querySelector('input[aria-label="どこまで読んだか（ページ）"]') as HTMLInputElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      set.call(pageInput, '42')
      pageInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => byText('残す')!.click())
    await wait(500)
    expect(await db.outputs.count()).toBe(before + 1)
    const mine = (await db.outputs.toArray()).find((o) => o.body === '主人公は罪を告白しない。')
    expect(mine).toMatchObject({ page: 42 })
    // 今日のログが p.42 まで伸びる
    const todays = (await db.logs.toArray()).filter((l) => l.itemId === mine!.itemId)
    expect(todays.some((l) => l.pageTo === 42)).toBe(true)
    expect(await db.logs.count()).toBeGreaterThanOrEqual(logsBefore)
    expect(document.body.textContent).toContain('記録しました')
    expect(document.querySelector('textarea[aria-label="要約・気づき"]')).toBeNull()
  })

  it('音声認識が使えないブラウザではマイクボタンを出さない', async () => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    await act(async () => byText('記録する')!.click())
    await wait(500)
    expect(document.querySelector('button[aria-label="話して入力する"]')).toBeNull()
    expect(document.body.textContent).toContain('キーボードのマイク')
    // 前回のページが入っている
    expect((document.querySelector('input[aria-label="どこまで読んだか（ページ）"]') as HTMLInputElement).value).toBe('42')
  })

  it('机のカードから開くと、その本のアウトプットが古い順に並ぶ', async () => {
    const card = [...document.querySelectorAll('.desk-open')].find((b) => b.textContent?.includes('山月記')) as HTMLButtonElement
    expect(card).toBeTruthy()
    await act(async () => card.click())
    await wait(6000)
    const text = document.querySelector('.spread')?.textContent ?? ''
    expect(text).toContain('読書の記録')
    expect(text).toContain('読んだ日2日')
    const outs = [...document.querySelectorAll('.tl-out p')].map((p) => p.textContent)
    const a = outs.findIndex((t) => t?.startsWith('李徴は役人'))
    const b = outs.findIndex((t) => t?.startsWith('虎になった'))
    expect(a).toBeGreaterThanOrEqual(0)
    expect(b).toBeGreaterThan(a)

    // 直す
    const fix = [...document.querySelectorAll('.tl-out')].find((li) => li.textContent?.includes('虎になった'))!.querySelector('button') as HTMLButtonElement
    await act(async () => fix.click())
    const ta = document.querySelector('textarea[aria-label="アウトプットを直す"]') as HTMLTextAreaElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      set.call(ta, '虎になったのは、自尊心と羞恥心のせいだと李徴は言う。')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => document.querySelector<HTMLButtonElement>('.tl-out.editing .ink-btn.solid')!.click())
    await wait(300)
    expect((await db.outputs.toArray()).some((o) => o.body === '虎になったのは、自尊心と羞恥心のせいだと李徴は言う。')).toBe(true)

    // 消して、元に戻す
    const fix2 = [...document.querySelectorAll('.tl-out')].find((li) => li.textContent?.includes('李徴は役人'))!.querySelector('button') as HTMLButtonElement
    await act(async () => fix2.click())
    await act(async () => document.querySelector<HTMLButtonElement>('.tl-out.editing .ink-btn.danger')!.click())
    await wait(300)
    expect(document.querySelector('.spread')?.textContent).not.toContain('李徴は役人')
    await act(async () => byText('元に戻す')!.click())
    await wait(300)
    expect(document.querySelector('.spread')?.textContent).toContain('李徴は役人')
  }, 30000)
})

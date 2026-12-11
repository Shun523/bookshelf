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
    expect(document.body.textContent).toContain('読んでる')
    expect(document.body.textContent).toContain('積読')

    await act(async () => byText('見本の本を並べてみる')!.click())
    await wait(2500)
    const spines = document.querySelectorAll('button[aria-label$="を開く"]')
    expect(spines.length).toBe(9)
    expect(document.body.textContent).not.toContain('まだ本がありません')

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
    await act(async () => (document.querySelector('button[aria-label="本を追加"]') as HTMLButtonElement).click())
    await wait(300)
    expect(document.body.textContent).toContain('書名（必須）')
  })
})

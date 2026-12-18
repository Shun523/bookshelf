import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { countOutputs, recentOutputs } from '../db/repo'
import { effectiveBook } from '../lib/effective'
import { primeKeyboard } from '../lib/keyboard'
import { useUi } from '../store/ui'
import { THEMES, currentTheme } from '../theme'
import type { ShelfEntry } from '../types'

const WEEK = ['日', '月', '火', '水', '木', '金', '土']
/** 題名は2行に組む (大きな字を画面の片側に収めるため) */
const LINES = ['わたしの', '本棚']

/**
 * アニメ調テーマの最初の一画面: 背景動画の上に大きな題名、最後の記録、数字、記録するボタン。
 * 下へ進むと本棚が浮かび上がってくる。
 */
export function Hero({ entries }: { entries: ShelfEntry[] }) {
  const theme = currentTheme()
  const info = THEMES[theme]
  const openRecord = useUi((s) => s.openRecord)
  const setPanel = useUi((s) => s.setPanel)
  const openBook = useUi((s) => s.openBook)
  const last = useLiveQuery(() => recentOutputs(1), [])?.[0]
  const outputs = useLiveQuery(() => countOutputs(), []) ?? 0
  const actions = useRef<HTMLDivElement>(null)

  const counts = useMemo(() => {
    const c = { reading: 0, read: 0 }
    for (const e of entries) if (e.item.status === 'reading' || e.item.status === 'read') c[e.item.status]++
    return c
  }, [entries])
  const lastEntry = last ? entries.find((e) => e.item.id === last.itemId) : undefined
  const lastBook = lastEntry ? effectiveBook(lastEntry) : null

  // 題名の下のボタンが見えているあいだは、右下の「記録する」をしまう
  useEffect(() => {
    const el = actions.current
    const root = document.documentElement
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => root.classList.toggle('hero-in', e.isIntersecting), { threshold: 0.2 })
    io.observe(el)
    return () => {
      io.disconnect()
      root.classList.remove('hero-in')
    }
  }, [])

  useReveal(entries.length)

  const now = new Date()
  const date = `${now.getMonth() + 1}月${now.getDate()}日 ${WEEK[now.getDay()]}曜日`
  const title = 'わたしの本棚'

  return (
    <section className="hero" aria-label="わたしの本棚">
      <p className="hero-eyebrow in-down" style={d(150)}>
        <span className="hero-chip">{info.label}</span>
        <span>{date}</span>
      </p>
      <h1 className="hero-title" aria-label={title}>
        {LINES.map((line, li) => (
          <span key={li} className="hero-line" aria-hidden="true">
            {[...line].map((ch, i) => (
              <span key={i} className="hero-char" style={d(300 + li * 260 + i * 80)}>
                {ch}
              </span>
            ))}
          </span>
        ))}
      </h1>
      {last && lastBook ? (
        <button type="button" className="hero-quote in-fade" style={d(950)} onClick={() => openBook(last.itemId, false, 'records')}>
          <span className="hero-quote-body">「{last.body}」</span>
          <span className="hero-quote-src">
            {lastBook.title}
            {last.page != null && ` p.${last.page}`}
          </span>
        </button>
      ) : (
        <p className="hero-lead in-fade" style={d(950)}>
          {info.tagline}
        </p>
      )}
      <div className="hero-actions in-fade" style={d(1100)} ref={actions}>
        <button
          type="button"
          className="hero-primary"
          onClick={() => {
            primeKeyboard()
            openRecord()
          }}
        >
          <MicIcon />
          記録する
        </button>
        <button type="button" className="hero-secondary glass" onClick={() => setPanel('add')}>
          {entries.length ? '本を追加' : '1冊目を入れる'}
        </button>
      </div>
      {entries.length > 0 && (
        <dl className="hero-stats">
          <Stat label="読書中" value={counts.reading} unit="冊" delay={1250} />
          <Stat label="読了" value={counts.read} unit="冊" delay={1350} />
          <Stat label="アウトプット" value={outputs} unit="件" delay={1450} />
        </dl>
      )}
      <a className="hero-cue in-fade" style={d(1600)} href="#shelves">
        <span>本棚へ</span>
        <i aria-hidden="true" />
      </a>
    </section>
  )
}

function Stat({ label, value, unit, delay }: { label: string; value: number; unit: string; delay: number }) {
  return (
    <div className="hero-stat glass in-fade" style={d(delay)}>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        {unit}
      </dd>
    </div>
  )
}

const d = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

/** 棚や机が画面に入ったときに、ぼかしから浮かび上がらせる (動きを減らす設定なら何もしない) */
function useReveal(key: number) {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const root = document.documentElement
    root.classList.add('reveal-on')
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in')
            io.unobserve(e.target)
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    )
    document.querySelectorAll('.bookcase .shelf, .bookcase .desk, .bookcase .welcome').forEach((el) => {
      if (!el.classList.contains('is-in')) io.observe(el)
    })
    // 何かで動かなかったときも、必ず見えるようにする
    const t = setTimeout(() => document.querySelectorAll('.bookcase .shelf, .bookcase .desk, .bookcase .welcome').forEach((el) => el.classList.add('is-in')), 4000)
    return () => {
      io.disconnect()
      clearTimeout(t)
    }
  }, [key])
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

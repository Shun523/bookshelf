import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { THEMES, currentTheme, type ThemeName } from '../theme'
import { usePrefersReducedMotion } from '../hooks'

/** 決まった種から並べる (描くたびに位置が変わらないように) */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const v = (o: Record<string, string | number>) => o as CSSProperties

/**
 * 本棚の後ろの景色と、記録したときの演出。テーマが classic のときは何も描かない。
 * 景色は全画面の背景動画。動画が読めないとき (通信が遅い、読み込みを止められている) は、
 * 下に敷いた CSS の絵がそのまま見える。
 */
export function ThemeScene() {
  const [theme] = useState<ThemeName>(() => currentTheme())
  if (theme === 'classic') return null
  return (
    <>
      <div className={`scene scene-${theme}`} aria-hidden="true">
        <div className="scene-paint" />
        {THEMES[theme].video && <SceneVideo src={THEMES[theme].video!} />}
        <div className="scene-scrim" />
        <div className="scene-grain" />
      </div>
      <ScrollDepth />
      <RecordBurst theme={theme} />
    </>
  )
}

/** 背景動画: 音なしで繰り返し、読めたら少し寄った位置から落ち着く。画面の外や「動きを減らす」では止める */
function SceneVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const reduced = usePrefersReducedMotion()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.muted = true
    const onReady = () => setReady(true)
    el.addEventListener('loadeddata', onReady)
    if (el.readyState >= 2) setReady(true)
    if (reduced) el.pause()
    else void el.play?.()?.catch(() => {})
    const onVis = () => (document.hidden ? el.pause() : !reduced && void el.play?.()?.catch(() => {}))
    document.addEventListener('visibilitychange', onVis)
    return () => {
      el.removeEventListener('loadeddata', onReady)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [reduced])
  return (
    <video
      ref={ref}
      className={`scene-video${ready ? ' is-ready' : ''}`}
      src={src}
      autoPlay={!reduced}
      muted
      loop
      playsInline
      preload="auto"
      tabIndex={-1}
    />
  )
}

/** 下へ読み進めるほど景色を少し暗くし、棚の文字を読みやすくする (--depth: 0〜1) */
function ScrollDepth() {
  useEffect(() => {
    const root = document.documentElement
    let raf = 0
    const on = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const d = Math.min(1, Math.max(0, scrollY / Math.max(1, innerHeight * 0.75)))
        root.style.setProperty('--depth', d.toFixed(3))
      })
    }
    on()
    addEventListener('scroll', on, { passive: true })
    addEventListener('resize', on)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('scroll', on)
      removeEventListener('resize', on)
      root.style.removeProperty('--depth')
    }
  }, [])
  return null
}

/** 記録したときの演出: 光の輪が広がり、「記録しました」の文字がぼかしから現れて消える */
function RecordBurst({ theme }: { theme: ThemeName }) {
  const reduced = usePrefersReducedMotion()
  const [n, setN] = useState(0)
  useEffect(() => {
    const on = () => setN((k) => k + 1)
    window.addEventListener('hondana:recorded', on)
    return () => window.removeEventListener('hondana:recorded', on)
  }, [])
  useEffect(() => {
    if (!n) return
    const t = setTimeout(() => setN(0), 1800)
    return () => clearTimeout(t)
  }, [n])
  const bits = useMemo(() => {
    const r = seeded(n + 11)
    return Array.from({ length: 16 }, (_, i) => ({ a: (i / 16) * 360 + r() * 14, r: 120 + r() * 160, k: 0.5 + r() * 0.9, d: r() * 120 }))
  }, [n])
  if (!n || reduced) return null
  return (
    <div key={n} className={`burst burst-${theme}`} aria-hidden="true">
      <div className="burst-ring" />
      <div className="burst-ring r2" />
      <p className="burst-word">記録しました</p>
      {bits.map((b, i) => (
        <span key={i} className="burst-bit" style={v({ '--a': `${b.a}deg`, '--r': `${b.r}px`, '--k': b.k, animationDelay: `${b.d}ms` })} />
      ))}
    </div>
  )
}

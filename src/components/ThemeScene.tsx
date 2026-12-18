import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { currentTheme, type ThemeName } from '../theme'
import { usePrefersReducedMotion } from '../hooks'

/** 決まった種から並べる (描くたびに星の位置が変わらないように) */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

type Dot = { x: number; y: number; s: number; d: number; t: number }

function dots(n: number, seed: number): Dot[] {
  const r = seeded(seed)
  return Array.from({ length: n }, () => ({ x: r() * 100, y: r() * 100, s: r(), d: r() * 10, t: 6 + r() * 10 }))
}

const v = (o: Record<string, string | number>) => o as CSSProperties

/** 本棚の後ろの景色と、記録したときの演出。テーマが classic のときは何も描かない */
export function ThemeScene() {
  const [theme] = useState<ThemeName>(() => currentTheme())
  if (theme === 'classic') return null
  return (
    <>
      <div className={`scene scene-${theme}`} aria-hidden="true">
        {theme === 'library' && <LibrarySky />}
        {theme === 'cel' && <CelBack />}
        {theme === 'starry' && <StarrySky />}
      </div>
      <RecordBurst theme={theme} />
    </>
  )
}

function LibrarySky() {
  const motes = useMemo(() => dots(26, 7), [])
  return (
    <>
      <div className="lib-cloud c1" />
      <div className="lib-cloud c2" />
      <div className="lib-cloud c3" />
      <div className="lib-beams">
        <i />
        <i />
        <i />
      </div>
      {motes.map((m, i) => (
        <span
          key={i}
          className="lib-mote"
          style={v({ left: `${m.x}%`, top: `${20 + m.y * 0.8}%`, '--s': 2 + m.s * 3, animationDelay: `${-m.d}s`, animationDuration: `${m.t + 6}s` })}
        />
      ))}
    </>
  )
}

function CelBack() {
  return (
    <>
      <div className="cel-tone" />
      <div className="cel-rays" />
    </>
  )
}

function StarrySky() {
  const stars = useMemo(() => dots(90, 42), [])
  return (
    <>
      <div className="star-nebula" />
      {stars.map((s, i) => (
        <span
          key={i}
          className={`star${s.s > 0.86 ? ' big' : ''}`}
          style={v({ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${-s.d}s`, animationDuration: `${2.5 + s.t / 4}s` })}
        />
      ))}
      <span className="shooting" />
      <span className="shooting s2" />
    </>
  )
}

/** 記録したときの演出: 図書室は光の粒、セル画は集中線、星空はきらめきと魔法陣 */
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
    const t = setTimeout(() => setN(0), 1600)
    return () => clearTimeout(t)
  }, [n])
  const bits = useMemo(() => dots(14, n + 3), [n])
  if (!n || reduced) return null
  return (
    <div key={n} className={`burst burst-${theme}`} aria-hidden="true">
      {theme === 'cel' && (
        <>
          <div className="burst-lines" />
          <div className="burst-star" />
        </>
      )}
      {theme === 'starry' && <div className="burst-circle" />}
      {theme === 'library' && <div className="burst-glow" />}
      {bits.map((b, i) => (
        <span
          key={i}
          className="burst-bit"
          style={v({ '--a': `${(i / bits.length) * 360 + b.d * 8}deg`, '--r': `${90 + b.s * 140}px`, '--k': 0.6 + b.s * 0.8, animationDelay: `${b.x * 2}ms` })}
        />
      ))}
    </div>
  )
}

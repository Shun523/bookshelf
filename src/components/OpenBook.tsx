import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import type { OtherReview, ShelfEntry } from '../types'
import { effectiveBook } from '../lib/effective'
import { spineLook } from '../lib/spine'
import { matchKey } from '../lib/normalize'
import { SpineFace } from './Spine'
import { CoverFace } from './Cover'
import { EndPage, EndpaperPage, OtherReviewPage, ReviewPage } from './Pages'
import type { OthersApi } from '../api/others'
import { useUi } from '../store/ui'

type Phase = 'in' | 'cover' | 'opening' | 'open' | 'closing' | 'out'

interface Props {
  entry: ShelfEntry
  readOnly: boolean
  hideReview?: boolean
  fresh: boolean
  reduced: boolean
  others: OthersApi | null
  onClosed: () => void
  onEdit: () => void
  onRemove: () => void
}

type PageSpec =
  | { kind: 'endpaper' }
  | { kind: 'review' }
  | { kind: 'other'; review: OtherReview }
  | { kind: 'end' }
  | { kind: 'blank' }

function useWindowSize() {
  const [s, setS] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = () => setS({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return s
}

const EASE = [0.32, 0.72, 0.24, 1] as const

export function OpenBook({ entry, readOnly, hideReview, fresh, reduced, others, onClosed, onEdit, onRemove }: Props) {
  const book = effectiveBook(entry)
  const look = spineLook(book)
  const { w: vw, h: vh } = useWindowSize()
  const mobile = vw < 720
  const id = entry.item.id

  // ---- 大きさ ----
  const ratio = look.depthMm / look.heightMm
  let pageH: number, pageW: number
  if (mobile) {
    pageW = Math.min(vw * 0.46, (vh * 0.6) * ratio)
    pageH = pageW / ratio
  } else {
    pageH = Math.min(vh * 0.84, 660)
    pageW = pageH * ratio
    if (pageW * 2 > vw * 0.94) {
      pageW = vw * 0.47
      pageH = pageW / ratio
    }
  }
  const thick = Math.max(10, (look.thicknessMm * pageH) / look.heightMm)

  // ---- 棚の位置から/への変形 ----
  const fromShelf = useCallback(() => {
    const el = document.querySelector(`[data-book-id="${CSS.escape(id)}"]`)
    const r = el?.getBoundingClientRect()
    if (!r || r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) {
      return { x: 0, y: window.innerHeight * 0.3, scale: 0.3, rotateY: 90, z: 0, opacity: 0 }
    }
    const scale = r.height / pageH
    return {
      x: r.left + r.width / 2 - window.innerWidth / 2,
      y: r.top + r.height / 2 - window.innerHeight / 2,
      scale,
      rotateY: 90,
      z: -(pageW / 2) * scale,
      opacity: 1,
    }
  }, [id, pageH, pageW])

  const [phase, setPhase] = useState<Phase>(reduced ? 'open' : 'in')
  const [initial] = useState(() => (reduced ? null : fromShelf()))
  const [outTarget, setOutTarget] = useState<ReturnType<typeof fromShelf> | null>(null)

  useEffect(() => {
    if (phase !== 'cover') return
    const t = setTimeout(() => setPhase('opening'), 200)
    return () => clearTimeout(t)
  }, [phase])

  const [fadingOut, setFadingOut] = useState(false)
  const close = useCallback(() => {
    if (reduced) {
      setFadingOut(true)
      setTimeout(onClosed, 220)
      return
    }
    if (phase === 'open') setPhase('closing')
  }, [phase, reduced, onClosed])

  // ---- 他人の感想 ----
  const [othersCount, setOthersCount] = useState(0)
  const [otherReviews, setOtherReviews] = useState<OtherReview[] | null>(null)
  const key = matchKey(book)
  useEffect(() => {
    if (!others || readOnly) return
    let alive = true
    others.count(key).then((n) => alive && setOthersCount(n)).catch(() => {})
    return () => {
      alive = false
    }
  }, [others, key, readOnly])

  const otherPages: PageSpec[] = useMemo(() => {
    if (!otherReviews) return []
    const p: PageSpec[] = otherReviews.map((r) => ({ kind: 'other', review: r }))
    if (p.length % 2 === 0) p.push({ kind: 'blank' })
    p.push({ kind: 'end' })
    return p
  }, [otherReviews])
  const spreadCount = 1 + otherPages.length / 2

  const spreadPages = (k: number): [PageSpec, PageSpec] =>
    k === 0 ? [{ kind: 'endpaper' }, { kind: 'review' }] : [otherPages[2 * (k - 1)], otherPages[2 * (k - 1) + 1]]

  const [spread, setSpread] = useState(0)
  const [flip, setFlip] = useState<{ dir: 'fwd' | 'back'; to: number } | null>(null)
  const angle = useMotionValue(0)
  const flipping = useRef(false)

  const flipTo = useCallback(
    async (target: number, dur = 0.65) => {
      if (flipping.current || target === spread || target < 0 || target >= spreadCount) return
      flipping.current = true
      const dir = target > spread ? 'fwd' : 'back'
      setFlip({ dir, to: target })
      angle.set(0)
      if (!reduced) await animate(angle, dir === 'fwd' ? -180 : 180, { duration: dur, ease: [0.35, 0.1, 0.25, 1] })
      setSpread(target)
      setFlip(null)
      angle.set(0)
      flipping.current = false
    },
    [spread, spreadCount, angle, reduced],
  )

  const backToMine = useCallback(async () => {
    // めくった分を逆にめくって戻す
    let k = spread
    while (k > 0) {
      flipping.current = false
      await new Promise<void>((resolve) => {
        const dir = 'back'
        flipping.current = true
        setFlip({ dir, to: k - 1 })
        angle.set(0)
        const done = () => {
          setSpread(k - 1)
          setFlip(null)
          angle.set(0)
          flipping.current = false
          resolve()
        }
        if (reduced) done()
        else void animate(angle, 180, { duration: 0.32, ease: [0.35, 0.1, 0.25, 1] }).then(done)
      })
      k--
    }
  }, [spread, angle, reduced])

  const openOthers = useCallback(async () => {
    if (!others) return
    let list = otherReviews
    if (!list) {
      try {
        list = await others.list(key)
      } catch {
        list = []
      }
      setOtherReviews(list)
    }
    if (list.length) {
      if (mobile) {
        requestAnimationFrame(() => pagerRef.current?.scrollTo({ left: pagerRef.current.clientWidth, behavior: reduced ? 'auto' : 'smooth' }))
      } else {
        // 状態を反映してからめくる
        setTimeout(() => void flipToRef.current(1), 30)
      }
    }
  }, [others, otherReviews, key, mobile, reduced])
  const flipToRef = useRef(flipTo)
  flipToRef.current = flipTo

  const showToast = useUi((s) => s.showToast)
  const onMute = useCallback(
    async (r: OtherReview) => {
      if (!others) return
      await others.mute(r.reviewId)
      setOtherReviews((l) => l?.filter((x) => x.reviewId !== r.reviewId && x.displayName !== r.displayName) ?? null)
      showToast({ message: 'この人の感想を表示しないようにしました' })
    },
    [others, showToast],
  )
  const onReport = useCallback(
    async (r: OtherReview) => {
      if (!others) return
      await others.report(r.reviewId, 'inappropriate')
      showToast({ message: '報告しました。確認します' })
    },
    [others, showToast],
  )

  // ---- キー操作 ----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (useUi.getState().editId) return
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'TEXTAREA' || tag === 'INPUT') return
      if (phase === 'open' && !mobile) {
        if (e.key === 'ArrowRight' && spread < spreadCount - 1) void flipTo(spread + 1)
        if (e.key === 'ArrowLeft' && spread > 0) void flipTo(spread - 1)
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [close, phase, mobile, spread, spreadCount, flipTo])

  // ---- ページを描く ----
  const renderPage = (spec: PageSpec | undefined, interactive: boolean): ReactNode => {
    if (!spec) return null
    switch (spec.kind) {
      case 'endpaper':
        return (
          <EndpaperPage
            entry={entry}
            book={book}
            interactive={interactive}
            readOnly={readOnly}
            hideReview={hideReview}
            onEdit={onEdit}
            onRemove={onRemove}
          />
        )
      case 'review':
        return (
          <ReviewPage
            entry={entry}
            book={book}
            interactive={interactive}
            readOnly={readOnly}
            hideReview={hideReview}
            othersCount={othersCount}
            onOthers={others && !readOnly ? () => void openOthers() : undefined}
            autoFocus={fresh}
          />
        )
      case 'other':
        return <OtherReviewPage review={spec.review} onMute={interactive ? onMute : undefined} onReport={interactive ? onReport : undefined} />
      case 'end':
        return <EndPage onBack={interactive ? () => (mobile ? pagerRef.current?.scrollTo({ left: 0, behavior: 'smooth' }) : void backToMine()) : undefined} />
      case 'blank':
        return null
    }
  }
  const pageClass = (spec: PageSpec | undefined, side: 'left' | 'right') =>
    `page ${side}${spec?.kind === 'endpaper' ? ' endpaper' : ''}${spec?.kind === 'end' ? ' back-cover-inside' : ''}`

  // ---- 3D の本 (動いている間だけ) ----
  const show3d = phase !== 'open'
  const boxAnimate =
    phase === 'in' || phase === 'cover'
      ? { x: 0, y: 0, scale: 1, rotateY: 0, z: 0, opacity: 1 }
      : phase === 'opening'
        ? { x: pageW / 2, y: 0, scale: 1, rotateY: 0, z: -thick / 2, opacity: 1 }
        : phase === 'open'
          ? { x: pageW / 2, y: 0, scale: 1, rotateY: 0, z: -thick / 2, opacity: 1 }
          : phase === 'closing'
            ? { x: 0, y: 0, scale: 1, rotateY: 0, z: 0, opacity: 1 }
            : (outTarget ?? { opacity: 0 })
  const coverAngle = phase === 'opening' || phase === 'open' ? -180 : 0

  const onBoxDone = () => {
    if (phase === 'in') setPhase('cover')
    else if (phase === 'out') onClosed()
  }
  const onLeafDone = () => {
    if (phase === 'opening') setPhase('open')
    else if (phase === 'closing') {
      setOutTarget(fromShelf())
      setPhase('out')
    }
  }
  const backdropVisible = phase !== 'out' && !fadingOut

  // 動きの終わりが届かないとき (裏のタブで止められたなど) でも先へ進める
  const advance = useRef({ onBoxDone, onLeafDone })
  advance.current = { onBoxDone, onLeafDone }
  useEffect(() => {
    if (phase === 'open' || phase === 'cover') return
    const t = setTimeout(
      () => (phase === 'in' || phase === 'out' ? advance.current.onBoxDone() : advance.current.onLeafDone()),
      1600,
    )
    return () => clearTimeout(t)
  }, [phase])

  // ---- スマホ ----
  const pagerRef = useRef<HTMLDivElement>(null)
  const [pagerIdx, setPagerIdx] = useState(0)
  const mobilePages: PageSpec[] = otherReviews?.length
    ? [{ kind: 'review' }, ...otherPages.filter((p) => p.kind !== 'blank')]
    : [{ kind: 'review' }, { kind: 'endpaper' }]
  const dragY = useRef<{ y: number; id: number } | null>(null)
  const sheetY = useMotionValue(0)

  const [curL, curR] = spreadPages(spread)
  const nextIdx = flip?.to ?? spread
  const [nxL, nxR] = spreadPages(nextIdx)

  const leafShade = useTransform(angle, [-180, -90, 0, 90, 180], [0, 0.3, 0, 0.3, 0])

  // 角をつまんでめくる
  const grab = useRef<{ x: number; dir: 'fwd' | 'back'; p: number } | null>(null)
  const onGrabDown = (dir: 'fwd' | 'back') => (e: React.PointerEvent) => {
    if (flipping.current) return
    const target = dir === 'fwd' ? spread + 1 : spread - 1
    if (target < 0 || target >= spreadCount) return
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    flipping.current = true
    grab.current = { x: e.clientX, dir, p: 0 }
    setFlip({ dir, to: target })
    angle.set(0)
  }
  const onGrabMove = (e: React.PointerEvent) => {
    const g = grab.current
    if (!g) return
    const dx = g.dir === 'fwd' ? g.x - e.clientX : e.clientX - g.x
    g.p = Math.max(0, Math.min(1, dx / (pageW * 1.5)))
    angle.set((g.dir === 'fwd' ? -180 : 180) * g.p)
  }
  const onGrabUp = async () => {
    const g = grab.current
    if (!g) return
    grab.current = null
    const done = g.p > 0.3
    const end = done ? (g.dir === 'fwd' ? -180 : 180) : 0
    await animate(angle, end, { duration: 0.35, ease: 'easeOut' })
    if (done && flip) setSpread(flip.to)
    setFlip(null)
    angle.set(0)
    flipping.current = false
  }

  return (
    <div className="overlay" data-phase={phase} role="dialog" aria-modal="true" aria-label={`${book.title}を開いています`}>
      <motion.div
        className="backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: backdropVisible ? 1 : 0 }}
        transition={{ duration: phase === 'out' ? 0.45 : 0.35 }}
        onClick={close}
      />
      <button type="button" className="close-x" onClick={close} aria-label="閉じる">
        ×
      </button>
      <div className="stage" onClick={(e) => e.target === e.currentTarget && close()}>
        {show3d && initial && (
          <motion.div
            className="box3d"
            style={{ width: pageW, height: pageH, left: `calc(50% - ${pageW / 2}px)`, top: `calc(50% - ${pageH / 2}px)`, pointerEvents: 'none' }}
            initial={phase === 'closing' ? { x: pageW / 2, z: -thick / 2 } : initial}
            animate={boxAnimate}
            transition={{ duration: phase === 'out' ? 0.5 : phase === 'in' ? 0.5 : 0.7, ease: EASE }}
            onAnimationComplete={onBoxDone}
          >
            {/* 背表紙 (左の面) */}
            <div className="face" style={{ width: thick, height: pageH, left: (pageW - thick) / 2, transform: `rotateY(-90deg) translateZ(${pageW / 2}px)` }}>
              <SpineFace book={book} look={look} width={thick} height={pageH} />
            </div>
            {/* 小口 (右の面) */}
            <div className="face pages-edge" style={{ width: thick - 2, height: pageH - 6, left: (pageW - thick) / 2 + 1, top: 3, transform: `rotateY(90deg) translateZ(${pageW / 2 - 2}px)` }} />
            {/* 天 */}
            <div className="face pages-edge-v" style={{ width: pageW - 4, height: thick - 2, top: (pageH - thick) / 2 + 1, transform: `rotateX(90deg) translateZ(${pageH / 2 - 2}px)` }} />
            {/* 裏表紙 */}
            <div className="face" style={{ inset: 0, background: look.color, transform: `rotateY(180deg) translateZ(${thick / 2}px)`, borderRadius: 4 }} />
            {/* 右ページ (表紙の下) */}
            <div className={pageClass({ kind: 'review' }, 'right')} style={{ position: 'absolute', inset: 0, transform: `translateZ(${thick / 2 - 1}px)` }}>
              {renderPage({ kind: 'review' }, false)}
            </div>
            {/* 表紙 (左の綴じ目を軸にめくれる) */}
            <motion.div
              className="box3d"
              style={{ inset: 0, transformOrigin: '0% 50%', z: thick / 2 }}
              initial={{ rotateY: phase === 'closing' ? -180 : 0 }}
              animate={{ rotateY: coverAngle }}
              transition={{ duration: phase === 'closing' ? 0.45 : 0.7, ease: [0.45, 0.05, 0.25, 1] }}
              onAnimationComplete={onLeafDone}
            >
              <CoverFace book={book} look={look} />
              <div className={`face ${pageClass({ kind: 'endpaper' }, 'left')}`} style={{ inset: 0, transform: 'rotateY(180deg)' }}>
                {renderPage({ kind: 'endpaper' }, false)}
              </div>
            </motion.div>
          </motion.div>
        )}

        {phase === 'open' && !mobile && (
          <motion.div
            className="spread"
            style={{ width: pageW * 2, height: pageH }}
            initial={reduced ? { opacity: 0 } : false}
            animate={{ opacity: fadingOut ? 0 : 1 }}
            transition={{ duration: 0.2 }}
          >
            <div className={pageClass(flip?.dir === 'back' ? nxL : curL, 'left')} style={{ width: pageW, height: pageH }}>
              {renderPage(flip?.dir === 'back' ? nxL : curL, !flip)}
              {spread > 0 && !flip && (
                <button type="button" className="pager-btn" style={{ left: 12 }} onClick={() => void flipTo(spread - 1)}>
                  ← 前へ
                </button>
              )}
              {spread > 0 && <div className="corner-grab left" onPointerDown={onGrabDown('back')} onPointerMove={onGrabMove} onPointerUp={onGrabUp} onPointerCancel={onGrabUp} />}
            </div>
            <div className={pageClass(flip?.dir === 'fwd' ? nxR : curR, 'right')} style={{ width: pageW, height: pageH }}>
              {renderPage(flip?.dir === 'fwd' ? nxR : curR, !flip)}
              {spread > 0 && spread < spreadCount - 1 && !flip && (
                <button type="button" className="pager-btn" style={{ right: 12 }} onClick={() => void flipTo(spread + 1)}>
                  次へ →
                </button>
              )}
              {spread < spreadCount - 1 && (
                <div className="corner-grab" onPointerDown={onGrabDown('fwd')} onPointerMove={onGrabMove} onPointerUp={onGrabUp} onPointerCancel={onGrabUp} />
              )}
            </div>
            {flip && (
              <motion.div
                className="leaf"
                style={{
                  left: flip.dir === 'fwd' ? pageW : 0,
                  width: pageW,
                  height: pageH,
                  rotateY: angle,
                  transformPerspective: 2000,
                  transformOrigin: flip.dir === 'fwd' ? '0% 50%' : '100% 50%',
                }}
              >
                <div className={`face ${pageClass(flip.dir === 'fwd' ? curR : curL, flip.dir === 'fwd' ? 'right' : 'left')}`}>
                  {renderPage(flip.dir === 'fwd' ? curR : curL, false)}
                  <motion.div className="leaf-shade" style={{ opacity: leafShade, background: 'linear-gradient(90deg, rgba(0,0,0,.5), rgba(0,0,0,.1))' }} />
                </div>
                <div className={`face back ${pageClass(flip.dir === 'fwd' ? nxL : nxR, flip.dir === 'fwd' ? 'left' : 'right')}`}>
                  {renderPage(flip.dir === 'fwd' ? nxL : nxR, false)}
                  <motion.div className="leaf-shade" style={{ opacity: leafShade, background: 'linear-gradient(270deg, rgba(0,0,0,.5), rgba(0,0,0,.1))' }} />
                </div>
              </motion.div>
            )}
          </motion.div>
        )}

        {phase === 'open' && mobile && (
          <motion.div
            className="mobile-sheet"
            initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
            animate={{ opacity: fadingOut ? 0 : 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            style={{ y: sheetY }}
          >
            <div
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 40, zIndex: 5, touchAction: 'none' }}
              onPointerDown={(e) => {
                dragY.current = { y: e.clientY, id: e.pointerId }
                ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                if (!dragY.current) return
                sheetY.set(Math.max(0, e.clientY - dragY.current.y))
              }}
              onPointerUp={() => {
                const d = sheetY.get()
                dragY.current = null
                if (d > 90) close()
                else void animate(sheetY, 0, { duration: 0.2 })
              }}
              onPointerCancel={() => {
                dragY.current = null
                void animate(sheetY, 0, { duration: 0.2 })
              }}
            >
              <div className="swipe-handle" />
            </div>
            <div
              ref={pagerRef}
              className="mobile-pager"
              onScroll={(e) => {
                const el = e.currentTarget
                setPagerIdx(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))
              }}
            >
              {mobilePages.map((p, i) => (
                <div key={i} className={pageClass(p, p.kind === 'endpaper' ? 'left' : 'right')} style={{ paddingTop: 14 }}>
                  {renderPage(p, true)}
                </div>
              ))}
            </div>
            <div className="dots">
              {mobilePages.map((_, i) => (
                <i key={i} className={i === pagerIdx ? 'on' : ''} />
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </div>
  )
}

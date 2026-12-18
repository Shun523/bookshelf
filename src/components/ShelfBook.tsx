import { memo, useState } from 'react'
import { motion } from 'motion/react'
import type { ShelfEntry } from '../types'
import { spineLook, depthMm } from '../lib/spine'
import { effectiveBook } from '../lib/effective'
import { SpineFace } from './Spine'
import { Book3D } from './Book3D'
import { currentTheme } from '../theme'
import { STATUS_LABEL } from '../types'

interface Props {
  entry: ShelfEntry
  ppm: number
  hidden: boolean
  /** その日最初に開いたときの「立ち上がる」動きの遅れ (秒)。null なら動かない */
  introDelay: number | null
  justAdded: boolean
  removing: boolean
  reduced: boolean
  onOpen: (id: string) => void
}

/** アニメ調のテーマでは、本屋の面陳のように表紙を正面に向けて並べる */
export const FACE_OUT = currentTheme() !== 'classic'

export function bookWidth(entry: ShelfEntry, ppm: number) {
  const look = spineLook(effectiveBook(entry))
  if (FACE_OUT) return Math.round(depthMm(look.heightMm) * ppm * 0.88)
  return Math.max(9, Math.round(look.thicknessMm * ppm))
}

export const ShelfBook = memo(function ShelfBook({ entry, ppm, hidden, introDelay, justAdded, removing, reduced, onOpen }: Props) {
  const book = effectiveBook(entry)
  const look = spineLook(book)
  const w = bookWidth(entry, ppm)
  const h = Math.round(look.heightMm * ppm)
  const [pressing, setPressing] = useState(false)

  let initial: Record<string, number> | false = false
  if (introDelay !== null) initial = reduced ? { opacity: 0 } : { rotateX: -88, opacity: 0 }
  else if (justAdded) initial = reduced ? { opacity: 0 } : { y: -h * 0.6, opacity: 0 }

  const animate = removing
    ? reduced
      ? { opacity: 0 }
      : { y: 16, scale: 1.18, opacity: 0, transition: { duration: 0.4, ease: 'easeIn' as const } }
    : { rotateX: 0, y: 0, opacity: 1, scale: 1 }

  return (
    <motion.div
      layout={reduced ? false : 'position'}
      layoutId={reduced ? undefined : `book-${entry.item.id}`}
      className={`book${FACE_OUT ? ' face-out' : ''}${hidden ? ' hidden' : ''}${pressing ? ' pressing' : ''}`}
      data-book-id={entry.item.id}
      data-face={FACE_OUT ? 'cover' : undefined}
      style={{ width: w, height: h, zIndex: removing ? 5 : undefined, transformPerspective: 600 }}
      initial={initial}
      animate={animate}
      transition={{
        layout: { duration: 0.55, ease: [0.3, 0.7, 0.2, 1] },
        default: { duration: introDelay !== null ? 0.35 : 0.4, delay: introDelay ?? 0, ease: [0.25, 0.8, 0.3, 1] },
      }}
    >
      {FACE_OUT ? (
        <div className="book-inner">
          <Book3D book={book} look={look} width={w} height={h} />
          {entry.item.status === 'reading' && !!book.pages && !!entry.currentPage && (
            <div className="cover-progress" aria-hidden="true">
              <i style={{ width: `${Math.min(100, Math.round((entry.currentPage / book.pages) * 100))}%` }} />
            </div>
          )}
        </div>
      ) : (
        <div className="book-inner">
          <div className="book-top" />
          <SpineFace book={book} look={look} width={w} height={h} status={entry.item.status} />
          {entry.item.status === 'reading' && <div className="ribbon" />}
          {entry.item.status === 'paused' && <div className="ribbon paused" />}
        </div>
      )}
      <button
        className="hit"
        aria-label={`${book.title}${book.author ? '、' + book.author : ''}（${STATUS_LABEL[entry.item.status]}）を開く`}
        title={book.title}
        onClick={() => onOpen(entry.item.id)}
        onPointerDown={(e) => e.pointerType !== 'mouse' && setPressing(true)}
        onPointerUp={() => setPressing(false)}
        onPointerCancel={() => setPressing(false)}
        onPointerLeave={() => setPressing(false)}
      />
    </motion.div>
  )
})

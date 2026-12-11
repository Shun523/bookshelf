import type { CSSProperties } from 'react'
import type { Book, Status } from '../types'
import type { SpineLook } from '../lib/spine'
import { shade } from '../lib/color'

interface Props {
  book: Book
  look: SpineLook
  width: number
  height: number
  status?: Status
}

/** 背表紙の面 (棚でも、開くときの立体の側面でも使う) */
export function SpineFace({ book, look, width, height, status }: Props) {
  const fs = Math.max(7, Math.min(15, width * 0.6))
  const showAuthor = width >= 11 && height > 120
  const style: CSSProperties = { background: look.color, color: look.text }
  const markSize = Math.max(4, Math.min(9, width * 0.45))
  const mutedGold = look.text === '#1f150c' ? '#5a4218' : '#e8c977'
  return (
    <div className="spine" style={style}>
      {look.pattern === 'top-band' && <div className="top-band" style={{ background: shade(look.color, -0.35) }} />}
      {look.pattern === 'foil-band' && (
        <>
          <div className="foil" style={{ top: '6%' }} />
          <div className="foil" style={{ top: 'calc(6% + 4px)', height: 1 }} />
          <div className="foil" style={{ bottom: '9%' }} />
        </>
      )}
      {look.pattern === 'title-rule' && width >= 12 && (
        <>
          <div className="title-rule" style={{ left: '14%' }} />
          <div className="title-rule" style={{ right: '14%' }} />
        </>
      )}
      <div className="spine-text" style={{ fontSize: fs, top: look.pattern === 'top-band' ? '12%' : '10%' }}>
        <span className="spine-title">{book.title}</span>
        {showAuthor && book.author && (
          <span className="spine-author" style={{ fontSize: Math.max(7, fs * 0.72) }}>
            {book.author}
          </span>
        )}
      </div>
      {look.mark && width >= 8 && (
        <div
          className={`pub-mark ${look.mark}`}
          style={{ width: markSize, height: markSize, background: mutedGold, opacity: 0.85 }}
          title={book.publisher ?? undefined}
        />
      )}
      {status === 'tsundoku' && <div className="obi" style={{ ['--obi' as string]: obiColor(book.id) }} />}
      <div className="spine-texture" />
      <div className="spine-shade" />
    </div>
  )
}

const OBI = ['#efe6cf', '#f2d24a', '#e9e2d0', '#d9483b', '#f0efe9', '#7fb3c8']
function obiColor(id: string) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return OBI[h % OBI.length]
}

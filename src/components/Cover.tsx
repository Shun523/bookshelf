import { useState } from 'react'
import type { Book } from '../types'
import type { SpineLook } from '../lib/spine'

/** 表紙。画像がない本は、背表紙と同じ色の布装に書名と著者を箔押し風に入れる */
export function CoverFace({ book, look }: { book: Book; look: SpineLook }) {
  const [broken, setBroken] = useState(false)
  const showImg = !!book.coverUrl && !broken && /^https:\/\//.test(book.coverUrl)
  return (
    <div className="face cover-face" style={{ background: look.color }}>
      {showImg ? (
        <img className="cover-img" src={book.coverUrl!} alt="" onError={() => setBroken(true)} draggable={false} />
      ) : (
        <div className="cloth-cover">
          <div className="frame foil-text" />
          <div className="ct foil-text">{book.title}</div>
          {book.author && <div className="ca foil-text">{book.author}</div>}
        </div>
      )}
      <div className="spine-texture" />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(90deg, rgba(0,0,0,.35) 0, rgba(255,255,255,.12) 3%, transparent 7%), linear-gradient(135deg, rgba(255,255,255,.14), transparent 40%, rgba(0,0,0,.2))',
          pointerEvents: 'none',
        }}
      />
    </div>
  )
}

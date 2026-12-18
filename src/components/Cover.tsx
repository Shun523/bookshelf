import { useEffect, useState } from 'react'
import type { Book } from '../types'
import type { SpineLook } from '../lib/spine'
import { coverArt, peekCoverArt } from '../lib/coverImage'
import { currentTheme } from '../theme'

const ORNATE = currentTheme() !== 'classic'

/** アニメ調のテーマでは、革に金の箔押しをした古書の表紙の絵を描いて使う */
export function useOrnate(book: Book, look: SpineLook) {
  const [url, setUrl] = useState<string | null | undefined>(() => (ORNATE ? peekCoverArt(book, look) : null))
  useEffect(() => {
    if (!ORNATE) return
    let alive = true
    coverArt(book, look).then((u) => alive && setUrl(u))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.title, book.author, book.coverUrl, look.color])
  return url
}

/** 表紙。画像がない本は、背表紙と同じ色の布装に書名と著者を箔押し風に入れる */
export function CoverFace({ book, look }: { book: Book; look: SpineLook }) {
  const [broken, setBroken] = useState(false)
  const ornate = useOrnate(book, look)
  if (ornate) {
    return (
      <div className="face cover-face ornate" style={{ background: look.color }}>
        <img className="cover-img" src={ornate} alt="" draggable={false} />
      </div>
    )
  }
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

import { useEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { BookForm } from './BookForm'
import { BarcodeScanner } from './BarcodeScanner'
import { addToShelf, type BookInput } from '../db/repo'
import { bookDetail, searchBooks, type SearchHit } from '../api/search'
import { SEARCH_ENABLED } from '../config'
import { clothColor } from '../lib/spine'
import { textColorOn } from '../lib/color'
import type { Status } from '../types'

interface Props {
  onClose: () => void
  onAdded: (itemId: string, existed: boolean) => void
}

export function AddBookPanel({ onClose, onAdded }: Props) {
  const [mode, setMode] = useState<'search' | 'manual' | 'scan'>(SEARCH_ENABLED ? 'search' : 'manual')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [prefill, setPrefill] = useState<Partial<BookInput>>({})
  const abort = useRef<AbortController | null>(null)

  const run = async (query: string) => {
    if (!query.trim()) return
    abort.current?.abort()
    const ac = new AbortController()
    abort.current = ac
    setBusy(true)
    setErr('')
    try {
      setHits(await searchBooks(query.trim(), ac.signal))
    } catch (e) {
      if (!ac.signal.aborted) setErr(e instanceof Error ? e.message : '検索できませんでした')
    } finally {
      if (!ac.signal.aborted) setBusy(false)
    }
  }
  useEffect(() => () => abort.current?.abort(), [])

  const pick = async (h: SearchHit) => {
    setBusy(true)
    let input: BookInput = { ...h }
    if (h.isbn13) {
      try {
        input = { ...input, ...stripNull(await bookDetail(h.isbn13, h.coverUrl)) }
      } catch {
        /* 補えなくても追加はできる */
      }
    }
    const res = await addToShelf(input)
    setBusy(false)
    onAdded(res.itemId, res.existed)
  }

  const add = async (v: BookInput & { status?: Status }) => {
    const res = await addToShelf(v, { status: v.status })
    onAdded(res.itemId, res.existed)
  }

  return (
    <Sheet title="本を追加" onClose={onClose}>
      {mode === 'search' && (
        <>
          <form
            className="search-box"
            onSubmit={(e) => {
              e.preventDefault()
              void run(q)
            }}
          >
            <input
              className="paper-input"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="書名・著者名・ISBN"
              aria-label="書名・著者名・ISBN"
              enterKeyHint="search"
            />
            <button type="submit" className="ink-btn solid">
              探す
            </button>
          </form>
          <div className="row-end" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
            <button type="button" className="ink-btn" onClick={() => setMode('scan')}>
              バーコードを読む
            </button>
            <button type="button" className="ink-btn" onClick={() => setMode('manual')}>
              手で入力する
            </button>
          </div>
          {busy && <p className="muted">探しています…</p>}
          {err && <p className="notice">{err}</p>}
          {hits && !busy && hits.length === 0 && (
            <p className="notice">
              見つかりませんでした。
              <button type="button" className="ink-btn" style={{ marginInlineStart: 8 }} onClick={() => { setPrefill({ title: q }); setMode('manual') }}>
                手で入力する
              </button>
            </p>
          )}
          {hits && hits.length > 0 && (
            <ul className="results">
              {hits.map((h, i) => (
                <li key={(h.isbn13 ?? '') + i}>
                  <button type="button" onClick={() => void pick(h)} disabled={busy}>
                    <span className="thumb" style={{ background: h.spineColor ?? clothColor(h.title) }}>
                      {h.coverUrl ? (
                        <img src={h.coverUrl} alt="" loading="lazy" />
                      ) : (
                        <span style={{ color: textColorOn(clothColor(h.title)), fontSize: 9, writingMode: 'vertical-rl', fontFamily: 'var(--font-mincho)' }}>{h.title.slice(0, 10)}</span>
                      )}
                    </span>
                    <span>
                      <span className="rt">{h.title}</span>
                      <br />
                      <span className="ra">
                        {[h.author, h.publisher, h.publishedYear && `${h.publishedYear}年`].filter(Boolean).join('　')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="attribution">
            書誌と表紙: 楽天ブックス書籍検索API（Supported by Rakuten Developers）、国立国会図書館サーチ
          </p>
        </>
      )}
      {mode === 'scan' && (
        <BarcodeScanner
          onIsbn={(isbn) => {
            if (SEARCH_ENABLED) {
              setQ(isbn)
              setMode('search')
              void run(isbn)
            } else {
              setPrefill({ isbn13: isbn })
              setMode('manual')
            }
          }}
          onCancel={() => setMode(SEARCH_ENABLED ? 'search' : 'manual')}
        />
      )}
      {mode === 'manual' && (
        <>
          {!SEARCH_ENABLED && (
            <div className="row-end" style={{ justifyContent: 'flex-start', marginTop: 0, marginBottom: 12 }}>
              <button type="button" className="ink-btn" onClick={() => setMode('scan')}>
                バーコードからISBNを読む
              </button>
            </div>
          )}
          <BookForm
            key={JSON.stringify(prefill)}
            initial={prefill}
            submitLabel="本棚に入れる"
            withStatus
            withIsbn
            onSubmit={(v) => void add(v)}
            onCancel={SEARCH_ENABLED ? () => setMode('search') : onClose}
          />
        </>
      )}
    </Sheet>
  )
}

function stripNull<T extends object>(o: T): Partial<T> {
  const r: Partial<T> = {}
  for (const [k, v] of Object.entries(o)) if (v != null && v !== '') (r as Record<string, unknown>)[k] = v
  return r
}

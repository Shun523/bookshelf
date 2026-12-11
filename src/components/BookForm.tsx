import { useState } from 'react'
import { FORMATS } from '../lib/spine'
import type { BookInput } from '../db/repo'
import type { Status } from '../types'
import { STATUSES, STATUS_LABEL } from '../types'
import { toIsbn13 } from '../lib/isbn'

export interface BookFormValue extends BookInput {
  status?: Status
}

interface Props {
  initial: Partial<BookFormValue>
  submitLabel: string
  withStatus?: boolean
  withIsbn?: boolean
  onSubmit: (v: BookFormValue) => void
  onCancel: () => void
}

const num = (s: string) => {
  const n = Number(s.normalize('NFKC').replace(/[^\d]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : null
}

/** 手で入力する・書誌を直すためのフォーム。書名だけで登録できる */
export function BookForm({ initial, submitLabel, withStatus, withIsbn, onSubmit, onCancel }: Props) {
  const [v, setV] = useState({
    title: initial.title ?? '',
    author: initial.author ?? '',
    authorKana: initial.authorKana ?? '',
    publisher: initial.publisher ?? '',
    publishedYear: initial.publishedYear ? String(initial.publishedYear) : '',
    pages: initial.pages ? String(initial.pages) : '',
    format: initial.format ?? '',
    heightMm: initial.heightMm ? String(initial.heightMm) : '',
    isbn: initial.isbn13 ?? '',
    spineColor: initial.spineColor ?? '',
    status: initial.status ?? ('read' as Status),
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!v.title.trim()) return setError('書名を入れてください')
    let isbn13: string | null = null
    if (withIsbn && v.isbn.trim()) {
      isbn13 = toIsbn13(v.isbn)
      if (!isbn13) return setError('ISBNの数字が正しくありません')
    }
    onSubmit({
      title: v.title.trim(),
      author: v.author.trim(),
      authorKana: v.authorKana.trim() || null,
      publisher: v.publisher.trim() || null,
      publishedYear: num(v.publishedYear),
      pages: num(v.pages),
      format: v.format || null,
      heightMm: num(v.heightMm),
      isbn13,
      spineColor: /^#[0-9a-f]{6}$/i.test(v.spineColor) ? v.spineColor : null,
      status: v.status,
      source: 'manual',
    })
  }

  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <label htmlFor="f-title">書名（必須）</label>
        <input id="f-title" className="paper-input" value={v.title} onChange={set('title')} autoComplete="off" />
        <label htmlFor="f-author">著者</label>
        <input id="f-author" className="paper-input" value={v.author} onChange={set('author')} autoComplete="off" />
        <label htmlFor="f-kana">著者の読み</label>
        <input id="f-kana" className="paper-input" value={v.authorKana} onChange={set('authorKana')} placeholder="なつめ そうせき" autoComplete="off" />
        <label htmlFor="f-pub">出版社</label>
        <input id="f-pub" className="paper-input" value={v.publisher} onChange={set('publisher')} autoComplete="off" />
        <label htmlFor="f-year">刊行年</label>
        <input id="f-year" className="paper-input" value={v.publishedYear} onChange={set('publishedYear')} inputMode="numeric" />
        <label htmlFor="f-pages">ページ数</label>
        <input id="f-pages" className="paper-input" value={v.pages} onChange={set('pages')} inputMode="numeric" />
        <label htmlFor="f-format">判型</label>
        <select id="f-format" className="paper-input" value={v.format} onChange={set('format')}>
          <option value="">わからない（四六判の大きさ）</option>
          {FORMATS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
          {v.format && !FORMATS.includes(v.format as (typeof FORMATS)[number]) && <option value={v.format}>{v.format}</option>}
        </select>
        <label htmlFor="f-h">高さ (mm)</label>
        <input id="f-h" className="paper-input" value={v.heightMm} onChange={set('heightMm')} inputMode="numeric" placeholder="判型から決める" />
        {withIsbn && (
          <>
            <label htmlFor="f-isbn">ISBN</label>
            <input id="f-isbn" className="paper-input" value={v.isbn} onChange={set('isbn')} inputMode="numeric" />
          </>
        )}
        <label htmlFor="f-color">背表紙の色</label>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input id="f-color" type="color" value={v.spineColor || '#7a1f24'} onChange={set('spineColor')} style={{ width: 52, height: 40, border: 0, background: 'none' }} />
          {v.spineColor ? (
            <button type="button" className="ink-btn" onClick={() => setV({ ...v, spineColor: '' })}>
              書名から決める
            </button>
          ) : (
            <span className="muted">書名から決まる布装の色</span>
          )}
        </span>
        {withStatus && (
          <>
            <label htmlFor="f-status">入れる段</label>
            <select id="f-status" className="paper-input" value={v.status} onChange={set('status')}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="row-end">
        <button type="button" className="ink-btn" onClick={onCancel}>
          やめる
        </button>
        <button type="submit" className="ink-btn solid">
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

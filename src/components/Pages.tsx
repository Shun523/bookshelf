import { useEffect, useRef, useState } from 'react'
import type { Book, OtherReview, ShelfEntry, Status } from '../types'
import { STATUSES, STATUS_LABEL } from '../types'
import { Stars } from './Stars'
import { formatJaDate, formatShortDate, todayLocal } from '../lib/dates'
import { saveReview, setFinishedOn, setRating, setStatus } from '../db/repo'
import { CLOUD_ENABLED } from '../config'

interface PageProps {
  entry: ShelfEntry
  book: Book
  /** false: 動いている途中の絵 (操作できない) */
  interactive: boolean
  readOnly: boolean
  /** 共有された本棚で感想を見せない設定 */
  hideReview?: boolean
}

/** 左ページ (見返し): 蔵書票風の書誌カード、状態、読み終えた日、評価 */
export function EndpaperPage({
  entry,
  book,
  interactive,
  readOnly,
  hideReview,
  onEdit,
  onRemove,
}: PageProps & { onEdit?: () => void; onRemove?: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const it = entry.item
  const can = interactive && !readOnly
  const rows: [string, string][] = []
  if (book.publisher) rows.push(['出版社', book.publisher])
  if (book.publishedYear) rows.push(['刊行年', `${book.publishedYear}年`])
  if (book.pages) rows.push(['ページ数', `${book.pages}ページ`])
  if (book.format) rows.push(['判型', book.format])
  if (book.isbn13) rows.push(['ISBN', book.isbn13])
  return (
    <div className="page-inner">
      <div className="bookplate">
        <div className="ex">EX LIBRIS</div>
        <div className="bt">{book.title}</div>
        {book.author && <div className="ba">{book.author}</div>}
        {rows.length > 0 && (
          <dl>
            {rows.map(([k, v]) => (
              <Fragment2 key={k} k={k} v={v} />
            ))}
          </dl>
        )}
      </div>
      <div className="controls">
        {can ? (
          <div className="seg" role="group" aria-label="状態">
            {STATUSES.map((s: Status) => (
              <button key={s} type="button" aria-pressed={it.status === s} onClick={() => void setStatus(it.id, s)}>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        ) : (
          <div className="field-row">
            <label>状態</label>
            <span>{STATUS_LABEL[it.status]}</span>
          </div>
        )}
        {(it.status === 'read' || it.finishedOn) && (
          <div className="field-row">
            <label htmlFor={`fin-${it.id}`}>読み終えた日</label>
            {can ? (
              <input
                id={`fin-${it.id}`}
                type="date"
                className="paper-input"
                value={it.finishedOn ?? ''}
                max={todayLocal()}
                onChange={(e) => void setFinishedOn(it.id, e.target.value || null)}
              />
            ) : (
              <span>{formatJaDate(it.finishedOn) || '—'}</span>
            )}
          </div>
        )}
        {!(readOnly && hideReview) && (
          <div className="field-row">
            <label>評価</label>
            <Stars value={it.rating} onChange={can ? (v) => void setRating(it.id, v) : undefined} />
          </div>
        )}
      </div>
      {can && (
        <div className="page-actions">
          {!confirm ? (
            <>
              <button type="button" className="ink-btn" onClick={onEdit}>
                書誌を直す
              </button>
              <button type="button" className="ink-btn danger" onClick={() => setConfirm(true)}>
                本棚から出す
              </button>
            </>
          ) : (
            <>
              <span style={{ fontSize: 13, alignSelf: 'center' }}>感想ごと本棚から出しますか？</span>
              <button type="button" className="ink-btn danger" onClick={onRemove}>
                出す
              </button>
              <button type="button" className="ink-btn" onClick={() => setConfirm(false)}>
                やめる
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Fragment2({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  )
}

/** 右ページ: 罫線の紙に感想を書く。入力が止まって1秒後に自動で保存する */
export function ReviewPage({
  entry,
  interactive,
  readOnly,
  hideReview,
  othersCount,
  onOthers,
  autoFocus,
}: PageProps & { othersCount: number; onOthers?: () => void; autoFocus?: boolean }) {
  const it = entry.item
  const review = entry.review
  const [text, setText] = useState(review?.body ?? '')
  const [saved, setSaved] = useState<'idle' | 'pending' | 'saved'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<string | null>(null)
  const focused = useRef(false)
  const ta = useRef<HTMLTextAreaElement>(null)

  // 別の端末から届いた感想は、書いている最中でなければ反映する
  useEffect(() => {
    if (!focused.current && pending.current === null) setText(review?.body ?? '')
  }, [review?.body])

  useEffect(() => {
    if (autoFocus && interactive && !readOnly) ta.current?.focus({ preventScroll: true })
  }, [autoFocus, interactive, readOnly])

  // 閉じるときに、まだ保存していない分を保存する
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      if (pending.current !== null) void saveReview(it.id, { body: pending.current })
    },
    [it.id],
  )

  const onChange = (v: string) => {
    setText(v)
    pending.current = v
    setSaved('pending')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      const body = pending.current
      pending.current = null
      if (body !== null) await saveReview(it.id, { body })
      setSaved('saved')
    }, 1000)
  }

  const can = interactive && !readOnly
  return (
    <div className="page-inner">
      <div className="page-head">
        <h2>感想</h2>
        {can && (
          <span className="saved" aria-live="polite" style={{ opacity: saved === 'saved' ? 1 : 0 }}>
            保存済み
          </span>
        )}
      </div>
      <div className="ruled">
        {readOnly && hideReview ? (
          <div className="review-text read" style={{ color: 'var(--ink-soft)' }}>
            この本棚では感想を見せていません。
          </div>
        ) : can ? (
          <textarea
            ref={ta}
            className="review-text"
            value={text}
            aria-label="感想"
            onFocus={() => (focused.current = true)}
            onBlur={() => (focused.current = false)}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <div className="review-text read">{text}</div>
        )}
      </div>
      <div className="page-foot">
        {can && CLOUD_ENABLED && (
          <>
            <label className="chip-toggle">
              <input
                type="checkbox"
                checked={review?.visibility === 'public'}
                onChange={(e) => void saveReview(it.id, { visibility: e.target.checked ? 'public' : 'private' })}
              />
              公開する
            </label>
            <label className="chip-toggle">
              <input
                type="checkbox"
                checked={!!review?.hasSpoiler}
                onChange={(e) => void saveReview(it.id, { hasSpoiler: e.target.checked })}
              />
              ネタバレあり
            </label>
          </>
        )}
        <span className="date">{formatShortDate(review?.writtenOn)}</span>
      </div>
      {othersCount > 0 && onOthers && (
        <button type="button" className="others-btn" onClick={onOthers} tabIndex={interactive ? 0 : -1}>
          ほかの人の感想を読む（{othersCount}人）
        </button>
      )}
    </div>
  )
}

/** 他人の感想 1ページに1人 */
export function OtherReviewPage({
  review,
  onMute,
  onReport,
}: {
  review: OtherReview
  onMute?: (r: OtherReview) => void
  onReport?: (r: OtherReview) => void
}) {
  const [reveal, setReveal] = useState(false)
  const hidden = review.hasSpoiler && !reveal
  return (
    <div className="page-inner">
      <div className="other-name">{review.displayName || '名前のない読み手'}</div>
      <div className="other-meta">
        <Stars value={review.rating} size={16} />
        {review.finishedOn && <span>{formatJaDate(review.finishedOn)} 読了</span>}
        {review.fromSavedShare && <span className="fromshare">本棚を覚えている人</span>}
      </div>
      {review.hasSpoiler && !reveal && <div className="spoiler-note">ネタバレがあります。本文を押すと表示します。</div>}
      <div
        className={`other-body${hidden ? ' spoiler' : ''}`}
        onClick={() => setReveal(true)}
        role={hidden ? 'button' : undefined}
        tabIndex={hidden ? 0 : undefined}
        onKeyDown={(e) => hidden && (e.key === 'Enter' || e.key === ' ') && setReveal(true)}
        aria-label={hidden ? 'ネタバレを表示する' : undefined}
      >
        {review.body}
      </div>
      <div className="mini-links">
        {onMute && (
          <button type="button" onClick={() => onMute(review)}>
            この人の感想を表示しない
          </button>
        )}
        {onReport && (
          <button type="button" onClick={() => onReport(review)}>
            報告する
          </button>
        )}
      </div>
    </div>
  )
}

/** 裏表紙の内側 */
export function EndPage({ onBack }: { onBack?: () => void }) {
  return (
    <div className="page-inner end-page">
      <div>
        <div className="koko">ここまで</div>
        {onBack && (
          <button type="button" className="ink-btn solid" onClick={onBack}>
            自分のページに戻る
          </button>
        )}
      </div>
    </div>
  )
}

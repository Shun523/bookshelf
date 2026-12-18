import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sheet } from './Sheet'
import { addOutput, loadLogs } from '../db/repo'
import { CONFIDENCE_LABEL, autofill, percentLabel, pickDefaultBook, progress } from '../lib/reading'
import { appendDictation, useSpeech } from '../lib/speech'
import { releaseKeyboardPrimer } from '../lib/keyboard'
import { effectiveBook } from '../lib/effective'
import { useUi } from '../store/ui'
import { STATUS_LABEL, type Confidence, type ShelfEntry } from '../types'

const DRAFT_KEY = 'hondana.draft'
const CONFIDENCE: { v: Confidence; label: string }[] = ([1, 2, 3] as Confidence[]).map((v) => ({ v, label: CONFIDENCE_LABEL[v] }))

function readDraft(): string {
  try {
    return sessionStorage.getItem(DRAFT_KEY) ?? ''
  } catch {
    return ''
  }
}
function writeDraft(v: string) {
  try {
    if (v) sessionStorage.setItem(DRAFT_KEY, v)
    else sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    /* 保存できない環境 */
  }
}

interface Props {
  entries: ShelfEntry[]
  onClose: () => void
  onAddBook: () => void
}

/** 記録する: 本文だけ書けば残せる。本とページは前回から自動で入る */
export function RecordPanel({ entries, onClose, onAddBook }: Props) {
  const recordFor = useUi((s) => s.recordFor)
  const showToast = useUi((s) => s.showToast)
  const openRecord = useUi((s) => s.openRecord)

  // 選べる本: 読了以外を最近の順。読了の本は「ほかの本」から
  const recent = (e: ShelfEntry) => e.lastActiveAt ?? e.item.shelvedAt
  const choices = useMemo(
    () => entries.filter((e) => e.item.status !== 'read' || e.item.id === recordFor).sort((a, b) => recent(b) - recent(a)),
    [entries, recordFor],
  )
  const others = useMemo(
    () => entries.filter((e) => e.item.status === 'read' && e.item.id !== recordFor).sort((a, b) => recent(b) - recent(a)),
    [entries, recordFor],
  )
  const [itemId, setItemId] = useState<string | null>(
    () => (recordFor && entries.some((e) => e.item.id === recordFor) ? recordFor : pickDefaultBook(entries)?.item.id) ?? others[0]?.item.id ?? null,
  )
  const entry = entries.find((e) => e.item.id === itemId) ?? null
  const book = entry ? effectiveBook(entry) : null

  const [body, setBody] = useState(readDraft)
  const [page, setPage] = useState('')
  const [section, setSection] = useState('')
  const [touchedPage, setTouchedPage] = useState(false)
  const [confidence, setConfidence] = useState<Confidence | null>(null)
  const [saving, setSaving] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)

  // 本を選んだら、前回のページと章を入れておく
  const logs = useLiveQuery(() => (itemId ? loadLogs(itemId) : Promise.resolve([])), [itemId])
  useEffect(() => {
    if (!logs || touchedPage) return
    const f = autofill(logs)
    setPage(f.page != null ? String(f.page) : '')
    setSection(f.section ?? '')
  }, [logs, touchedPage])

  useEffect(() => writeDraft(body), [body])

  // 見えない入力欄に出しておいたキーボードを、本文の欄に移す
  useEffect(() => {
    const t = textRef.current
    if (t) {
      t.focus({ preventScroll: true })
      t.setSelectionRange(t.value.length, t.value.length)
    }
    releaseKeyboardPrimer()
  }, [])

  const speech = useSpeech((text) => setBody((b) => appendDictation(b, text)))
  const listening = speech.state === 'listening'

  const pageNum = page.trim() === '' ? null : Number(page)
  const pageValid = pageNum == null || (Number.isInteger(pageNum) && pageNum >= 0)
  const pct = progress(pageValid ? pageNum : null, book?.pages ?? null)
  const canSave = !!entry && body.trim().length > 0 && pageValid && !saving

  const save = async () => {
    if (!canSave || !entry) return
    if (listening) speech.stop()
    setSaving(true)
    await addOutput(entry.item.id, { body, page: pageNum, section, confidence })
    writeDraft('')
    setSaving(false)
    onClose()
    // テーマの演出 (集中線やきらめき) の合図
    window.dispatchEvent(new CustomEvent('hondana:recorded'))
    const where = [pageNum != null ? `p.${pageNum}` : '', percentLabel(pct)].filter(Boolean).join('・')
    showToast({
      message: `記録しました${where ? `（${where}）` : ''}`,
      actionLabel: 'もう1件',
      action: () => openRecord(entry.item.id),
    })
  }

  if (!entries.length) {
    return (
      <Sheet title="記録する" onClose={onClose} z={130}>
        <p>まず本を1冊、本棚に入れてください。</p>
        <div className="page-actions">
          <button type="button" className="ink-btn solid" onClick={onAddBook}>
            本を追加
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet title="記録する" onClose={onClose} className="record-wrap" focus="textarea" z={130}>
      <div className="book-chips" role="radiogroup" aria-label="どの本の記録か">
        {choices.map((e) => {
          const b = effectiveBook(e)
          return (
            <button
              key={e.item.id}
              type="button"
              role="radio"
              aria-checked={e.item.id === itemId}
              onClick={() => {
                setItemId(e.item.id)
                setTouchedPage(false)
              }}
            >
              <span className="chip-title">{b.title}</span>
              <small>{STATUS_LABEL[e.item.status]}</small>
            </button>
          )
        })}
        {others.length > 0 && (
          <select
            className="chip-select"
            aria-label="読了の本から選ぶ"
            value=""
            onChange={(ev) => {
              if (!ev.target.value) return
              setItemId(ev.target.value)
              setTouchedPage(false)
            }}
          >
            <option value="">読了の本…</option>
            {others.map((e) => (
              <option key={e.item.id} value={e.item.id}>
                {effectiveBook(e).title}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="record-body">
        <textarea
          ref={textRef}
          className="paper-input record-text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void save()
            }
          }}
          placeholder="読んだところの要約や気づきを1〜2文で"
          aria-label="要約・気づき"
          rows={4}
          maxLength={5000}
          enterKeyHint="done"
        />
        {speech.supported && speech.state !== 'denied' && (
          <button
            type="button"
            className={`mic-btn${listening ? ' on' : ''}`}
            aria-pressed={listening}
            aria-label={listening ? '音声入力を止める' : '話して入力する'}
            onClick={() => (listening ? speech.stop() : speech.start())}
          >
            <MicIcon />
          </button>
        )}
      </div>
      <p className="record-hint" aria-live="polite">
        {listening
          ? speech.interim
            ? <span className="interim">{speech.interim}</span>
            : '聞いています…'
          : speech.state === 'denied'
            ? 'マイクが使えません。キーボードのマイクから話して入力できます。'
            : speech.state === 'error'
              ? '音声入力が止まりました。もう一度押すか、キーボードのマイクを使ってください。'
              : !speech.supported
                ? 'キーボードのマイクから話して入力できます。'
                : ''}
      </p>

      <div className="record-meta">
        <label className="page-field">
          <span>p.</span>
          <input
            className="paper-input"
            inputMode="numeric"
            pattern="[0-9]*"
            value={page}
            onChange={(e) => {
              setTouchedPage(true)
              setPage(e.target.value.replace(/[^0-9]/g, ''))
            }}
            aria-label="どこまで読んだか（ページ）"
            placeholder="—"
          />
          {book?.pages ? <span className="of">/ {book.pages}</span> : null}
          {pct != null && <span className="pct">{percentLabel(pct)}</span>}
        </label>
        {!showMore && (
          <button type="button" className="link-btn" onClick={() => setShowMore(true)}>
            {section ? `章：${section}` : '章・自信'}
          </button>
        )}
      </div>
      {showMore && (
        <div className="record-more">
          <label>
            <span>章・節</span>
            <input
              className="paper-input"
              value={section}
              onChange={(e) => {
                setTouchedPage(true)
                setSection(e.target.value)
              }}
              placeholder="例：第3章"
              maxLength={200}
            />
          </label>
          <div className="conf" role="radiogroup" aria-label="自信（なくてもよい）">
            <span>自信</span>
            {CONFIDENCE.map((c) => (
              <button
                key={c.v}
                type="button"
                role="radio"
                aria-checked={confidence === c.v}
                onClick={() => setConfidence((cur) => (cur === c.v ? null : c.v))}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <button type="button" className="ink-btn solid record-save" disabled={!canSave} onClick={() => void save()}>
        {saving ? '残しています…' : '残す'}
      </button>
    </Sheet>
  )
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

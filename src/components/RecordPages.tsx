import { useState } from 'react'
import type { Book, Output, ReadingLog, ShelfEntry } from '../types'
import {
  CONFIDENCE_LABEL, currentPage, groupByDate, percentLabel, progress, rangeLabel, readingStats, timeline,
} from '../lib/reading'
import { formatJaDate, formatShortDate, todayLocal } from '../lib/dates'
import { addLog, deleteRecord, restoreRecord, updateOutput } from '../db/repo'
import { primeKeyboard } from '../lib/keyboard'
import { useUi } from '../store/ui'

interface Props {
  entry: ShelfEntry
  book: Book
  logs: ReadingLog[]
  outputs: Output[]
  interactive: boolean
}

function Progress({ book, logs }: { book: Book; logs: ReadingLog[] }) {
  const page = currentPage(logs)
  const p = progress(page, book.pages)
  return (
    <div className="rec-progress">
      <div className="progress big" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p == null ? undefined : Math.round(p * 100)} aria-label="進み具合">
        {p != null && <span style={{ width: `${Math.round(p * 100)}%` }} />}
      </div>
      <p>
        {page != null ? `p.${page}${book.pages ? ` / ${book.pages}` : ''}` : 'まだ読んだ範囲の記録がありません'}
        {p != null && <strong>{percentLabel(p)}</strong>}
      </p>
    </div>
  )
}

/** 左ページ: 進み具合、読んだ日数、読んだ範囲だけ残す */
export function ProgressPage({ entry, book, logs, outputs, interactive }: Props) {
  const stats = readingStats(logs, outputs)
  const openRecord = useUi((s) => s.openRecord)
  return (
    <div className="page-inner rec-page">
      <div className="page-head">
        <h2>読書の記録</h2>
      </div>
      <Progress book={book} logs={logs} />
      <dl className="rec-stats">
        <dt>読んだ日</dt>
        <dd>{stats.days}日</dd>
        <dt>アウトプット</dt>
        <dd>{stats.outputs}件</dd>
        {stats.firstDate && (
          <>
            <dt>期間</dt>
            <dd>
              {formatShortDate(stats.firstDate)}
              {stats.lastDate !== stats.firstDate ? `〜${formatShortDate(stats.lastDate)}` : ''}
            </dd>
          </>
        )}
      </dl>
      {interactive && (
        <>
          <button
            type="button"
            className="ink-btn solid"
            onClick={() => {
              primeKeyboard()
              openRecord(entry.item.id)
            }}
          >
            この本を記録する
          </button>
          <LogForm itemId={entry.item.id} lastTo={currentPage(logs)} />
        </>
      )}
    </div>
  )
}

/** 読んだ範囲だけを残す (アウトプットなし) */
function LogForm({ itemId, lastTo }: { itemId: string; lastTo: number | null }) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [section, setSection] = useState('')
  const [date, setDate] = useState(todayLocal)
  const num = (v: string) => (v.trim() === '' ? null : Number(v))
  if (!open)
    return (
      <button
        type="button"
        className="link-btn"
        onClick={() => {
          setFrom(lastTo != null ? String(lastTo + 1) : '')
          setOpen(true)
        }}
      >
        読んだ範囲だけ残す
      </button>
    )
  const ok = (num(to) != null || section.trim() !== '') && date !== ''
  return (
    <form
      className="log-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!ok) return
        await addLog(itemId, { date, pageFrom: num(from), pageTo: num(to), section })
        setOpen(false)
        setTo('')
        setSection('')
      }}
    >
      <div className="log-range">
        <span>p.</span>
        <input className="paper-input" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} aria-label="どこから（ページ）" />
        <span>〜</span>
        <input className="paper-input" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} aria-label="どこまで（ページ）" />
      </div>
      <input className="paper-input" value={section} onChange={(e) => setSection(e.target.value)} placeholder="章・節（なくてもよい）" aria-label="章・節" maxLength={200} />
      <input className="paper-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="読んだ日" />
      <div className="row-end">
        <button type="button" className="ink-btn" onClick={() => setOpen(false)}>
          やめる
        </button>
        <button type="submit" className="ink-btn solid" disabled={!ok}>
          残す
        </button>
      </div>
    </form>
  )
}

/** 右ページ: その本のログとアウトプットを古い順に (振り返り用) */
export function TimelinePage({ book, logs, outputs, interactive, compact }: Props & { compact?: boolean }) {
  const groups = groupByDate(timeline(logs, outputs))
  const count = outputs.filter((o) => !o.deletedAt).length
  return (
    <div className="page-inner rec-page">
      <div className="page-head">
        <h2>アウトプット</h2>
        <span>{count}件</span>
      </div>
      {compact && <Progress book={book} logs={logs} />}
      {groups.length === 0 ? (
        <p className="rec-empty">まだ記録がありません。右下の「記録する」から、読んだところの要約や気づきを1〜2文で残せます。</p>
      ) : (
        <ol className="timeline">
          {groups.map((g) => (
            <li key={g.date}>
              <h3>{formatJaDate(g.date)}</h3>
              <ul>
                {g.items.map((t) =>
                  t.kind === 'log' ? (
                    <LogLine key={t.log.id} log={t.log} interactive={interactive} />
                  ) : (
                    <OutputItem key={t.output.id} output={t.output} interactive={interactive} />
                  ),
                )}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function useUndoToast() {
  const showToast = useUi((s) => s.showToast)
  return (table: 'logs' | 'outputs', id: string, message: string) =>
    showToast({ message, actionLabel: '元に戻す', action: () => void restoreRecord(table, id) })
}

function LogLine({ log, interactive }: { log: ReadingLog; interactive: boolean }) {
  const undo = useUndoToast()
  const label = rangeLabel(log)
  return (
    <li className="tl-log">
      <span>{label ? `${label} を読んだ` : '読んだ'}</span>
      {interactive && (
        <button
          type="button"
          className="tl-x"
          aria-label={`${label || 'この日'}の読んだ記録を消す`}
          onClick={async () => {
            await deleteRecord('logs', log.id)
            undo('logs', log.id, '読んだ記録を消しました')
          }}
        >
          ×
        </button>
      )}
    </li>
  )
}

function OutputItem({ output, interactive }: { output: Output; interactive: boolean }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(output.body)
  const undo = useUndoToast()
  const where = rangeLabel({ pageTo: output.page, section: output.section })
  if (editing)
    return (
      <li className="tl-out editing">
        <textarea className="paper-input" value={text} onChange={(e) => setText(e.target.value)} aria-label="アウトプットを直す" rows={3} autoFocus />
        <div className="row-end">
          <button
            type="button"
            className="ink-btn danger"
            onClick={async () => {
              await deleteRecord('outputs', output.id)
              undo('outputs', output.id, 'アウトプットを消しました')
            }}
          >
            消す
          </button>
          <button
            type="button"
            className="ink-btn"
            onClick={() => {
              setText(output.body)
              setEditing(false)
            }}
          >
            やめる
          </button>
          <button
            type="button"
            className="ink-btn solid"
            disabled={!text.trim()}
            onClick={async () => {
              await updateOutput(output.id, { body: text })
              setEditing(false)
            }}
          >
            直す
          </button>
        </div>
      </li>
    )
  return (
    <li className="tl-out">
      <p>{output.body}</p>
      <div className="tl-meta">
        {where && <span>{where}</span>}
        {output.confidence && <span className={`conf-tag c${output.confidence}`}>{CONFIDENCE_LABEL[output.confidence]}</span>}
        {interactive && (
          <button type="button" className="link-btn small" onClick={() => setEditing(true)}>
            直す
          </button>
        )}
      </div>
    </li>
  )
}

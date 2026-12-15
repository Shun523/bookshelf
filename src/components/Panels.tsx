import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sheet } from './Sheet'
import { SORT_LABEL, STATUSES, STATUS_LABEL, type SortMode } from '../types'
import { useUi } from '../store/ui'
import { CLOUD_ENABLED } from '../config'
import { db, storageMode } from '../db/schema'
import { backupFileName, exportBackup, importBackup } from '../db/backup'
import { placeSamples } from '../lib/samples'
import { useSync, syncNow } from '../sync/engine'
import { signInWithEmail, signInWithGoogle, signOut, useAuth } from '../cloud/auth'
import { saveFile } from '../lib/download'
import { outputsToMarkdown } from '../lib/markdown'
import { loadEntries } from '../db/repo'
import { todayLocal } from '../lib/dates'

// ---------- 並べ方 ----------
export function SortPanel({ onClose }: { onClose: () => void }) {
  const sortMode = useUi((s) => s.sortMode)
  const setSort = useUi((s) => s.setSort)
  const desc: Record<SortMode, string> = {
    recent: '最後に記録した日。左がいちばん最近',
    shelved: 'その段に入った日時。左が古く右が新しい',
    finished: '読み終えた日。左が古く右が新しい',
    author: '著者名の読み。あ行からわ行へ',
    color: '背表紙の色。赤系から黒系へ',
  }
  return (
    <Sheet title="並べ方" onClose={onClose}>
      <div className="option-list">
        {(Object.keys(SORT_LABEL) as SortMode[]).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={sortMode === m}
            onClick={() => {
              setSort(m)
              onClose()
            }}
          >
            <span>{SORT_LABEL[m]}</span>
            <small>{desc[m]}</small>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

// ---------- 絞り込み ----------
export function FilterPanel({ onClose }: { onClose: () => void }) {
  const filter = useUi((s) => s.filter)
  const setFilter = useUi((s) => s.setFilter)
  return (
    <Sheet title="絞り込み" onClose={onClose}>
      <div className="form-grid">
        <label htmlFor="flt-q">ことば</label>
        <input id="flt-q" className="paper-input" type="search" value={filter.q} onChange={(e) => setFilter({ q: e.target.value })} placeholder="書名・著者名・出版社" />
        <label>段</label>
        <div className="option-list" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          {STATUSES.map((s) => {
            const on = filter.statuses.includes(s)
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter({ statuses: on ? filter.statuses.filter((x) => x !== s) : [...filter.statuses, s] })}
                style={{ justifyContent: 'center' }}
              >
                {STATUS_LABEL[s]}
              </button>
            )
          })}
        </div>
        <label>評価</label>
        <div className="option-list" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {[0, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-pressed={filter.minRating === n} onClick={() => setFilter({ minRating: n })} style={{ justifyContent: 'center' }}>
              {n === 0 ? 'すべて' : `★${n}以上`.replace('★5以上', '★5')}
            </button>
          ))}
        </div>
      </div>
      <div className="row-end">
        <button type="button" className="ink-btn" onClick={() => setFilter({ q: '', minRating: 0, statuses: [] })}>
          解除する
        </button>
        <button type="button" className="ink-btn solid" onClick={onClose}>
          閉じる
        </button>
      </div>
    </Sheet>
  )
}

// ---------- 設定 ----------
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const count = useLiveQuery(() => db.items.filter((i) => !i.deletedAt).count(), [])
  const sync = useSync()
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState('')
  const [pasting, setPasting] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [exportText, setExportText] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const showToast = useUi((s) => s.showToast)

  const doExport = async () => {
    const data = JSON.stringify(await exportBackup(), null, 2)
    const ok = await saveFile(backupFileName(), data, 'application/json')
    if (ok) setMsg('バックアップを書き出しました')
    else {
      setExportText(data)
      setMsg('ファイルとして保存できない環境です。下の「コピー」で中身を写して、メモなどに貼って保存してください。')
    }
  }
  const doMarkdown = async () => {
    const md = outputsToMarkdown(await loadEntries(), await db.logs.toArray(), await db.outputs.toArray(), todayLocal())
    const ok = await saveFile(`hondana-outputs-${todayLocal().replace(/-/g, '')}.md`, md, 'text/markdown')
    if (ok) setMsg('アウトプットを書き出しました')
    else {
      setExportText(md)
      setMsg('ファイルとして保存できない環境です。下の「コピー」で中身を写してください。')
    }
  }
  const doImport = async (text: string) => {
    try {
      const n = await importBackup(text)
      setMsg(`バックアップを読み込みました（${n}件を取り込み）`)
      setPasting(false)
      setPasteText('')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '読み込めませんでした')
    }
  }
  const addSamples = async () => {
    await placeSamples()
    showToast({ message: '見本の本を並べました。不要になったら本を開いて「本棚から出す」で外せます' })
    onClose()
  }

  return (
    <Sheet title="設定" onClose={onClose}>
      <h3>保存</h3>
      <p className="muted">
        {storageMode === 'indexeddb' ? 'この端末のブラウザに保存しています。' : 'この画面ではブラウザに保存できないため、閉じると消える一時的な保存になっています。'}
        {sync.remoteLabel && ` ${sync.remoteLabel}にも保存しています`}
        {sync.remoteLabel && (sync.state === 'syncing' ? '（送っています）' : sync.state === 'error' ? `（つながりません: ${sync.error}）` : '。')}
        {count !== undefined && ` いま本棚に${count}冊あります。`}
      </p>
      {!sync.remoteLabel && storageMode === 'indexeddb' && (
        <p className="muted">ブラウザのデータは、しばらく開かないと消えることがあります。ホーム画面に追加して使うか、ときどきバックアップを書き出してください。</p>
      )}

      {CLOUD_ENABLED && (
        <>
          <h3>ログインと同期</h3>
          {auth.userId ? (
            <>
              <p className="muted">{auth.email ?? 'ログイン中'} でログインしています。別の端末でも同じ本棚が開けます。</p>
              <div className="row-end">
                <button type="button" className="ink-btn" onClick={() => syncNow()}>
                  いま同期する
                </button>
                <button type="button" className="ink-btn" onClick={() => void signOut()}>
                  ログアウト
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="muted">ログインすると、別の端末でも同じ本棚を開けます。ログインしなくても使えます。</p>
              <form
                className="search-box"
                onSubmit={async (e) => {
                  e.preventDefault()
                  try {
                    await signInWithEmail(email)
                    setMsg('ログイン用のリンクをメールで送りました。メールのリンクを開いてください')
                  } catch (er) {
                    setMsg(er instanceof Error ? er.message : '送れませんでした')
                  }
                }}
              >
                <input className="paper-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="メールアドレス" aria-label="メールアドレス" required />
                <button type="submit" className="ink-btn solid">
                  リンクを送る
                </button>
              </form>
              <div className="row-end" style={{ justifyContent: 'flex-start' }}>
                <button type="button" className="ink-btn" onClick={() => void signInWithGoogle().catch((e) => setMsg(String(e.message ?? e)))}>
                  Googleでログイン
                </button>
              </div>
            </>
          )}
        </>
      )}

      <h3>バックアップ</h3>
      <p className="muted">本・評価・感想・読書の記録・アウトプットをすべてJSONファイルに書き出せます。読み込むと、手元より新しい記録だけ上書きします。</p>
      <div className="row-end" style={{ justifyContent: 'flex-start' }}>
        <button type="button" className="ink-btn solid" onClick={() => void doExport()}>
          書き出す
        </button>
        <button type="button" className="ink-btn" onClick={() => fileRef.current?.click()}>
          ファイルから読み込む
        </button>
        <button type="button" className="ink-btn" onClick={() => void doMarkdown()}>
          アウトプットを Markdown で
        </button>
        <button type="button" className="ink-btn" onClick={() => setPasting((p) => !p)}>
          貼り付けて読み込む
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) await doImport(await f.text())
            e.target.value = ''
          }}
        />
      </div>
      {exportText && (
        <div style={{ marginTop: 10 }}>
          <textarea className="paper-input" readOnly value={exportText} aria-label="バックアップの中身" style={{ minHeight: 100, fontFamily: 'monospace', fontSize: 12 }} />
          <button
            type="button"
            className="ink-btn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(exportText)
                setMsg('コピーしました')
              } catch {
                setMsg('コピーできませんでした。中身を選んでコピーしてください')
              }
            }}
          >
            コピー
          </button>
        </div>
      )}
      {pasting && (
        <div style={{ marginTop: 10 }}>
          <textarea className="paper-input" value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="書き出したJSONを貼り付け" aria-label="バックアップを貼り付け" />
          <div className="row-end">
            <button type="button" className="ink-btn solid" onClick={() => void doImport(pasteText)} disabled={!pasteText.trim()}>
              読み込む
            </button>
          </div>
        </div>
      )}
      {msg && <p className="notice" role="status">{msg}</p>}

      <h3>試す</h3>
      <div className="row-end" style={{ justifyContent: 'flex-start' }}>
        <button type="button" className="ink-btn" onClick={() => void addSamples()}>
          見本の本を9冊並べる
        </button>
      </div>

      <h3>このアプリについて</h3>
      <p className="attribution">
        わたしの本棚 0.1。書誌の補完に国立国会図書館サーチのAPIを、検索と表紙に楽天ブックス書籍検索API（Supported by Rakuten Developers）を使っています（検索は設定済みの版のみ）。
      </p>
    </Sheet>
  )
}

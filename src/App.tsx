import { useCallback, useEffect, useState } from 'react'
import { MotionConfig } from 'motion/react'
import { useEntries, usePrefersReducedMotion } from './hooks'
import { useUi } from './store/ui'
import { Bookcase } from './components/Bookcase'
import { TopBoard } from './components/TopBoard'
import { OpenBook } from './components/OpenBook'
import { AddBookPanel } from './components/AddBookPanel'
import { FilterPanel, SettingsPanel, SortPanel } from './components/Panels'
import { EditBiblio } from './components/EditBiblio'
import { RecordPanel } from './components/RecordPanel'
import { ReadingDesk } from './components/ReadingDesk'
import { primeKeyboard } from './lib/keyboard'
import { ToastHost } from './components/Toast'
import { removeFromShelf, restoreToShelf } from './db/repo'
import { placeSamples } from './lib/samples'
import { ThemeScene } from './components/ThemeScene'
import { Hero } from './components/Hero'
import { currentTheme } from './theme'

export function App() {
  const reduced = usePrefersReducedMotion()
  return (
    <MotionConfig reducedMotion="user">
      <ThemeScene />
      <MyShelf reduced={reduced} />
      <ToastHost />
    </MotionConfig>
  )
}

function MyShelf({ reduced }: { reduced: boolean }) {
  const entries = useEntries()
  const { panel, setPanel, openId, openFresh, openView, openBook, closeBook, editId, setEdit, showToast, openRecord } = useUi()
  const [justAdded, setJustAdded] = useState<string | null>(null)
  const [themed] = useState(() => currentTheme() !== 'classic')
  const [removing, setRemoving] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<string | null>(null)

  const openEntry = entries?.find((e) => e.item.id === openId)
  const editEntry = entries?.find((e) => e.item.id === editId)

  // ホーム画面のショートカットや ?record / #record から、すぐ記録の画面を開く
  useEffect(() => {
    const u = new URL(location.href)
    if (u.searchParams.has('record') || u.hash === '#record') {
      openRecord()
      u.searchParams.delete('record')
      if (u.hash === '#record') u.hash = ''
      history.replaceState(null, '', u.pathname + u.search + u.hash)
    }
  }, [openRecord])

  // 開いていた本が別の端末で出されたら閉じる
  useEffect(() => {
    if (entries && openId && !openEntry) closeBook()
  }, [entries, openId, openEntry, closeBook])

  const onAdded = useCallback(
    (itemId: string, existed: boolean) => {
      setPanel(null)
      if (existed) {
        showToast({ message: 'この本はもう本棚にあります' })
        setTimeout(() => openBook(itemId), 200)
        return
      }
      setJustAdded(itemId)
      // 差し込まれた直後に、その本が開いて感想のページが出る
      setTimeout(() => {
        setJustAdded(null)
        openBook(itemId, true)
      }, reduced ? 50 : 650)
    },
    [setPanel, showToast, openBook, reduced],
  )

  const onClosed = useCallback(() => {
    const id = openId
    closeBook()
    if (id && pendingRemove === id) {
      setPendingRemove(null)
      setRemoving(id)
      setTimeout(
        async () => {
          await removeFromShelf(id)
          setRemoving(null)
          showToast({ message: '本棚から出しました', actionLabel: '元に戻す', action: () => void restoreToShelf(id) })
        },
        reduced ? 200 : 420,
      )
    }
  }, [openId, closeBook, pendingRemove, showToast, reduced])

  if (!entries) return <div className="notfound" aria-busy="true" />

  return (
    <div className="bookcase">
      {themed && <Hero entries={entries} />}
      <div className="case-frame" id="shelves">
        <TopBoard name="わたしの本棚" />
        {entries.length === 0 && <Welcome onAdd={() => setPanel('add')} />}
        <ReadingDesk entries={entries} onOpen={(id) => openBook(id, false, 'records')} />
        <Bookcase
          entries={entries}
          reduced={reduced}
          hiddenId={openId}
          removingId={removing}
          justAddedId={justAdded}
          onOpen={(id) => openBook(id)}
        />
      </div>
      <button
        type="button"
        className="fab record-fab"
        onClick={() => {
          primeKeyboard()
          openRecord()
        }}
      >
        <PenIcon />
        <span>記録する</span>
      </button>

      {openEntry && (
        <OpenBook
          key={openEntry.item.id}
          entry={openEntry}
          readOnly={false}
          fresh={openFresh}
          startAt={openView}
          reduced={reduced}
          onClosed={onClosed}
          onEdit={() => setEdit(openEntry.item.id)}
          onRemove={() => {
            setPendingRemove(openEntry.item.id)
            // 閉じる動きのあとに本棚から出す
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
          }}
        />
      )}
      {editEntry && <EditBiblio entry={editEntry} onClose={() => setEdit(null)} />}
      {panel === 'add' && <AddBookPanel onClose={() => setPanel(null)} onAdded={onAdded} />}
      {panel === 'record' && <RecordPanel entries={entries} onClose={() => setPanel(null)} onAddBook={() => setPanel('add')} />}
      {panel === 'sort' && <SortPanel onClose={() => setPanel(null)} />}
      {panel === 'filter' && <FilterPanel onClose={() => setPanel(null)} />}
      {panel === 'settings' && <SettingsPanel onClose={() => setPanel(null)} />}
    </div>
  )
}

/** 本が1冊もないときの案内 */
function Welcome({ onAdd }: { onAdd: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="welcome">
      <p className="welcome-title">まだ本がありません</p>
      <p>本を棚に並べて、読んだところの要約や気づきを1〜2文ずつ残していく本棚です。右下の「記録する」から、話して書くこともできます。</p>
      <div className="welcome-actions">
        <button type="button" className="ink-btn solid" onClick={onAdd}>
          1冊目を入れる
        </button>
        <button
          type="button"
          className="ink-btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await placeSamples()
            setBusy(false)
          }}
        >
          見本の本を並べてみる
        </button>
      </div>
    </div>
  )
}

function PenIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8 4 20z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13.5 7l3.5 3.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}

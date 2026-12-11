import { useCallback, useEffect, useState } from 'react'
import { MotionConfig } from 'motion/react'
import { useEntries, usePrefersReducedMotion } from './hooks'
import { useUi } from './store/ui'
import { Bookcase } from './components/Bookcase'
import { TopBoard } from './components/TopBoard'
import { OpenBook } from './components/OpenBook'
import { AddBookPanel } from './components/AddBookPanel'
import { FilterPanel, SavedSharesPanel, SettingsPanel, SharePanel, SortPanel } from './components/Panels'
import { EditBiblio } from './components/EditBiblio'
import { ToastHost } from './components/Toast'
import { removeFromShelf, restoreToShelf } from './db/repo'
import { othersApi } from './api/others'
import { SharedView } from './components/SharedView'
import { CLOUD_ENABLED } from './config'
import { placeSamples } from './lib/samples'

export function App() {
  const reduced = usePrefersReducedMotion()
  const shared = CLOUD_ENABLED ? /^\/s\/([a-z0-9]{6,32})\/?$/.exec(location.pathname)?.[1] : undefined
  return (
    <MotionConfig reducedMotion="user">
      {shared ? <SharedView slug={shared} reduced={reduced} /> : <MyShelf reduced={reduced} />}
      <ToastHost />
    </MotionConfig>
  )
}

function MyShelf({ reduced }: { reduced: boolean }) {
  const entries = useEntries()
  const { panel, setPanel, openId, openFresh, openBook, closeBook, editId, setEdit, showToast } = useUi()
  const [justAdded, setJustAdded] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<string | null>(null)

  const openEntry = entries?.find((e) => e.item.id === openId)
  const editEntry = entries?.find((e) => e.item.id === editId)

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
      <div className="case-frame">
        <TopBoard name="わたしの本棚" />
        {entries.length === 0 && <Welcome onAdd={() => setPanel('add')} />}
        <Bookcase
          entries={entries}
          reduced={reduced}
          hiddenId={openId}
          removingId={removing}
          justAddedId={justAdded}
          onOpen={(id) => openBook(id)}
        />
      </div>
      <button type="button" className="fab" aria-label="本を追加" onClick={() => setPanel('add')}>
        ＋
      </button>

      {openEntry && (
        <OpenBook
          key={openEntry.item.id}
          entry={openEntry}
          readOnly={false}
          fresh={openFresh}
          reduced={reduced}
          others={othersApi}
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
      {panel === 'sort' && <SortPanel onClose={() => setPanel(null)} />}
      {panel === 'filter' && <FilterPanel onClose={() => setPanel(null)} />}
      {panel === 'share' && <SharePanel onClose={() => setPanel(null)} />}
      {panel === 'settings' && <SettingsPanel onClose={() => setPanel(null)} />}
      {panel === 'saved' && <SavedSharesPanel onClose={() => setPanel(null)} />}
    </div>
  )
}

/** 本が1冊もないときの案内 */
function Welcome({ onAdd }: { onAdd: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="welcome">
      <p className="welcome-title">まだ本がありません</p>
      <p>読んだ本を1冊ずつ並べて、背表紙を開くと感想を書けます。</p>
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

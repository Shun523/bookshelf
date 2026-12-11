import { useEffect, useState } from 'react'
import { Bookcase } from './Bookcase'
import { TopBoard } from './TopBoard'
import { OpenBook } from './OpenBook'
import { SortPanel, FilterPanel, SavedSharesPanel } from './Panels'
import { useUi } from '../store/ui'
import { getSharedShelf, rememberShare, type SharedShelf } from '../cloud/shares'
import { useAuth } from '../cloud/auth'

/** 共有リンク (/s/xxxx) で開いた本棚。読むだけ */
export function SharedView({ slug, reduced }: { slug: string; reduced: boolean }) {
  const [data, setData] = useState<SharedShelf | null | undefined>(undefined)
  const { panel, setPanel, openId, openBook, closeBook, showToast } = useUi()
  const userId = useAuth((s) => s.userId)

  useEffect(() => {
    getSharedShelf(slug)
      .then(setData)
      .catch(() => setData(null))
  }, [slug, userId])

  useEffect(() => {
    const m = document.createElement('meta')
    m.name = 'robots'
    m.content = 'noindex, nofollow'
    document.head.appendChild(m)
    return () => m.remove()
  }, [])

  if (data === undefined) return <div className="notfound" aria-busy="true" />
  if (data === null) return <div className="notfound">この本棚は公開されていません</div>

  const open = data.entries.find((e) => e.item.id === openId)
  const title = data.ownerName ? `${data.ownerName}の本棚` : 'ある人の本棚'

  return (
    <div className="bookcase">
      <div className="case-frame">
        <TopBoard
          name={title}
          readOnly
          extra={
            userId && !data.isMine && !data.isSaved ? (
              <button
                type="button"
                className="tool"
                onClick={async () => {
                  await rememberShare(slug)
                  setData({ ...data, isSaved: true })
                  showToast({ message: 'この本棚を覚えました。メニューの「覚えた本棚」から開けます' })
                }}
              >
                この本棚を覚えておく
              </button>
            ) : null
          }
        />
        <Bookcase entries={data.entries} readOnly reduced={reduced} hiddenId={openId} onOpen={(id) => openBook(id)} />
      </div>
      {open && (
        <OpenBook
          key={open.item.id}
          entry={open}
          readOnly
          hideReview={!data.includeReviews}
          fresh={false}
          reduced={reduced}
          others={null}
          onClosed={closeBook}
          onEdit={() => {}}
          onRemove={() => {}}
        />
      )}
      {panel === 'sort' && <SortPanel onClose={() => setPanel(null)} />}
      {panel === 'filter' && <FilterPanel onClose={() => setPanel(null)} />}
      {panel === 'saved' && <SavedSharesPanel onClose={() => setPanel(null)} />}
    </div>
  )
}

import { Sheet } from './Sheet'
import { BookForm } from './BookForm'
import { updateBiblio } from '../db/repo'
import type { ShelfEntry } from '../types'
import { effectiveBook } from '../lib/effective'

export function EditBiblio({ entry, onClose }: { entry: ShelfEntry; onClose: () => void }) {
  const b = effectiveBook(entry)
  const ownColor = entry.item.override?.spineColor ?? (entry.book.source === 'manual' && !entry.book.isbn13 ? entry.book.spineColor : entry.book.spineColor)
  return (
    <Sheet title="書誌を直す" onClose={onClose} z={160}>
      {entry.book.isbn13 && <p className="muted">ISBNのある本の書誌は、あなたの本棚の中だけで直ります。</p>}
      <BookForm
        initial={{ ...b, spineColor: ownColor ?? null }}
        submitLabel="直す"
        onSubmit={async (v) => {
          await updateBiblio(entry.item.id, {
            title: v.title,
            author: v.author ?? '',
            authorKana: v.authorKana ?? null,
            publisher: v.publisher ?? null,
            publishedYear: v.publishedYear ?? null,
            pages: v.pages ?? null,
            format: v.format ?? null,
            heightMm: v.heightMm ?? null,
            spineColor: v.spineColor ?? null,
          })
          onClose()
        }}
        onCancel={onClose}
      />
    </Sheet>
  )
}

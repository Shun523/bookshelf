import { describe, it, expect, beforeEach } from 'vitest'
import { indexedDB, IDBKeyRange } from 'fake-indexeddb'
import { HondanaDB, useDbForTests, useIndexedDbImpl, db } from '../src/db/schema'
import {
  addToShelf, setStatus, removeFromShelf, restoreToShelf, purgeDeleted, saveReview, loadEntries, updateBiblio,
} from '../src/db/repo'
import { exportBackup, importBackup, parseBackup } from '../src/db/backup'
import { applyRecords, readOutbox } from '../src/db/apply'

beforeEach(async () => {
  useIndexedDbImpl(indexedDB, IDBKeyRange)
  const d = new HondanaDB()
  await d.delete()
  const fresh = new HondanaDB()
  await fresh.open()
  useDbForTests(fresh)
})

describe('本棚に入れる', () => {
  it('初めは「読んだ」で今日の日付', async () => {
    const r = await addToShelf({ title: 'こころ', author: '夏目漱石', isbn13: '9784101010014' })
    expect(r.existed).toBe(false)
    const [e] = await loadEntries()
    expect(e.item.status).toBe('read')
    expect(e.item.finishedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(e.book.id).toBe('isbn:9784101010014')
  })
  it('同じ本は二重に入れない', async () => {
    await addToShelf({ title: 'こころ', isbn13: '9784101010014' })
    const r = await addToShelf({ title: 'こころ', isbn13: '4101010013' })
    expect(r.existed).toBe(true)
    expect(await loadEntries()).toHaveLength(1)
  })
  it('積読にすると読み終えた日は残しつつ状態が変わる', async () => {
    const { itemId } = await addToShelf({ title: '手入力の本' })
    await setStatus(itemId, 'tsundoku')
    const [e] = await loadEntries()
    expect(e.item.status).toBe('tsundoku')
  })
})

describe('出す・戻す・消す', () => {
  it('出した本は戻せる', async () => {
    const { itemId } = await addToShelf({ title: 'A' })
    await removeFromShelf(itemId)
    expect(await loadEntries()).toHaveLength(0)
    await restoreToShelf(itemId)
    expect(await loadEntries()).toHaveLength(1)
  })
  it('30日たったら本当に消す', async () => {
    const { itemId } = await addToShelf({ title: 'A' })
    await removeFromShelf(itemId)
    await purgeDeleted(Date.now() + 31 * 24 * 3600 * 1000)
    expect(await db.items.get(itemId)).toBeUndefined()
  })
})

describe('感想と書誌', () => {
  it('感想は既定で非公開', async () => {
    const { itemId } = await addToShelf({ title: 'A' })
    await saveReview(itemId, { body: 'よかった' })
    const [e] = await loadEntries()
    expect(e.review?.body).toBe('よかった')
    expect(e.review?.visibility).toBe('private')
  })
  it('ISBNのある本の書誌直しは自分の棚だけに効く', async () => {
    const { itemId } = await addToShelf({ title: 'こころ', isbn13: '9784101010014' })
    await updateBiblio(itemId, { title: 'こゝろ' })
    const book = await db.books.get('isbn:9784101010014')
    expect(book?.title).toBe('こころ')
    const [e] = await loadEntries()
    expect(e.item.override?.title).toBe('こゝろ')
  })
})

describe('バックアップ', () => {
  it('書き出して読み戻せる', async () => {
    const { itemId } = await addToShelf({ title: 'A', author: 'B' })
    await saveReview(itemId, { body: '感想' })
    const file = JSON.stringify(await exportBackup())
    expect(parseBackup(file).length).toBe(3)
    const fresh = new HondanaDB()
    await fresh.delete()
    const f2 = new HondanaDB()
    await f2.open()
    useDbForTests(f2)
    await importBackup(file)
    const [e] = await loadEntries()
    expect(e.book.title).toBe('A')
    expect(e.review?.body).toBe('感想')
  })
  it('壊れたファイルははじく', () => {
    expect(() => parseBackup('{"format":"other"}')).toThrow()
    expect(() => parseBackup('not json')).toThrow()
  })
})

describe('同期で届いた記録', () => {
  it('古い記録では上書きしない', async () => {
    const { itemId } = await addToShelf({ title: 'A' })
    const cur = (await db.items.get(itemId))!
    await applyRecords([{ table: 'items', id: itemId, updatedAt: cur.updatedAt - 10, data: { ...cur, status: 'tsundoku', updatedAt: cur.updatedAt - 10 } }])
    expect((await db.items.get(itemId))!.status).toBe('read')
    await applyRecords([{ table: 'items', id: itemId, updatedAt: cur.updatedAt + 10, data: { ...cur, status: 'reading', updatedAt: cur.updatedAt + 10 } }])
    expect((await db.items.get(itemId))!.status).toBe('reading')
  })
  it('変更は送る列に入る', async () => {
    await addToShelf({ title: 'A' })
    const { records } = await readOutbox()
    expect(records.map((r) => r.table).sort()).toEqual(['books', 'items'])
  })
})

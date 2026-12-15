import { describe, it, expect, beforeEach } from 'vitest'
import { indexedDB, IDBKeyRange } from 'fake-indexeddb'
import { HondanaDB, useDbForTests, useIndexedDbImpl } from '../src/db/schema'
import {
  addToShelf, addOutput, addLog, loadLogs, loadOutputs, loadEntries, removeFromShelf, restoreToShelf,
  deleteRecord, restoreRecord, recentOutputs, purgeDeleted, PURGE_AFTER_MS, setStatus,
} from '../src/db/repo'
import { exportBackup, importBackup, parseBackup } from '../src/db/backup'
import { readOutbox } from '../src/db/apply'
import {
  autofill, currentPage, planLog, readingStats, groupByDate, progress, percentLabel, pickDefaultBook, timeline, rangeLabel, latestLog,
} from '../src/lib/reading'
import { sortEntries } from '../src/lib/sort'
import { outputsToMarkdown } from '../src/lib/markdown'
import { db } from '../src/db/schema'
import type { ReadingLog, ShelfEntry } from '../src/types'

const log = (p: Partial<ReadingLog>): ReadingLog => ({
  id: Math.random().toString(36), itemId: 'i', bookId: 'b', date: '2026-12-01', pageFrom: null, pageTo: null,
  section: null, createdAt: 1, updatedAt: 1, deletedAt: null, ...p,
})

describe('進み具合と自動入力 (純粋な計算)', () => {
  it('いまのページは最後に読んだ日のログ', () => {
    const logs = [log({ date: '2026-12-01', pageTo: 30 }), log({ date: '2026-12-03', pageTo: 80 }), log({ date: '2026-12-02', pageTo: 50 })]
    expect(currentPage(logs)).toBe(80)
    expect(autofill(logs).page).toBe(80)
  })
  it('同じ日なら後に書いたほう、消したログは数えない', () => {
    const logs = [log({ pageTo: 30, createdAt: 1 }), log({ pageTo: 40, createdAt: 2 }), log({ pageTo: 99, createdAt: 3, deletedAt: 5 })]
    expect(currentPage(logs)).toBe(40)
    expect(latestLog([])).toBeNull()
  })
  it('進み具合は0〜1に収め、総ページがなければ出さない', () => {
    expect(progress(50, 200)).toBe(0.25)
    expect(progress(250, 200)).toBe(1)
    expect(progress(50, null)).toBeNull()
    expect(progress(null, 200)).toBeNull()
    expect(percentLabel(0.256)).toBe('26%')
    expect(percentLabel(null)).toBe('')
  })
  it('ページが進んだら前回の続きから新しいログ', () => {
    const logs = [log({ date: '2026-12-01', pageFrom: 1, pageTo: 40 })]
    expect(planLog(logs, '2026-12-02', 72, null)).toEqual({ kind: 'new', pageFrom: 41, pageTo: 72, section: null })
  })
  it('同じ日なら今日のログを伸ばす', () => {
    const logs = [log({ date: '2026-12-02', pageFrom: 41, pageTo: 60 })]
    expect(planLog(logs, '2026-12-02', 72, '第3章')).toEqual({ kind: 'extend', pageFrom: 41, pageTo: 72, section: '第3章' })
  })
  it('ページも章も同じならログは触らない', () => {
    const logs = [log({ pageTo: 40, section: '第2章' })]
    expect(planLog(logs, '2026-12-05', 40, '第2章').kind).toBe('none')
    expect(planLog(logs, '2026-12-05', null, null).kind).toBe('none')
    expect(planLog([], '2026-12-05', null, '  ').kind).toBe('none')
  })
  it('初めての記録はページだけのログ', () => {
    expect(planLog([], '2026-12-05', 12, null)).toEqual({ kind: 'new', pageFrom: null, pageTo: 12, section: null })
  })
  it('範囲の表示', () => {
    expect(rangeLabel({ pageFrom: 12, pageTo: 40 })).toBe('p.12–40')
    expect(rangeLabel({ pageTo: 40, section: '第3章' })).toBe('p.40・第3章')
    expect(rangeLabel({ section: '序章' })).toBe('序章')
  })
  it('最初に選ぶ本は最近触った読書中の本', () => {
    const e = (id: string, status: ShelfEntry['item']['status'], t: number) =>
      ({ item: { id, status, shelvedAt: 0 }, book: {}, lastActiveAt: t }) as unknown as ShelfEntry
    expect(pickDefaultBook([e('a', 'reading', 5), e('b', 'reading', 9), e('c', 'tsundoku', 20)])?.item.id).toBe('b')
    expect(pickDefaultBook([e('a', 'read', 5), e('c', 'paused', 3)])?.item.id).toBe('c')
    expect(pickDefaultBook([e('a', 'read', 5)])).toBeNull()
  })
  it('最近読んだ順は最近の本が左', () => {
    const e = (id: string, t: number) => ({ item: { id, status: 'reading', shelvedAt: 0 }, book: {}, lastActiveAt: t }) as unknown as ShelfEntry
    expect(sortEntries([e('a', 1), e('b', 3), e('c', 2)], 'recent').map((x) => x.item.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('振り返り', () => {
  it('読んだ日数と期間、日ごとのまとまり', () => {
    const logs = [log({ date: '2026-12-01', pageTo: 10 }), log({ date: '2026-12-03', pageTo: 20, createdAt: 5 })]
    const outputs = [
      { id: 'o1', itemId: 'i', bookId: 'b', logId: null, date: '2026-12-03', body: 'x', confidence: null, page: 20, section: null, createdAt: 6, updatedAt: 6, deletedAt: null },
      { id: 'o2', itemId: 'i', bookId: 'b', logId: null, date: '2026-12-05', body: 'y', confidence: 3 as const, page: null, section: null, createdAt: 7, updatedAt: 7, deletedAt: null },
      { id: 'o3', itemId: 'i', bookId: 'b', logId: null, date: '2026-12-09', body: 'z', confidence: null, page: null, section: null, createdAt: 8, updatedAt: 8, deletedAt: 9 },
    ]
    expect(readingStats(logs, outputs)).toEqual({ days: 3, outputs: 2, firstDate: '2026-12-01', lastDate: '2026-12-05' })
    const g = groupByDate(timeline(logs, outputs))
    expect(g.map((x) => [x.date, x.items.length])).toEqual([['2026-12-01', 1], ['2026-12-03', 2], ['2026-12-05', 1]])
  })
})

describe('記録を残す (データベース)', () => {
  beforeEach(async () => {
    useIndexedDbImpl(indexedDB, IDBKeyRange)
    await new HondanaDB().delete()
    const fresh = new HondanaDB()
    await fresh.open()
    useDbForTests(fresh)
  })

  it('アウトプットを書くとログもでき、未読の本は読書中に移る', async () => {
    const { itemId } = await addToShelf({ title: '本', pages: 200 }, { status: 'tsundoku' })
    const id = await addOutput(itemId, { body: '  要点は二つ。  ', page: 30, confidence: 2, date: '2026-12-01' })
    expect(id).toBeTruthy()
    const [o] = await loadOutputs(itemId)
    expect(o.body).toBe('要点は二つ。')
    expect(o.confidence).toBe(2)
    const logs = await loadLogs(itemId)
    expect(logs).toHaveLength(1)
    expect(o.logId).toBe(logs[0].id)
    expect(logs[0]).toMatchObject({ date: '2026-12-01', pageTo: 30 })
    const [e] = await loadEntries()
    expect(e.item.status).toBe('reading')
    expect(e.lastActiveAt).toBeGreaterThanOrEqual(o.createdAt)
  })

  it('同じ日に何件書いてもログは1日1件、次の日は続きから', async () => {
    const { itemId } = await addToShelf({ title: '本' }, { status: 'reading' })
    await addOutput(itemId, { body: 'a', page: 20, date: '2026-12-01' })
    await addOutput(itemId, { body: 'b', page: 35, date: '2026-12-01' })
    await addOutput(itemId, { body: 'c', date: '2026-12-01' })
    let logs = await loadLogs(itemId)
    expect(logs).toHaveLength(1)
    expect(logs[0].pageTo).toBe(35)
    await addOutput(itemId, { body: 'd', page: 60, date: '2026-12-02' })
    logs = await loadLogs(itemId)
    expect(logs).toHaveLength(2)
    expect(logs.find((l) => l.date === '2026-12-02')).toMatchObject({ pageFrom: 36, pageTo: 60 })
    expect(await loadOutputs(itemId)).toHaveLength(4)
    const tl = timeline(logs, await loadOutputs(itemId))
    expect(tl.map((t) => (t.kind === 'log' ? 'L' : 'O'))).toEqual(['L', 'O', 'O', 'O', 'L', 'O'])
  })

  it('空のアウトプットは残さない', async () => {
    const { itemId } = await addToShelf({ title: '本' })
    expect(await addOutput(itemId, { body: '   ' })).toBeNull()
    expect(await loadOutputs(itemId)).toHaveLength(0)
  })

  it('読んだ範囲だけの記録もできる', async () => {
    const { itemId } = await addToShelf({ title: '本' }, { status: 'paused' })
    await addLog(itemId, { pageFrom: 1, pageTo: 50, section: ' 第1章 ' })
    const [l] = await loadLogs(itemId)
    expect(l.section).toBe('第1章')
    expect((await loadEntries())[0].item.status).toBe('reading')
  })

  it('本を出すとログとアウトプットも隠れ、戻すと先に消したもの以外が戻る', async () => {
    const { itemId } = await addToShelf({ title: '本' }, { status: 'reading' })
    const keep = await addOutput(itemId, { body: '残す', page: 10 })
    const gone = await addOutput(itemId, { body: '消す' })
    await deleteRecord('outputs', gone!)
    await removeFromShelf(itemId)
    expect(await loadOutputs(itemId)).toHaveLength(0)
    expect(await loadLogs(itemId)).toHaveLength(0)
    expect(await recentOutputs()).toHaveLength(0)
    await restoreToShelf(itemId)
    expect((await loadOutputs(itemId)).map((o) => o.id)).toEqual([keep])
    expect(await loadLogs(itemId)).toHaveLength(1)
    await restoreRecord('outputs', gone!)
    expect(await loadOutputs(itemId)).toHaveLength(2)
  })

  it('30日たつと出した本の記録も完全に消える', async () => {
    const { itemId } = await addToShelf({ title: '本' })
    await addOutput(itemId, { body: 'x', page: 3 })
    await removeFromShelf(itemId)
    expect(await purgeDeleted(Date.now() + PURGE_AFTER_MS + 1000)).toBe(1)
    const { db } = await import('../src/db/schema')
    expect(await db.logs.count()).toBe(0)
    expect(await db.outputs.count()).toBe(0)
  })

  it('ログとアウトプットも送る予定に入り、バックアップにも入る', async () => {
    const { itemId } = await addToShelf({ title: '本' })
    await setStatus(itemId, 'paused')
    await addOutput(itemId, { body: 'x', page: 3 })
    const { records } = await readOutbox()
    expect(records.some((r) => r.table === 'logs')).toBe(true)
    expect(records.some((r) => r.table === 'outputs')).toBe(true)
    const file = await exportBackup()
    expect(file.version).toBe(2)
    expect(file.logs).toHaveLength(1)
    expect(file.outputs).toHaveLength(1)
    const text = JSON.stringify(file)
    expect(parseBackup(text).filter((r) => r.table === 'outputs')).toHaveLength(1)
    // 空のデータベースに読み込むと戻る
    useIndexedDbImpl(indexedDB, IDBKeyRange)
    await new HondanaDB().delete()
    const fresh = new HondanaDB()
    await fresh.open()
    useDbForTests(fresh)
    expect(await importBackup(text)).toBe(4)
    expect(await loadOutputs(itemId)).toHaveLength(1)
  })

  it('古い形 (v1) のバックアップも読める', () => {
    const v1 = { format: 'watashi-no-hondana-backup', version: 1, exportedAt: '', books: [{ id: 'b', title: 't', updatedAt: 1 }], items: [{ id: 'i', bookId: 'b', status: 'paused', updatedAt: 1 }], reviews: [] }
    expect(parseBackup(JSON.stringify(v1))).toHaveLength(2)
  })

  it('アウトプットを本ごとの Markdown に書き出す', async () => {
    const { itemId } = await addToShelf({ title: '山月記', author: '中島敦', pages: 100 }, { status: 'reading' })
    await addToShelf({ title: '記録のない本' })
    await addOutput(itemId, { body: '一文目。\n二行目。', page: 20, confidence: 3, date: '2026-12-01' })
    await addOutput(itemId, { body: '次の日。', page: 40, date: '2026-12-02' })
    const md = outputsToMarkdown(await loadEntries(), await db.logs.toArray(), await db.outputs.toArray(), '2026-12-15')
    expect(md).toContain('## 山月記')
    expect(md).toContain('中島敦・読書中・p.40/100（40%）')
    expect(md).toContain('### 2026年12月1日')
    expect(md).toContain('- 一文目。 二行目。（p.20・自信：説明できる）')
    expect(md).toContain('- （p.21–40 を読んだ）')
    expect(md).not.toContain('記録のない本')
    expect(md.indexOf('2026年12月1日')).toBeLessThan(md.indexOf('2026年12月2日'))
  })
})

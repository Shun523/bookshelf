import { create } from 'zustand'
import type { SortMode, Status } from '../types'

export type Panel = null | 'add' | 'sort' | 'filter' | 'settings' | 'menu' | 'record'

export interface Toast {
  id: number
  message: string
  actionLabel?: string
  action?: () => void
}

export interface Filter {
  q: string
  minRating: number
  /** 見せる段 (空ならすべて) */
  statuses: Status[]
}

interface UiState {
  sortMode: SortMode
  filter: Filter
  panel: Panel
  /** 開いている本 (棚の記録のid) */
  openId: string | null
  /** 開くときに、すぐ感想のページを出すか (追加直後) */
  openFresh: boolean
  /** 開いたときに出すページ */
  openView: 'review' | 'records'
  /** 書誌を直す画面を開いている本 */
  editId: string | null
  /** 記録の画面で最初に選んでおく本 (null なら最近の本) */
  recordFor: string | null
  toast: Toast | null
  setSort: (m: SortMode) => void
  setFilter: (f: Partial<Filter>) => void
  setPanel: (p: Panel) => void
  openBook: (id: string, fresh?: boolean, view?: 'review' | 'records') => void
  closeBook: () => void
  setEdit: (id: string | null) => void
  openRecord: (itemId?: string | null) => void
  showToast: (t: Omit<Toast, 'id'>) => void
  hideToast: () => void
}

function loadSort(): SortMode {
  try {
    const v = localStorage.getItem('hondana.sort')
    if (v === 'recent' || v === 'shelved' || v === 'finished' || v === 'author' || v === 'color') return v
  } catch {
    /* 保存できない環境 */
  }
  return 'recent'
}

export const useUi = create<UiState>((set) => ({
  sortMode: loadSort(),
  filter: { q: '', minRating: 0, statuses: [] },
  panel: null,
  openId: null,
  openFresh: false,
  openView: 'review',
  editId: null,
  recordFor: null,
  toast: null,
  setSort: (sortMode) => {
    try {
      localStorage.setItem('hondana.sort', sortMode)
    } catch {
      /* noop */
    }
    set({ sortMode })
  },
  setFilter: (f) => set((s) => ({ filter: { ...s.filter, ...f } })),
  setPanel: (panel) => set({ panel }),
  openBook: (openId, fresh = false, openView = 'review') => set({ openId, openFresh: fresh, openView, panel: null }),
  closeBook: () => set({ openId: null, openFresh: false }),
  setEdit: (editId) => set({ editId }),
  openRecord: (itemId = null) => set({ panel: 'record', recordFor: itemId }),
  showToast: (t) => set({ toast: { ...t, id: Date.now() } }),
  hideToast: () => set({ toast: null }),
}))

export function filterActive(f: Filter) {
  return f.q.trim() !== '' || f.minRating > 0 || f.statuses.length > 0
}

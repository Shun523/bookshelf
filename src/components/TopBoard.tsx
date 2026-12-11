import { useEffect, useRef, useState } from 'react'
import { useUi, filterActive } from '../store/ui'
import { CLOUD_ENABLED } from '../config'
import { useAuth } from '../cloud/auth'
import { SORT_LABEL } from '../types'

interface Props {
  name: string
  readOnly?: boolean
  extra?: React.ReactNode
}

/** 天板: 左に本棚の名前の真鍮プレート、右に操作ボタン */
export function TopBoard({ name, readOnly, extra }: Props) {
  const setPanel = useUi((s) => s.setPanel)
  const filter = useUi((s) => s.filter)
  const sortMode = useUi((s) => s.sortMode)
  const userId = useAuth((s) => s.userId)
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const on = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    window.addEventListener('mousedown', on)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('mousedown', on)
      window.removeEventListener('keydown', key)
    }
  }, [menu])
  const go = (p: Parameters<typeof setPanel>[0]) => {
    setMenu(false)
    setPanel(p)
  }
  const fActive = filterActive(filter)
  return (
    <header className="topboard">
      <h1 className="brass name" style={{ margin: 0 }}>
        {name}
      </h1>
      <nav className="tools" aria-label="本棚の操作">
        {extra}
        {!readOnly && (
          <button type="button" className="tool primary wide" onClick={() => setPanel('add')}>
            ＋ 本を追加
          </button>
        )}
        <button type="button" className="tool wide" aria-pressed={fActive} onClick={() => setPanel('filter')}>
          絞り込み{fActive && <span className="dot" />}
        </button>
        <button type="button" className="tool wide" onClick={() => setPanel('sort')} title={SORT_LABEL[sortMode]}>
          並べ方
        </button>
        {!readOnly && (
          <button type="button" className="tool wide" onClick={() => setPanel('share')}>
            共有
          </button>
        )}
        <div className="rel" ref={menuRef}>
          <button type="button" className="tool icon" aria-label="メニュー" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            ☰
          </button>
          {menu && (
            <div className="menu-pop" role="menu">
              <div className="narrow">
                <button type="button" role="menuitem" onClick={() => go('filter')}>
                  絞り込み{fActive && '（絞り込み中）'}
                </button>
                <button type="button" role="menuitem" onClick={() => go('sort')}>
                  並べ方（{SORT_LABEL[sortMode]}）
                </button>
                {!readOnly && (
                  <button type="button" role="menuitem" onClick={() => go('share')}>
                    共有
                  </button>
                )}
                <hr />
              </div>
              {CLOUD_ENABLED && userId && (
                <button type="button" role="menuitem" onClick={() => go('saved')}>
                  覚えた本棚
                </button>
              )}
              {readOnly ? (
                <button type="button" role="menuitem" onClick={() => (location.href = '/')}>
                  自分の本棚へ
                </button>
              ) : (
                <button type="button" role="menuitem" onClick={() => go('settings')}>
                  設定・バックアップ
                </button>
              )}
            </div>
          )}
        </div>
      </nav>
    </header>
  )
}

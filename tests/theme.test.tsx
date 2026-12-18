import { describe, it, expect, afterEach, beforeAll } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { applyTheme, currentTheme } from '../src/theme'
import { ThemeScene } from '../src/components/ThemeScene'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
beforeAll(() => {
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

let root: Root | null = null
function render(el: React.ReactElement) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root!.render(el))
  return { container }
}

afterEach(() => {
  if (root) act(() => root!.unmount())
  root = null
  document.body.innerHTML = ''
  history.replaceState(null, '', '/')
  delete document.documentElement.dataset.theme
  document.documentElement.classList.remove('t')
})

describe('テーマ', () => {
  it('何も指定しなければ木の本棚のまま', () => {
    expect(currentTheme()).toBe('classic')
    applyTheme()
    expect(document.documentElement.dataset.theme).toBe('classic')
    expect(document.documentElement.classList.contains('t')).toBe(false)
  })

  it('?theme= で切り替えられ、知らない名前は無視する', () => {
    history.replaceState(null, '', '/?theme=dusk')
    expect(currentTheme()).toBe('dusk')
    applyTheme()
    expect(document.documentElement.classList.contains('t')).toBe(true)
    history.replaceState(null, '', '/?theme=nope')
    expect(currentTheme()).toBe('classic')
  })

  it('記録すると、そのテーマの演出が出て、しばらくして消える', async () => {
    history.replaceState(null, '', '/?theme=night')
    const { container } = render(<ThemeScene />)
    const video = container.querySelector<HTMLVideoElement>('.scene-night video.scene-video')
    expect(video?.getAttribute('src')).toMatch(/\.mp4$/)
    expect(video?.muted).toBe(true)
    expect(container.querySelector('.burst')).toBeNull()
    act(() => {
      window.dispatchEvent(new CustomEvent('hondana:recorded'))
    })
    expect(container.querySelector('.burst-night .burst-word')).not.toBeNull()
    await act(() => new Promise((r) => setTimeout(r, 1900)))
    expect(container.querySelector('.burst')).toBeNull()
  })

  it('classic では景色も演出も描かない', () => {
    const { container } = render(<ThemeScene />)
    act(() => {
      window.dispatchEvent(new CustomEvent('hondana:recorded'))
    })
    expect(container.innerHTML).toBe('')
  })
})

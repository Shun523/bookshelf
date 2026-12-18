// 見た目のテーマ。ビルドのときに VITE_THEME で決める (比べるために ?theme= でも切り替えられる)
export type ThemeName = 'classic' | 'library' | 'cel' | 'starry'

export const THEMES: Record<ThemeName, { label: string; themeColor: string; fonts?: string }> = {
  classic: { label: '木の本棚', themeColor: '#3b2414' },
  library: {
    label: '放課後の図書室',
    themeColor: '#9ccbf0',
    fonts: 'family=Zen+Maru+Gothic:wght@500;700&family=Klee+One:wght@600',
  },
  cel: {
    label: 'セル画ポップ',
    themeColor: '#3fa9f5',
    fonts: 'family=M+PLUS+Rounded+1c:wght@500;800',
  },
  starry: {
    label: '星空と魔法の本',
    themeColor: '#1b1740',
    fonts: 'family=Zen+Maru+Gothic:wght@500;700',
  },
}

function isTheme(v: unknown): v is ThemeName {
  return typeof v === 'string' && v in THEMES
}

export function currentTheme(): ThemeName {
  try {
    const q = new URL(location.href).searchParams.get('theme')
    if (isTheme(q)) return q
  } catch {
    /* noop */
  }
  const env = import.meta.env.VITE_THEME
  return isTheme(env) ? env : 'classic'
}

/** <html data-theme> と、ブラウザの上の色、テーマの文字を用意する */
export function applyTheme(theme: ThemeName = currentTheme()) {
  const root = document.documentElement
  root.dataset.theme = theme
  root.classList.toggle('t', theme !== 'classic')
  const t = THEMES[theme]
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.themeColor)
  if (t.fonts && !document.getElementById('theme-fonts')) {
    const l = document.createElement('link')
    l.id = 'theme-fonts'
    l.rel = 'stylesheet'
    l.href = `https://fonts.googleapis.com/css2?${t.fonts}&display=swap`
    document.head.appendChild(l)
  }
  return theme
}

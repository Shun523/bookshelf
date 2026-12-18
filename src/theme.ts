// 見た目のテーマ。ビルドのときに VITE_THEME で決める (比べるために ?theme= でも切り替えられる)
export type ThemeName = 'classic' | 'sky' | 'dusk' | 'night'

export interface ThemeInfo {
  label: string
  themeColor: string
  /** Google Fonts の family= の並び */
  fonts?: string
  /** 背景に流す動画 (MotionSites の無料の背景動画)。読めないときは CSS で描いた絵のまま */
  video?: string
  /** 見出しの下に添える一言 */
  tagline?: string
}

export const THEMES: Record<ThemeName, ThemeInfo> = {
  classic: { label: '木の本棚', themeColor: '#3b2414' },
  sky: {
    label: '夏空',
    themeColor: '#1d5fb0',
    fonts: 'family=Dela+Gothic+One&family=Shippori+Mincho+B1:wght@600;800&family=Zen+Kaku+Gothic+New:wght@400;500;700',
    video: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261122_033343_9a944924-7856-4b37-944c-07ab73ecf699.mp4',
    tagline: '読んだところを、ひとことずつ空へ。',
  },
  dusk: {
    label: '放課後',
    themeColor: '#1c1209',
    fonts: 'family=Shippori+Mincho+B1:wght@600;800&family=Zen+Kaku+Gothic+New:wght@400;500;700',
    video: 'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/6b0bd33e-2a03-471d-b61d-3d49f25ca16f.mp4',
    tagline: '西日の階段で、つづきを読む。',
  },
  night: {
    label: '星降る丘',
    themeColor: '#0d1730',
    fonts: 'family=Kaisei+Decol:wght@700&family=Shippori+Mincho+B1:wght@600;800&family=Zen+Maru+Gothic:wght@500;700',
    video: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260407_043131_ebe2f0b5-9acc-4a4f-b2c1-7297f1a3beb9.mp4',
    tagline: '流れ星のように、読んだことを残す。',
  },
}

function isTheme(v: unknown): v is ThemeName {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(THEMES, v)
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

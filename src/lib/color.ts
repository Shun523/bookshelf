export interface Hsl { h: number; s: number; l: number }

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

export function rgbToHsl(r: number, g: number, b: number): Hsl {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return { h: h * 60, s, l }
}

export function hexToHsl(hex: string): Hsl | null {
  const rgb = hexToRgb(hex)
  return rgb ? rgbToHsl(...rgb) : null
}

/** 相対輝度 (WCAG) */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 地色の明るさから、背表紙の文字を白か黒にする */
export function textColorOn(bg: string): string {
  return luminance(bg) > 0.3 ? '#1f150c' : '#f6ecd8'
}

/** 色を明るく(+)・暗く(-)する */
export function shade(hex: string, amount: number): string {
  const rgb = hexToRgb(hex)
  if (!rgb) return hex
  const t = amount < 0 ? 0 : 255
  const p = Math.abs(amount)
  return rgbToHex(...(rgb.map((v) => v + (t - v) * p) as [number, number, number]))
}

/**
 * 背表紙の色順の鍵。赤 → 橙 → 黄 → 緑 → 青 → 紫 と色相で並べ、
 * 彩りの少ない色 (白・灰・黒) は最後に明るい順で置くので、右端が黒になる。
 */
export function colorSortKey(hex: string | null | undefined): number {
  const hsl = hex ? hexToHsl(hex) : null
  if (!hsl) return 10_000
  const achromatic = hsl.s < 0.15 || hsl.l < 0.12 || hsl.l > 0.93
  if (achromatic) return 1000 + (1 - hsl.l) * 100
  // 345°以上の赤は先頭の赤とまとめる
  const h = hsl.h >= 345 ? hsl.h - 360 : hsl.h
  return h + 15 // 0..375 程度
}

/**
 * 画像のピクセルから主な色を取り出す。
 * 彩りのある色を重く数え、白い余白や黒い文字に引っぱられにくくする。
 */
export function dominantColor(data: Uint8ClampedArray | Uint8Array, step = 4): string | null {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i + 3 < data.length; i += 4 * step) {
    const a = data[i + 3]
    if (a < 128) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const { s, l } = rgbToHsl(r, g, b)
    if (l > 0.94 || l < 0.04) continue
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const w = 1 + s * 3
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    e.n += w; e.r += r * w; e.g += g * w; e.b += b * w
    buckets.set(key, e)
  }
  let best: { n: number; r: number; g: number; b: number } | null = null
  for (const e of buckets.values()) if (!best || e.n > best.n) best = e
  if (!best) return null
  return rgbToHex(best.r / best.n, best.g / best.n, best.b / best.n)
}

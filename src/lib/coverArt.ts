// グリム童話の古書のような表紙を 2D の canvas に描く。
// 同じ図柄を「色」「凹凸」「金属かどうか・つや」の3枚に描き分け、3D の本の表紙に貼る。
// 3D が使えないときや、本を開いたときの表紙には「色」の1枚をそのまま使う。
import type { Book } from '../types'
import type { SpineLook } from './spine'
import { hashString } from './spine'

export const ART_W = 600
export const ART_H = 870

type Layer = 'color' | 'bump' | 'pbr'

export type Emblem = 'crown' | 'moon' | 'key' | 'rose' | 'apple' | 'star' | 'bird'
const EMBLEMS: Emblem[] = ['crown', 'moon', 'key', 'rose', 'apple', 'star', 'bird']

export const COVER_FONT = '"Shippori Mincho B1", "Hiragino Mincho ProN", "Yu Mincho", serif'

export function emblemFor(book: Pick<Book, 'title'>): Emblem {
  return EMBLEMS[hashString(book.title || '無題') % EMBLEMS.length]
}

export function hasClasp(book: Pick<Book, 'title'>): boolean {
  return (hashString((book.title || '') + '留め金') & 3) !== 0
}

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return [92, 40, 30]
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** 布の色を、使い込んだ革の色に寄せる (少し暗く、少し赤みを足す) */
export function leatherRgb(color: string): [number, number, number] {
  const [r, g, b] = hexToRgb(color)
  const k = 0.78
  return [Math.round(r * k + 10), Math.round(g * k + 4), Math.round(b * k)]
}

const rgb = (c: [number, number, number], d = 0) =>
  `rgb(${Math.max(0, Math.min(255, c[0] + d))},${Math.max(0, Math.min(255, c[1] + d))},${Math.max(0, Math.min(255, c[2] + d))})`

/** 金箔の塗り。layer ごとに意味が違う */
function goldPaint(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number) {
  if (layer === 'bump') return '#e6e6e6'
  if (layer === 'pbr') return 'rgb(0,70,255)' // G=つや(低いほど光る) B=金属
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#fff0b5')
  g.addColorStop(0.22, '#e2b552')
  g.addColorStop(0.45, '#9a6b22')
  g.addColorStop(0.62, '#f1d27a')
  g.addColorStop(0.8, '#b8862f')
  g.addColorStop(1, '#ffe7a0')
  return g
}

/** 型押し (金を使わない凹んだ線) */
function blindPaint(layer: Layer, base: [number, number, number]) {
  if (layer === 'bump') return '#4a4a4a'
  if (layer === 'pbr') return 'rgb(0,150,0)'
  return rgb(base, -38)
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/** jsdom などで canvas が描けないときは null */
export function canDraw(): boolean {
  if (typeof document === 'undefined') return false
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false
  try {
    return !!canvas(1, 1).getContext('2d')
  } catch {
    return false
  }
}

// ─── 飾りの形 ─────────────────────────────────────────

function cornerFleuron(ctx: CanvasRenderingContext2D, s: number) {
  // 原点が角。x, y とも正の向きへ伸びる渦巻き
  ctx.beginPath()
  // 角の菱形
  ctx.moveTo(0, -s * 0.16)
  ctx.lineTo(s * 0.16, 0)
  ctx.lineTo(0, s * 0.16)
  ctx.lineTo(-s * 0.16, 0)
  ctx.closePath()
  ctx.fill()
  ctx.lineWidth = s * 0.05
  ctx.lineCap = 'round'
  for (const flip of [false, true]) {
    ctx.save()
    if (flip) {
      ctx.transform(0, 1, 1, 0, 0, 0)
    }
    ctx.beginPath()
    ctx.moveTo(s * 0.18, 0)
    ctx.bezierCurveTo(s * 0.5, -s * 0.02, s * 0.7, s * 0.2, s * 0.55, s * 0.32)
    ctx.bezierCurveTo(s * 0.45, s * 0.4, s * 0.34, s * 0.3, s * 0.42, s * 0.22)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(s * 0.62, s * 0.05)
    ctx.bezierCurveTo(s * 0.8, s * 0.02, s * 0.95, s * 0.06, s * 1.05, s * 0.02)
    ctx.stroke()
    // 葉
    ctx.beginPath()
    ctx.ellipse(s * 0.82, s * 0.1, s * 0.09, s * 0.035, 0.35, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  ctx.beginPath()
  ctx.arc(s * 0.3, s * 0.3, s * 0.06, 0, Math.PI * 2)
  ctx.fill()
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, points = 5, inner = 0.45) {
  ctx.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? r : r * inner
    const a = -Math.PI / 2 + (i * Math.PI) / points
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
}

function drawEmblem(ctx: CanvasRenderingContext2D, kind: Emblem, cx: number, cy: number, s: number, hole: string | CanvasGradient) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  switch (kind) {
    case 'crown': {
      ctx.beginPath()
      ctx.moveTo(cx - s * 0.5, cy + s * 0.3)
      ctx.lineTo(cx - s * 0.55, cy - s * 0.2)
      ctx.lineTo(cx - s * 0.25, cy + s * 0.02)
      ctx.lineTo(cx, cy - s * 0.38)
      ctx.lineTo(cx + s * 0.25, cy + s * 0.02)
      ctx.lineTo(cx + s * 0.55, cy - s * 0.2)
      ctx.lineTo(cx + s * 0.5, cy + s * 0.3)
      ctx.closePath()
      ctx.fill()
      ctx.fillRect(cx - s * 0.52, cy + s * 0.36, s * 1.04, s * 0.12)
      for (const [x, y] of [[-0.55, -0.27], [0, -0.46], [0.55, -0.27]]) {
        ctx.beginPath()
        ctx.arc(cx + x * s, cy + y * s, s * 0.08, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = hole
      for (const x of [-0.25, 0, 0.25]) {
        ctx.beginPath()
        ctx.arc(cx + x * s, cy + s * 0.19, s * 0.05, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'moon': {
      ctx.beginPath()
      ctx.arc(cx - s * 0.05, cy, s * 0.42, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = hole
      ctx.beginPath()
      ctx.arc(cx + s * 0.13, cy - s * 0.08, s * 0.36, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'key': {
      ctx.lineWidth = s * 0.1
      ctx.beginPath()
      ctx.arc(cx - s * 0.38, cy, s * 0.2, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx - s * 0.38, cy, s * 0.07, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillRect(cx - s * 0.2, cy - s * 0.05, s * 0.72, s * 0.1)
      ctx.fillRect(cx + s * 0.3, cy, s * 0.08, s * 0.22)
      ctx.fillRect(cx + s * 0.44, cy, s * 0.08, s * 0.16)
      break
    }
    case 'rose': {
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
        ctx.beginPath()
        ctx.arc(cx + Math.cos(a) * s * 0.2, cy - s * 0.08 + Math.sin(a) * s * 0.2, s * 0.17, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = hole
      ctx.beginPath()
      ctx.arc(cx, cy - s * 0.08, s * 0.1, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'apple': {
      ctx.beginPath()
      ctx.moveTo(cx, cy - s * 0.22)
      ctx.bezierCurveTo(cx - s * 0.2, cy - s * 0.4, cx - s * 0.55, cy - s * 0.3, cx - s * 0.48, cy + s * 0.08)
      ctx.bezierCurveTo(cx - s * 0.42, cy + s * 0.42, cx - s * 0.12, cy + s * 0.5, cx, cy + s * 0.4)
      ctx.bezierCurveTo(cx + s * 0.12, cy + s * 0.5, cx + s * 0.42, cy + s * 0.42, cx + s * 0.48, cy + s * 0.08)
      ctx.bezierCurveTo(cx + s * 0.55, cy - s * 0.3, cx + s * 0.2, cy - s * 0.4, cx, cy - s * 0.22)
      ctx.fill()
      ctx.lineWidth = s * 0.06
      ctx.beginPath()
      ctx.moveTo(cx, cy - s * 0.2)
      ctx.quadraticCurveTo(cx + s * 0.02, cy - s * 0.4, cx + s * 0.1, cy - s * 0.5)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(cx + s * 0.22, cy - s * 0.42, s * 0.14, s * 0.06, -0.5, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'star': {
      star(ctx, cx, cy, s * 0.42, 5, 0.42)
      star(ctx, cx - s * 0.55, cy - s * 0.32, s * 0.1, 4, 0.35)
      star(ctx, cx + s * 0.56, cy + s * 0.3, s * 0.08, 4, 0.35)
      break
    }
    case 'bird': {
      ctx.beginPath()
      ctx.moveTo(cx - s * 0.55, cy + s * 0.05)
      ctx.quadraticCurveTo(cx - s * 0.2, cy - s * 0.05, cx - s * 0.05, cy - s * 0.42)
      ctx.quadraticCurveTo(cx + s * 0.02, cy - s * 0.12, cx + s * 0.12, cy - s * 0.04)
      ctx.quadraticCurveTo(cx + s * 0.4, cy - s * 0.12, cx + s * 0.55, cy - s * 0.02)
      ctx.lineTo(cx + s * 0.36, cy + s * 0.06)
      ctx.quadraticCurveTo(cx + s * 0.1, cy + s * 0.3, cx - s * 0.2, cy + s * 0.2)
      ctx.lineTo(cx - s * 0.5, cy + s * 0.36)
      ctx.lineTo(cx - s * 0.38, cy + s * 0.12)
      ctx.closePath()
      ctx.fill()
      break
    }
  }
  ctx.restore()
}

/** 横書きの書名を、幅に収まるように折り返して大きさを決める */
function layoutTitle(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, start: number) {
  const chars = Array.from(text || '無題')
  for (let size = start; size >= 22; size -= 2) {
    ctx.font = `800 ${size}px ${COVER_FONT}`
    const lines: string[] = []
    let cur = ''
    for (const ch of chars) {
      const next = cur + ch
      if (ctx.measureText(next).width > maxW && cur) {
        lines.push(cur)
        cur = ch
      } else cur = next
    }
    if (cur) lines.push(cur)
    const lh = size * 1.28
    if (lines.length <= 3 && lines.length * lh <= maxH) return { size, lines, lh }
  }
  ctx.font = `800 22px ${COVER_FONT}`
  return { size: 22, lines: [chars.slice(0, 10).join('') + '…'], lh: 28 }
}

function archedPlate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w / 2
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x, y + r)
  ctx.arc(x + r, y + r, r, Math.PI, 0)
  ctx.lineTo(x + w, y + h)
  ctx.closePath()
}

/** 書名の入る飾り枠 (両端が内側にえぐれた札) */
function cartouche(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const n = Math.min(w, h) * 0.14
  ctx.beginPath()
  ctx.moveTo(x + n, y)
  ctx.lineTo(x + w - n, y)
  ctx.arc(x + w, y, n, Math.PI, Math.PI / 2, true)
  ctx.lineTo(x + w, y + h - n)
  ctx.arc(x + w, y + h, n, -Math.PI / 2, Math.PI, true)
  ctx.lineTo(x + n, y + h)
  ctx.arc(x, y + h, n, 0, -Math.PI / 2, true)
  ctx.lineTo(x, y + n)
  ctx.arc(x, y, n, Math.PI / 2, 0, true)
  ctx.closePath()
}

/** 金の角金具と留め金 (色の1枚だけに、光の当たり方まで描く) */
function drawHardware(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, clasp: boolean) {
  const L = W * 0.17
  const metal = (x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, '#fff3c4')
    g.addColorStop(0.3, '#e0b04e')
    g.addColorStop(0.62, '#8c5f1c')
    g.addColorStop(1, '#d8a94a')
    return g
  }
  const corners: [number, number, number, number][] = [
    [W, 0, -1, 1],
    [W, H, -1, -1],
    [0, 0, 1, 1],
    [0, H, 1, -1],
  ]
  for (const [x, y, sx, sy] of corners) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(sx, sy)
    ctx.shadowColor = 'rgba(0,0,0,.55)'
    ctx.shadowBlur = 8 * k
    ctx.shadowOffsetX = 2 * k * sx
    ctx.shadowOffsetY = 3 * k * sy
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(L, 0)
    ctx.quadraticCurveTo(L * 0.38, L * 0.38, 0, L)
    ctx.closePath()
    ctx.fillStyle = metal(0, 0, L, L)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.lineWidth = 2.2 * k
    ctx.strokeStyle = 'rgba(70,40,5,.8)'
    ctx.stroke()
    // 面取りの光
    ctx.beginPath()
    ctx.moveTo(L - 10 * k, 5 * k)
    ctx.quadraticCurveTo(L * 0.38, L * 0.38 - 4 * k, 5 * k, L - 10 * k)
    ctx.lineWidth = 2 * k
    ctx.strokeStyle = 'rgba(255,248,215,.75)'
    ctx.stroke()
    // 彫りの葉
    ctx.strokeStyle = 'rgba(90,55,10,.7)'
    ctx.lineWidth = 1.6 * k
    ctx.beginPath()
    ctx.moveTo(8 * k, 8 * k)
    ctx.quadraticCurveTo(L * 0.28, L * 0.12, L * 0.5, L * 0.08)
    ctx.moveTo(8 * k, 8 * k)
    ctx.quadraticCurveTo(L * 0.12, L * 0.28, L * 0.08, L * 0.5)
    ctx.stroke()
    // 鋲
    const r = 6 * k
    const rx = L * 0.24
    const g = ctx.createRadialGradient(rx - r * 0.4, rx - r * 0.4, 0, rx, rx, r)
    g.addColorStop(0, '#fffbe6')
    g.addColorStop(0.5, '#c8963c')
    g.addColorStop(1, '#5c3a0c')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(rx, rx, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  if (!clasp) return
  const cy = H * 0.53
  const sh = H * 0.075
  const x0 = W * 0.8
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.6)'
  ctx.shadowBlur = 10 * k
  ctx.shadowOffsetY = 4 * k
  const sg = ctx.createLinearGradient(0, cy - sh / 2, 0, cy + sh / 2)
  sg.addColorStop(0, '#4a2a17')
  sg.addColorStop(0.5, '#2e180b')
  sg.addColorStop(1, '#1d0f06')
  ctx.fillStyle = sg
  ctx.beginPath()
  ctx.moveTo(W, cy - sh / 2)
  ctx.lineTo(x0 + sh * 0.3, cy - sh / 2)
  ctx.quadraticCurveTo(x0, cy, x0 + sh * 0.3, cy + sh / 2)
  ctx.lineTo(W, cy + sh / 2)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  // ステッチ
  ctx.save()
  ctx.setLineDash([6 * k, 5 * k])
  ctx.strokeStyle = 'rgba(235,205,150,.55)'
  ctx.lineWidth = 1.6 * k
  for (const dy of [-sh / 2 + 6 * k, sh / 2 - 6 * k]) {
    ctx.beginPath()
    ctx.moveTo(x0 + sh * 0.35, cy + dy)
    ctx.lineTo(W, cy + dy)
    ctx.stroke()
  }
  ctx.restore()
  // 金の留め具
  const pw = W * 0.105
  const ph = H * 0.12
  const px = x0 + W * 0.035
  const py = cy - ph / 2
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.6)'
  ctx.shadowBlur = 9 * k
  ctx.shadowOffsetX = 2 * k
  ctx.shadowOffsetY = 4 * k
  ctx.fillStyle = metal(px, py, px + pw, py + ph)
  ctx.beginPath()
  ctx.roundRect(px, py, pw, ph, 8 * k)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(70,40,5,.85)'
  ctx.lineWidth = 2 * k
  ctx.beginPath()
  ctx.roundRect(px, py, pw, ph, 8 * k)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,246,210,.7)'
  ctx.lineWidth = 1.6 * k
  ctx.beginPath()
  ctx.roundRect(px + 5 * k, py + 5 * k, pw - 10 * k, ph - 10 * k, 5 * k)
  ctx.stroke()
  // 鍵穴
  ctx.fillStyle = '#1a0d03'
  ctx.beginPath()
  ctx.arc(px + pw / 2, cy - 6 * k, 7 * k, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(px + pw / 2 - 4 * k, cy - 4 * k)
  ctx.lineTo(px + pw / 2 + 4 * k, cy - 4 * k)
  ctx.lineTo(px + pw / 2 + 6 * k, cy + 16 * k)
  ctx.lineTo(px + pw / 2 - 6 * k, cy + 16 * k)
  ctx.closePath()
  ctx.fill()
}

interface ArtInput {
  book: Pick<Book, 'title' | 'author'>
  look: SpineLook
  /** CORS で読めた表紙画像 (あれば中央の額に入れる) */
  plate?: HTMLImageElement | null
}

function drawLayer(c: HTMLCanvasElement, layer: Layer, { book, look, plate }: ArtInput) {
  const ctx = c.getContext('2d')!
  const W = c.width
  const H = c.height
  const k = W / ART_W
  const base = leatherRgb(look.color)
  const rnd = mulberry(hashString(book.title + (book.author ?? '')))
  const gold = goldPaint(ctx, layer, W, H)
  const blind = blindPaint(layer, base)

  // ── 地の革
  if (layer === 'color') ctx.fillStyle = rgb(base)
  else if (layer === 'bump') ctx.fillStyle = '#808080'
  else ctx.fillStyle = 'rgb(0,200,0)'
  ctx.fillRect(0, 0, W, H)

  if (layer !== 'pbr') {
    // まだら
    for (let i = 0; i < 46; i++) {
      const x = rnd() * W
      const y = rnd() * H
      const r = (40 + rnd() * 120) * k
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      const light = rnd() > 0.5
      const a = layer === 'color' ? 0.07 + rnd() * 0.07 : 0.1
      g.addColorStop(0, light ? `rgba(255,235,200,${a})` : `rgba(0,0,0,${a * 1.4})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // 細かいしぼ
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * W
      const y = rnd() * H
      const light = rnd() > 0.55
      ctx.fillStyle = light ? `rgba(255,240,215,${layer === 'color' ? 0.05 : 0.18})` : `rgba(0,0,0,${layer === 'color' ? 0.08 : 0.22})`
      ctx.beginPath()
      ctx.ellipse(x, y, (0.8 + rnd() * 2.2) * k, (0.6 + rnd() * 1.4) * k, rnd() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    // すり切れた細い傷
    ctx.lineCap = 'round'
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W
      const y = rnd() * H
      const a = rnd() * Math.PI
      const l = (10 + rnd() * 40) * k
      ctx.strokeStyle = layer === 'color' ? 'rgba(255,225,190,.08)' : 'rgba(0,0,0,.3)'
      ctx.lineWidth = (0.8 + rnd()) * k
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
      ctx.stroke()
    }
  }

  // ── 背の側の溝 (表紙の開く折り目)
  ctx.fillStyle = layer === 'bump' ? '#3a3a3a' : layer === 'pbr' ? 'rgb(0,215,0)' : 'rgba(0,0,0,.35)'
  ctx.fillRect(W * 0.055, 0, 5 * k, H)

  // ── 型押しの内枠
  ctx.strokeStyle = blind
  ctx.lineWidth = 3 * k
  ctx.strokeRect(W * 0.17, H * 0.155, W * 0.66, H * 0.69)

  // ── 金の二重枠と点線
  const m1 = W * 0.085
  const m2 = W * 0.115
  ctx.strokeStyle = gold
  ctx.fillStyle = gold
  ctx.lineWidth = 7 * k
  ctx.strokeRect(m1, m1 * 0.95, W - m1 * 2, H - m1 * 1.9)
  ctx.lineWidth = 2.5 * k
  ctx.strokeRect(m2, m2 * 0.95 + 2 * k, W - m2 * 2, H - m2 * 1.9 - 4 * k)
  const dotR = 2.6 * k
  const dm = (m1 + m2) / 2
  for (let x = dm + 18 * k; x < W - dm - 12 * k; x += 15 * k) {
    for (const y of [dm * 0.97, H - dm * 0.97]) {
      ctx.beginPath()
      ctx.arc(x, y, dotR, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  for (let y = dm + 18 * k; y < H - dm - 12 * k; y += 15 * k) {
    for (const x of [dm, W - dm]) {
      ctx.beginPath()
      ctx.arc(x, y, dotR, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // ── 四隅の唐草
  const fs = 118 * k
  const corners: [number, number, number, number][] = [
    [m2, m2 * 0.95 + 2 * k, 1, 1],
    [W - m2, m2 * 0.95 + 2 * k, -1, 1],
    [m2, H - m2 * 0.95 - 2 * k, 1, -1],
    [W - m2, H - m2 * 0.95 - 2 * k, -1, -1],
  ]
  for (const [x, y, sx, sy] of corners) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(sx, sy)
    ctx.fillStyle = gold
    ctx.strokeStyle = gold
    cornerFleuron(ctx, fs)
    ctx.restore()
  }

  // ── 上の図柄 (表紙画像があれば額に入れる)
  const hole = layer === 'color' ? rgb(base) : layer === 'bump' ? '#808080' : 'rgb(0,200,0)'
  const cx = W / 2
  let titleTop = H * 0.43
  if (plate) {
    const pw = W * 0.46
    const ph = H * 0.33
    const px = cx - pw / 2
    const py = H * 0.16
    ctx.save()
    archedPlate(ctx, px, py, pw, ph)
    ctx.clip()
    if (layer === 'color') {
      const s = Math.max(pw / plate.naturalWidth, ph / plate.naturalHeight)
      const iw = plate.naturalWidth * s
      const ih = plate.naturalHeight * s
      ctx.drawImage(plate, cx - iw / 2, py + ph / 2 - ih / 2, iw, ih)
      ctx.fillStyle = 'rgba(120,80,30,.18)'
      ctx.fillRect(px, py, pw, ph)
    } else {
      ctx.fillStyle = layer === 'bump' ? '#9a9a9a' : 'rgb(0,120,0)'
      ctx.fillRect(px, py, pw, ph)
    }
    ctx.restore()
    ctx.strokeStyle = gold
    ctx.lineWidth = 6 * k
    archedPlate(ctx, px, py, pw, ph)
    ctx.stroke()
    titleTop = H * 0.53
  } else {
    ctx.fillStyle = gold
    ctx.strokeStyle = gold
    drawEmblem(ctx, emblemFor(book), cx, H * 0.29, W * 0.2, hole)
    // 図柄のまわりの光輪
    ctx.lineWidth = 2 * k
    ctx.beginPath()
    ctx.arc(cx, H * 0.29, W * 0.155, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(cx + Math.cos(a) * W * 0.175, H * 0.29 + Math.sin(a) * W * 0.175, 2.4 * k, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // ── 書名の札
  const tw = W * 0.56
  const th = H * (plate ? 0.17 : 0.2)
  const tx = cx - tw / 2
  ctx.strokeStyle = gold
  ctx.lineWidth = 4 * k
  cartouche(ctx, tx, titleTop, tw, th)
  ctx.stroke()
  ctx.lineWidth = 1.6 * k
  cartouche(ctx, tx + 9 * k, titleTop + 9 * k, tw - 18 * k, th - 18 * k)
  ctx.stroke()

  const { size, lines, lh } = layoutTitle(ctx, book.title, tw - 50 * k, th - 34 * k, Math.round(54 * k))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `800 ${size}px ${COVER_FONT}`
  const ty0 = titleTop + th / 2 - ((lines.length - 1) * lh) / 2
  lines.forEach((line, i) => {
    const y = ty0 + i * lh
    if (layer === 'color') {
      ctx.fillStyle = 'rgba(20,8,0,.55)'
      ctx.fillText(line, cx + 1.6 * k, y + 2 * k)
    }
    ctx.fillStyle = gold
    ctx.fillText(line, cx, y)
  })

  // ── 線と菱形
  const ry = titleTop + th + 34 * k
  ctx.fillStyle = gold
  ctx.fillRect(cx - W * 0.2, ry - 1.2 * k, W * 0.4, 2.4 * k)
  ctx.beginPath()
  ctx.moveTo(cx, ry - 9 * k)
  ctx.lineTo(cx + 9 * k, ry)
  ctx.lineTo(cx, ry + 9 * k)
  ctx.lineTo(cx - 9 * k, ry)
  ctx.closePath()
  ctx.fill()

  // ── 著者
  if (book.author) {
    let as = Math.round(28 * k)
    ctx.font = `600 ${as}px ${COVER_FONT}`
    while (ctx.measureText(book.author).width > W * 0.56 && as > 16) {
      as -= 2
      ctx.font = `600 ${as}px ${COVER_FONT}`
    }
    const ay = ry + 46 * k
    if (layer === 'color') {
      ctx.fillStyle = 'rgba(20,8,0,.5)'
      ctx.fillText(book.author, cx + 1.2 * k, ay + 1.5 * k)
    }
    ctx.fillStyle = gold
    ctx.fillText(book.author, cx, ay)
  }

  // ── 下の小さな飾り
  ctx.fillStyle = gold
  const by = H * 0.85
  star(ctx, cx, by, 13 * k, 4, 0.32)
  for (const dx of [-30, 30]) {
    ctx.beginPath()
    ctx.arc(cx + dx * k, by, 4 * k, 0, Math.PI * 2)
    ctx.fill()
  }

  // ── 縁の陰り (色だけ)
  if (layer === 'color') {
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(10,4,0,.5)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, W, H)
    // 角のすり減り
    for (const [x, y] of [[W, 0], [W, H], [0, 0], [0, H]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, 60 * k)
      g.addColorStop(0, 'rgba(255,225,180,.18)')
      g.addColorStop(1, 'rgba(255,225,180,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - 60 * k, y - 60 * k, 120 * k, 120 * k)
    }
    drawHardware(ctx, W, H, k, hasClasp(book))
  }
}

export function drawCoverColor(input: ArtInput, w = ART_W, h = ART_H): HTMLCanvasElement {
  const c = canvas(w, h)
  drawLayer(c, 'color', input)
  return c
}

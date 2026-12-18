import type { CSSProperties } from 'react'
import type { Book } from '../types'
import type { SpineLook } from '../lib/spine'
import { leatherRgb } from '../lib/coverArt'
import { CoverFace } from './Cover'

/**
 * 棚の本を、革装の古書の立体として組む (CSS の 3D 変形)。
 * 表紙・丸背・金の天・小口・裏表紙の5面を組み、少し斜めに置く。触れると正面を向く。
 */
export function Book3D({ book, look, width, height }: { book: Book; look: SpineLook; width: number; height: number }) {
  const w = Math.round(width * 0.92)
  const t = Math.round(Math.min(height * 0.22, Math.max(height * 0.11, (look.thicknessMm / look.heightMm) * height * 2.2)))
  const [r, g, b] = leatherRgb(look.color)
  const style = {
    '--w': `${w}px`,
    '--h': `${height}px`,
    '--t': `${t}px`,
    '--leather': `rgb(${r},${g},${b})`,
    '--leather-dark': `rgb(${Math.round(r * 0.55)},${Math.round(g * 0.55)},${Math.round(b * 0.55)})`,
  } as CSSProperties
  return (
    <div className="tome-wrap" style={style}>
      <div className="tome-shadow" aria-hidden="true" />
      <div className="tome" aria-hidden="true">
        <div className="tf tf-back" />
        <div className="tf tf-edge" />
        <div className="tf tf-top" />
        <div className="tf tf-spine">
          <i />
        </div>
        <div className="tf tf-front">
          <CoverFace book={book} look={look} />
          <i className="tf-light" />
        </div>
      </div>
    </div>
  )
}

import { useEffect, useRef, type ReactNode } from 'react'
import { motion } from 'motion/react'

export function Sheet({ title, onClose, children, z }: { title: string; onClose: () => void; children: ReactNode; z?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not(.x)')?.focus({ preventScroll: true })
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', on, true)
    return () => {
      window.removeEventListener('keydown', on, true)
      prev?.focus?.({ preventScroll: true })
    }
  }, [onClose])
  return (
    <div className="sheet-wrap" style={z ? { zIndex: z } : undefined}>
      <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
      <motion.div
        ref={ref}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
      >
        <button type="button" className="x" onClick={onClose} aria-label="閉じる">
          ×
        </button>
        <h2>{title}</h2>
        {children}
      </motion.div>
    </div>
  )
}

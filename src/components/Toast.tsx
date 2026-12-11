import { useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useUi } from '../store/ui'

export function ToastHost() {
  const toast = useUi((s) => s.toast)
  const hide = useUi((s) => s.hideToast)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(hide, toast.action ? 7000 : 4500)
    return () => clearTimeout(t)
  }, [toast, hide])
  return (
    <AnimatePresence>
      {toast && (
        <motion.div key={toast.id} className="toast" role="status" initial={{ opacity: 0, y: 12, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 12, x: '-50%' }}>
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.()
                hide()
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

type Listener = () => void
const listeners = new Set<Listener>()

/** ローカルのデータが変わったことを同期の仕組みに知らせる */
export function emitLocalChange() {
  for (const l of listeners) l()
}

export function onLocalChange(l: Listener): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

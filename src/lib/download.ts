import { IS_ARTIFACT } from '../config'

interface DownloadsNs {
  save(o: { filename: string; data: string | Blob }): Promise<unknown>
}

/** ファイルとして保存する。保存できなければ false */
export async function saveFile(name: string, text: string, type: string): Promise<boolean> {
  if (IS_ARTIFACT) {
    try {
      const ns = (await window.claude?.use('downloads')) as DownloadsNs | null | undefined
      if (!ns) return false
      await ns.save({ filename: name, data: new Blob([text], { type }) })
      return true
    } catch {
      return false
    }
  }
  try {
    const url = URL.createObjectURL(new Blob([text], { type }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return true
  } catch {
    return false
  }
}

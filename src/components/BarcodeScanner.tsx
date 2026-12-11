import { useEffect, useRef, useState } from 'react'
import { IS_ARTIFACT } from '../config'
import { toIsbn13 } from '../lib/isbn'

interface DetectorLike {
  detect(src: CanvasImageSource | ImageBitmap): Promise<{ rawValue: string }[]>
}

function nativeDetector(): DetectorLike | null {
  const BD = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => DetectorLike }).BarcodeDetector
  if (!BD) return null
  try {
    return new BD({ formats: ['ean_13'] })
  } catch {
    return null
  }
}

/** ISBN (978/979 で始まるバーコード) だけを拾う */
function pickIsbn(values: string[]): string | null {
  for (const v of values) {
    const i = toIsbn13(v)
    if (i) return i
  }
  return null
}

async function decodeImageFile(file: File): Promise<string | null> {
  const det = nativeDetector()
  if (det) {
    try {
      const bmp = await createImageBitmap(file)
      const r = await det.detect(bmp)
      const hit = pickIsbn(r.map((x) => x.rawValue))
      if (hit) return hit
    } catch {
      /* ZXing で読み直す */
    }
  }
  const { BrowserMultiFormatReader } = await import('@zxing/browser')
  const url = URL.createObjectURL(file)
  try {
    const reader = new BrowserMultiFormatReader()
    const res = await reader.decodeFromImageUrl(url)
    return pickIsbn([res.getText()])
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 裏表紙のバーコードを読む。カメラが使えなければ写真から読む */
export function BarcodeScanner({ onIsbn, onCancel }: { onIsbn: (isbn13: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [mode, setMode] = useState<'camera' | 'photo'>(
    !IS_ARTIFACT && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia ? 'camera' : 'photo',
  )
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (mode !== 'camera') return
    let stop = false
    let stream: MediaStream | null = null
    let controls: { stop: () => void } | null = null
    ;(async () => {
      try {
        const det = nativeDetector()
        if (det) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
          if (stop) return
          const v = video.current!
          v.srcObject = stream
          await v.play()
          const tick = async () => {
            if (stop) return
            try {
              const r = await det.detect(v)
              const hit = pickIsbn(r.map((x) => x.rawValue))
              if (hit) return onIsbn(hit)
            } catch {
              /* 次のコマで */
            }
            requestAnimationFrame(() => void tick())
          }
          void tick()
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser')
          const reader = new BrowserMultiFormatReader()
          controls = await reader.decodeFromVideoDevice(undefined, video.current!, (res) => {
            const hit = res ? pickIsbn([res.getText()]) : null
            if (hit && !stop) onIsbn(hit)
          })
        }
      } catch {
        setMsg('カメラを使えませんでした。写真から読み取れます。')
        setMode('photo')
      }
    })()
    return () => {
      stop = true
      controls?.stop()
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [mode, onIsbn])

  return (
    <div>
      {mode === 'camera' ? (
        <>
          <video ref={video} playsInline muted style={{ width: '100%', borderRadius: 6, background: '#000', aspectRatio: '4/3', objectFit: 'cover' }} />
          <p className="muted">裏表紙の 978 で始まるバーコードを枠に入れてください。</p>
        </>
      ) : (
        <>
          <p className="muted">裏表紙のバーコードの写真を選んでください。</p>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="paper-input"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              setMsg('読み取っています…')
              const hit = await decodeImageFile(f)
              if (hit) onIsbn(hit)
              else setMsg('ISBNのバーコードが見つかりませんでした。978 で始まる方のバーコードが写るように撮ってください。')
            }}
          />
        </>
      )}
      {msg && <p className="notice">{msg}</p>}
      <div className="row-end">
        <button type="button" className="ink-btn" onClick={onCancel}>
          やめる
        </button>
      </div>
    </div>
  )
}

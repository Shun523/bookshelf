import { useCallback, useEffect, useRef, useState } from 'react'

/** 音声入力の一区切りを、いまの本文のうしろにつなぐ (日本語は空白を入れない) */
export function appendDictation(base: string, piece: string): string {
  const p = piece.trim()
  if (!p) return base
  if (!base) return p
  if (/\s$/.test(base)) return base + p
  // 英単語どうしは空白でつなぐ
  if (/[A-Za-z0-9]$/.test(base) && /^[A-Za-z0-9]/.test(p)) return `${base} ${p}`
  return base + p
}

interface RecResult {
  isFinal: boolean
  0: { transcript: string }
}
interface RecEvent {
  resultIndex: number
  results: ArrayLike<RecResult>
}
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: RecEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

function ctor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** このブラウザで音声入力 (Web Speech API) が使えるか */
export function speechSupported(): boolean {
  return ctor() != null
}

export type SpeechState = 'idle' | 'listening' | 'denied' | 'error'

/**
 * ブラウザの音声認識で文字にする。確定した区切りごとに onFinal が呼ばれる。
 * 使えないブラウザでは supported = false (ボタンを隠して、キーボードのマイクを使ってもらう)
 */
export function useSpeech(onFinal: (text: string) => void, lang = 'ja-JP') {
  const [supported] = useState(speechSupported)
  const [state, setState] = useState<SpeechState>('idle')
  const [interim, setInterim] = useState('')
  const rec = useRef<Recognition | null>(null)
  const cb = useRef(onFinal)
  cb.current = onFinal

  const stop = useCallback(() => rec.current?.stop(), [])

  const start = useCallback(() => {
    const C = ctor()
    if (!C || rec.current) return
    const r = new C()
    r.lang = lang
    r.continuous = true
    r.interimResults = true
    r.maxAlternatives = 1
    r.onresult = (e) => {
      let pending = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) cb.current(res[0].transcript)
        else pending += res[0].transcript
      }
      setInterim(pending)
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setState('denied')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setState('error')
    }
    r.onend = () => {
      rec.current = null
      setInterim('')
      setState((s) => (s === 'listening' ? 'idle' : s))
    }
    rec.current = r
    try {
      r.start()
      setState('listening')
    } catch {
      rec.current = null
      setState('error')
    }
  }, [lang])

  useEffect(() => () => rec.current?.abort(), [])

  return { supported, state, interim, start, stop }
}

import React from 'react'
import ReactDOM from 'react-dom/client'
import './styles/global.css'
import './styles/themes.css'
import { App } from './App'
import { initDb } from './db/schema'
import { purgeDeleted } from './db/repo'
import { CLOUD_ENABLED } from './config'
import { applyTheme } from './theme'

async function boot() {
  applyTheme()
  if (__ARTIFACT__) {
    // claude.ai の中では Google Fonts を読む
    const l = document.createElement('link')
    l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;600;700&family=Zen+Kaku+Gothic+New:wght@400;700&display=swap'
    document.head.appendChild(l)
  } else {
    void import('./fonts')
  }

  await initDb()
  void purgeDeleted()

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )

  if (__ARTIFACT__) {
    // artifact の保存先 (claude.ai アカウントごとの場所) と同期する
    const { createClaudeRemote } = await import('./sync/claudeRemote')
    const { startSync } = await import('./sync/engine')
    const remote = await createClaudeRemote()
    if (remote) await startSync(remote)
  } else {
    if (CLOUD_ENABLED) {
      const { initAuth } = await import('./cloud/auth')
      await initAuth()
    }
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      const { registerSW } = await import('virtual:pwa-register')
      registerSW({ immediate: true })
    }
  }
}

void boot()

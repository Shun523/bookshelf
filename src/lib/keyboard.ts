/**
 * iPhone ではタップの処理の中で入力欄にフォーカスしないとキーボードが出ない。
 * 記録の画面はタップのあとに作られるので、先に見えない入力欄にフォーカスしておき、
 * 画面ができたら本物の入力欄へ移す (キーボードは出たまま)。
 */
let primer: HTMLInputElement | null = null

export function primeKeyboard() {
  if (typeof document === 'undefined') return
  if (!primer) {
    primer = document.createElement('input')
    primer.setAttribute('aria-hidden', 'true')
    primer.tabIndex = -1
    primer.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;'
    document.body.appendChild(primer)
  }
  primer.focus({ preventScroll: true })
}

export function releaseKeyboardPrimer() {
  primer?.remove()
  primer = null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 端末の時刻での今日 (YYYY-MM-DD) */
export function todayLocal(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** YYYY-MM-DD → 2026年12月11日 */
export function formatJaDate(s: string | null | undefined): string {
  if (!s) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (!m) return s
  return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`
}

/** 漢数字の日付風 (書いた日付を右下に入れる用) */
export function formatShortDate(s: string | null | undefined): string {
  if (!s) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (!m) return s
  return `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}`
}

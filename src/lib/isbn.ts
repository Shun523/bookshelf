/** 数字と X 以外を取り除く */
export function cleanIsbn(s: string): string {
  return s.normalize('NFKC').replace(/[^0-9Xx]/g, '').toUpperCase()
}

export function isValidIsbn13(s: string): boolean {
  if (!/^97[89]\d{10}$/.test(s)) return false
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3)
  return (10 - (sum % 10)) % 10 === Number(s[12])
}

export function isValidIsbn10(s: string): boolean {
  if (!/^\d{9}[\dX]$/.test(s)) return false
  let sum = 0
  for (let i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : Number(s[i])) * (10 - i)
  return sum % 11 === 0
}

export function isbn10to13(s: string): string {
  const core = '978' + s.slice(0, 9)
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3)
  return core + ((10 - (sum % 10)) % 10)
}

/** 入力をISBN-13にそろえる。ISBNとして正しくなければ null */
export function toIsbn13(input: string | null | undefined): string | null {
  if (!input) return null
  const c = cleanIsbn(input)
  if (c.length === 13 && isValidIsbn13(c)) return c
  if (c.length === 10 && isValidIsbn10(c)) return isbn10to13(c)
  return null
}

/** 検索語がISBNらしいか */
export function looksLikeIsbn(q: string): boolean {
  return toIsbn13(q) !== null
}

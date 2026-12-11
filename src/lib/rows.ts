/** 本の幅の並びを、棚の幅に収まる列に分ける (はみ出したら同じ段の中で下に列を足す) */
export function packRows<T>(items: T[], widthOf: (t: T) => number, available: number, gap = 1): T[][] {
  const rows: T[][] = []
  let row: T[] = []
  let used = 0
  for (const it of items) {
    const w = widthOf(it)
    const need = row.length ? used + gap + w : w
    if (row.length && need > available) {
      rows.push(row)
      row = [it]
      used = w
    } else {
      row.push(it)
      used = need
    }
  }
  if (row.length) rows.push(row)
  return rows
}

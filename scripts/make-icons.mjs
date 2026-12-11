// 依存なしで PNG のアイコンを描く (木の本棚に本が並ぶ絵)。 node scripts/make-icons.mjs public
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size, draw) {
  const px = Buffer.alloc(size * size * 4)
  const set = (x, y, [r, g, b, a = 255]) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const i = (y * size + x) * 4
    px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a
  }
  draw(set, size)
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4) }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const books = ['#7a1f24', '#b5862a', '#22395e', '#2f5a3a', '#8c2f1b', '#4b2a5a', '#1f4a4a', '#a0522d', '#5e2340', '#2c2c54']
function draw(set, S) {
  const u = S / 64
  const rect = (x0, y0, x1, y1, c) => { for (let y = Math.round(y0 * u); y < Math.round(y1 * u); y++) for (let x = Math.round(x0 * u); x < Math.round(x1 * u); x++) set(x, y, c) }
  rect(0, 0, 64, 64, hex('#3b2414'))
  rect(5, 5, 59, 59, hex('#24150b'))
  const shelves = [[8, 26], [31, 51]]
  let k = 0
  for (const [top, bottom] of shelves) {
    let x = 9
    const widths = [5, 4, 6, 3, 5, 4, 6, 5, 4]
    for (const w of widths) {
      if (x + w > 55) break
      const h = (bottom - top) - ((k * 7) % 5)
      rect(x, bottom - h, x + w, bottom, hex(books[k % books.length]))
      rect(x, bottom - h, x + 1, bottom, [255, 255, 255, 40].map((v, i) => i < 3 ? Math.min(255, hex(books[k % books.length])[i] + 30) : 255))
      rect(x, bottom - h + 3, x + w, bottom - h + 4, hex('#d9b35a'))
      x += w + 1; k++
    }
    rect(5, bottom, 59, bottom + 3, hex('#8a5a35'))
  }
  rect(22, 54, 42, 58, hex('#d9b35a'))
}
for (const s of [192, 512, 180]) writeFileSync(process.argv[2] + `/${s === 180 ? 'apple-touch-icon' : 'icon-' + s}.png`, png(s, draw))

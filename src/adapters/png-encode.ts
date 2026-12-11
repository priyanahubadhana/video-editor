// Writes opaque PNGs from raw RGB pixels: full colour, or (to fit a size limit) 256 colours by median cut. Pure byte work, no files.
import { crc32, deflateSync } from 'node:zlib'

/** Raw opaque pixels: 3 bytes (r, g, b) a pixel, row by row. */
export interface RgbImage {
  readonly width: number
  readonly height: number
  readonly rgb: Uint8Array
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'latin1')
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, tail])
}

/** The PNG file: header, optional palette, the filtered rows deflated, end. colourType 2 = full colour, 3 = palette. */
function png(width: number, height: number, colourType: 2 | 3, rows: Uint8Array, palette?: Uint8Array): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.writeUInt8(8, 8) // bit depth
  header.writeUInt8(colourType, 9)
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    ...(palette === undefined ? [] : [chunk('PLTE', palette)]),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ])
}

/** The filter's predictor from the byte to the left (a), above (b) and above-left (c). */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** Full colour (no alpha): each row with the filter whose bytes sum smallest (as signed), the usual PNG heuristic. */
export function encodeRgbPng({ width, height, rgb }: RgbImage): Buffer {
  const stride = width * 3
  const rows = new Uint8Array(height * (stride + 1))
  const candidate = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const at = y * stride
    let best = Infinity
    for (let filter = 0; filter < 5; filter++) {
      let sum = 0
      for (let i = 0; i < stride; i++) {
        const x = rgb[at + i] ?? 0
        const a = i >= 3 ? rgb[at + i - 3] ?? 0 : 0
        const b = y > 0 ? rgb[at - stride + i] ?? 0 : 0
        const c = y > 0 && i >= 3 ? rgb[at - stride + i - 3] ?? 0 : 0
        const predicted = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c)
        const value = (x - predicted) & 0xff
        candidate[i] = value
        sum += value < 128 ? value : 256 - value
      }
      if (sum < best) {
        best = sum
        rows[y * (stride + 1)] = filter
        rows.set(candidate, y * (stride + 1) + 1)
      }
    }
  }
  return png(width, height, 2, rows)
}

/** A box of colour bins (5 bits a channel) that median cut splits. */
interface Box { readonly bins: number[]; readonly count: number }

const channel = (bin: number, c: number): number => (bin >> (10 - c * 5)) & 31

/** 256 colours (median cut on 5-bit-a-channel bins, each colour the mean of its pixels), no dithering, rows unfiltered. */
export function encodePalettePng({ width, height, rgb }: RgbImage): Buffer {
  const pixels = width * height
  const binOf = new Uint16Array(pixels)
  const count = new Uint32Array(32768)
  const sums = new Float64Array(32768 * 3)
  for (let p = 0; p < pixels; p++) {
    const r = rgb[p * 3] ?? 0
    const g = rgb[p * 3 + 1] ?? 0
    const b = rgb[p * 3 + 2] ?? 0
    const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    binOf[p] = bin
    count[bin] = (count[bin] ?? 0) + 1
    sums[bin * 3] = (sums[bin * 3] ?? 0) + r
    sums[bin * 3 + 1] = (sums[bin * 3 + 1] ?? 0) + g
    sums[bin * 3 + 2] = (sums[bin * 3 + 2] ?? 0) + b
  }
  const used: number[] = []
  for (let bin = 0; bin < 32768; bin++) if ((count[bin] ?? 0) > 0) used.push(bin)
  const boxes: Box[] = [{ bins: used, count: pixels }]
  while (boxes.length < 256) {
    // split the box with the most pixels among those holding more than one bin, along its widest channel, at its pixel median
    let pick = -1
    for (const [i, box] of boxes.entries()) if (box.bins.length > 1 && (pick < 0 || box.count > (boxes[pick]?.count ?? 0))) pick = i
    const box = boxes[pick]
    if (box === undefined) break
    const ranges = [0, 1, 2].map((c) => {
      const values = box.bins.map((bin) => channel(bin, c))
      return Math.max(...values) - Math.min(...values)
    })
    const widest = ranges.indexOf(Math.max(...ranges))
    const sorted = [...box.bins].sort((x, y) => channel(x, widest) - channel(y, widest))
    let seen = 0
    let cut = 1
    for (; cut < sorted.length - 1; cut++) {
      seen += count[sorted[cut - 1] ?? 0] ?? 0
      if (seen * 2 >= box.count) break
    }
    const low = sorted.slice(0, cut)
    const lowCount = low.reduce((sum, bin) => sum + (count[bin] ?? 0), 0)
    boxes.splice(pick, 1, { bins: low, count: lowCount }, { bins: sorted.slice(cut), count: box.count - lowCount })
  }
  const palette = new Uint8Array(boxes.length * 3)
  const indexOf = new Uint8Array(32768)
  for (const [i, box] of boxes.entries()) {
    const total = [0, 0, 0]
    for (const bin of box.bins) {
      indexOf[bin] = i
      for (let c = 0; c < 3; c++) total[c] = (total[c] ?? 0) + (sums[bin * 3 + c] ?? 0)
    }
    for (let c = 0; c < 3; c++) palette[i * 3 + c] = Math.round((total[c] ?? 0) / box.count)
  }
  const rows = new Uint8Array(height * (width + 1))
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows[y * (width + 1) + 1 + x] = indexOf[binOf[y * width + x] ?? 0] ?? 0
  return png(width, height, 3, rows, palette)
}

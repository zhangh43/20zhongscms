import CFB from 'cfb'
import { unzipSync, strFromU8 } from 'fflate'
import { SaxesParser } from 'saxes'

function xlsx(buffer) {
  let total = 0
  const zip = unzipSync(buffer, {
    filter(f) {
      if (
        !/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(
          f.name,
        )
      )
        return false
      if ((total += f.originalSize) > 32 * 1024 ** 2) throw Error('表格解压后过大')
      return true
    },
  })
  function read(name, open, close = () => {}) {
    if (!zip[name]) throw Error('缺少工作表 ' + name)
    let text = ''
    const xml = new SaxesParser()
    xml.on('opentag', (node) => {
      if (['t', 'v'].includes(node.name)) text = ''
      open(node.name, node.attributes)
    })
    xml.on('text', (s) => (text += s))
    xml.on('closetag', (node) => close(node.name, text))
    xml.write(strFromU8(zip[name])).close()
  }
  const shared = [],
    paths = new Map(),
    sheets = []
  let value
  if (zip['xl/sharedStrings.xml'])
    read(
      'xl/sharedStrings.xml',
      (t) => {
        if (t === 'si') value = ''
      },
      (t, v) => {
        if (t === 't') value += v
        if (t === 'si') shared.push(value)
      },
    )
  read('xl/_rels/workbook.xml.rels', (t, a) => {
    if (t === 'Relationship')
      paths.set(a.Id, a.Target.startsWith('/') ? a.Target.slice(1) : 'xl/' + a.Target)
  })
  read('xl/workbook.xml', (t, a) => {
    if (t === 'sheet') sheets.push({ name: a.name, path: paths.get(a['r:id']) })
  })
  return sheets.map(({ name, path }) => {
    let row,
      col,
      type,
      rows = []
    read(
      path,
      (t, a) => {
        if (t === 'row') row = { n: Number(a.r), cells: [] }
        if (t === 'c') {
          type = a.t
          value = ''
          col =
            Array.from(a.r.match(/^[A-Z]+/)[0]).reduce((i, c) => i * 26 + c.charCodeAt(0) - 64, 0) - 1
        }
      },
      (t, v) => {
        if (t === 'v') value = type === 's' ? shared[+v] : v
        if (t === 't' && type === 'inlineStr') value += v
        if (t === 'c' && value?.trim() && col < 128) row.cells[col] = value.trim()
        if (t === 'row' && row.cells.length) rows.push(row)
      },
    )
    return { name, rows }
  })
}

// 学校旧版名单为 WPS BIFF8。字符串可能跨 SST 和多个 CONTINUE 记录，
// 只有跨记录的字符数据段在续页开始处额外带编码字节。
function strings(chunks) {
  let i = 0,
    p = 8
  function byte() {
    if (p === chunks[i].length) {
      i++
      p = 0
    }
    return chunks[i].readUInt8(p++)
  }
  const word = () => byte() + 256 * byte(),
    int = () => word() + 65536 * word()
  let count = chunks[0].readUInt32LE(4),
    result = []
  if (count > 200000) throw Error('名单过大')
  for (let k = 0; k < count; k++) {
    let n = word(),
      flag = byte(),
      rich = flag & 8 ? word() : 0,
      extra = flag & 4 ? int() : 0
    let wide = flag & 1,
      s = ''
    while (n--) {
      if (p === chunks[i].length) wide = byte() & 1
      s += String.fromCharCode(wide ? word() : byte())
    }
    for (let skip = rich * 4 + extra; skip > 0; skip--) byte()
    result.push(s.trim())
  }
  return result
}
function xls(buffer) {
  const file = CFB.read(buffer, { type: 'buffer' })
  const b = Buffer.from(CFB.find(file, 'Workbook').content)
  const sheets = [],
    chunks = []
  for (let p = 0; p + 4 <= b.length; ) {
    const id = b.readUInt16LE(p),
      len = b.readUInt16LE(p + 2),
      rec = b.subarray(p + 4, p + 4 + len)
    p += len + 4
    if (id === 0x85)
      sheets.push({
        offset: rec.readUInt32LE(),
        name: rec.subarray(8).toString(rec[7] & 1 ? 'utf16le' : 'latin1'),
      })
    if (id === 0xfc) {
      chunks.push(rec)
      while (p + 4 <= b.length && b.readUInt16LE(p) === 0x3c) {
        const end = p + 4 + b.readUInt16LE(p + 2)
        chunks.push(b.subarray(p + 4, end))
        p = end
      }
    }
    if (id === 10) break
  }
  const ss = strings(chunks)
  return sheets.map(({ offset, name }) => {
    const data = new Map()
    for (let p = offset; p + 4 <= b.length; ) {
      let id = b.readUInt16LE(p),
        len = b.readUInt16LE(p + 2)
      let r = b.subarray(p + 4, p + len + 4)
      p += len + 4
      if (id === 10) break
      if (![0xfd, 0x203, 0x27e].includes(id)) continue
      const n = r.readUInt16LE() + 1,
        col = r.readUInt16LE(2)
      let v
      if (id === 0xfd) v = ss[r.readUInt32LE(6)]
      else if (id === 0x203) v = String(r.readDoubleLE(6))
      else {
        const rk = r.readInt32LE(6),
          fb = Buffer.alloc(8)
        fb.writeInt32LE(rk & ~3, 4)
        v = String((rk & 2 ? rk >> 2 : fb.readDoubleLE()) / (rk & 1 ? 100 : 1))
      }
      if (!data.has(n)) data.set(n, { n, cells: [] })
      data.get(n).cells[col] = v
    }
    return { name, rows: [...data.values()].sort((a, b) => a.n - b.n) }
  })
}

export function readBook(file) {
  try {
    const bytes = Buffer.from(file.data, 'base64')
    if (bytes.length > 8 * 1024 ** 2) throw Error()
    return bytes[0] === 0x50 ? xlsx(bytes) : xls(bytes)
  } catch {
    throw Error(
      (file.name || '文件') +
        ' 无法读取，请检查是否为学校的 .xlsx 申报表或 .xls 名单，并取消密码保护（单份 8 MB 以内）',
    )
  }
}

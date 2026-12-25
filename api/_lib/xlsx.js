// Harici paket kullanmadan XLSX ve CSV okuma (yalnızca hücre değerleri).
// XLSX bir ZIP arşividir; zip bombasına karşı boyut sınırları uygulanır.
import zlib from 'node:zlib';
import { HttpError } from './valid.js';

const MAX_ENTRY = 15 * 1024 * 1024;
const MAX_TOTAL = 40 * 1024 * 1024;

function unzip(buf, wanted) {
  // End of central directory
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new HttpError(400, 'Excel dosyası okunamadı (bozuk veya XLSX değil).');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (!wanted(name)) continue;
    if (usize > MAX_ENTRY || (total += usize) > MAX_TOTAL) throw new HttpError(400, 'Excel dosyası çok büyük.');
    const lnlen = buf.readUInt16LE(off + 26), lxlen = buf.readUInt16LE(off + 28);
    const start = off + 30 + lnlen + lxlen;
    const data = buf.slice(start, start + csize);
    if (method === 0) out.set(name, data.toString('utf8'));
    else if (method === 8) out.set(name, zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY }).toString('utf8'));
  }
  return out;
}

const ent = s => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  const k = e.toLowerCase();
  if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'amp') return '&';
  if (k === 'quot') return '"'; if (k === 'apos') return "'";
  if (k[1] === 'x') return String.fromCodePoint(parseInt(k.slice(2), 16));
  return String.fromCodePoint(parseInt(k.slice(1), 10));
});
const textOf = xml => ent((xml.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) || [])
  .map(t => t.replace(/<t(?:\s[^>]*)?>|<\/t>/g, '')).join(''));

function colIndex(ref) {
  const letters = /^([A-Z]+)/.exec(ref)?.[1] || 'A';
  let n = 0; for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

export function readXlsx(buf) {
  const files = unzip(buf, n => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml'
    || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = [];
  const ss = files.get('xl/sharedStrings.xml');
  if (ss) for (const si of ss.match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(textOf(si));
  // sayfa sırası: workbook.xml -> rels
  const wb = files.get('xl/workbook.xml') || '';
  const rels = files.get('xl/_rels/workbook.xml.rels') || '';
  const relMap = Object.fromEntries([...rels.matchAll(/<Relationship\b([^>]*)>/g)].map(m => [/\bId="([^"]+)"/.exec(m[1])?.[1], /\bTarget="([^"]+)"/.exec(m[1])?.[1]]).filter(x => x[0] && x[1]));
  const sheets = [...wb.matchAll(/<sheet[^>]*name="([^"]*)"[^>]*r:id="([^"]+)"/g)].map(m => ({
    name: ent(m[1]), path: 'xl/' + String(relMap[m[2]] || '').replace(/^\/?xl\//, ''),
  })).filter(s => files.has(s.path));
  if (!sheets.length) for (const k of files.keys()) if (k.startsWith('xl/worksheets/')) sheets.push({ name: k, path: k });
  const result = [];
  for (const sh of sheets) {
    const xml = files.get(sh.path);
    const rows = [], satirNo = [];
    // birleştirilmiş hücreler: <mergeCell ref="A3:A5"/>
    const merges = [...xml.matchAll(/<mergeCell\b[^>]*ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)].map(m => ({ c0: colIndex(m[1]), r0: +m[2], c1: colIndex(m[3]), r1: +m[4] }));
    for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
      const rno = +(/\br="(\d+)"/.exec(rm[1])?.[1] || rows.length + 1);
      const row = [];
      for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1]; const inner = cm[2] || '';
        const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
        const t = /t="([^"]+)"/.exec(attrs)?.[1];
        let v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        let val = '';
        if (t === 's') val = shared[+v] ?? '';
        else if (t === 'inlineStr') val = textOf(inner);
        else if (t === 'b') val = v === '1' ? 'DOĞRU' : 'YANLIŞ';
        else if (v !== undefined) {
          val = ent(v);
          if (t !== 'str' && /^-?\d+(\.\d+)?(E-?\d+)?$/i.test(val)) {
            const n = Number(val); val = Number.isInteger(n) ? String(n) : String(+n.toFixed(6));
          }
        }
        const i = ref ? colIndex(ref) : row.length;
        row[i] = String(val).replace(/\s+/g, ' ').trim();
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
      if (row.some(x => x)) { rows.push(row); satirNo.push(rno); }
    }
    result.push({ name: sh.name, rows, satirNo, merges });
  }
  return result;
}

export function readCsv(text) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(x => x)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim()); if (row.some(x => x)) rows.push(row);
  return [{ name: 'CSV', rows }];
}

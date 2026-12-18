// The code points a WOFF2 font maps to a glyph (its `cmap`), read with Node alone: the table directory, the
// Brotli stream (zlib), then the cmap's Unicode subtables (format 4 and 12). Used by scripts/build-font.mjs
// to report and by tests/font.test.mjs to check the subset font covers every character the app shows.
import { brotliDecompressSync } from 'node:zlib';

// WOFF2 §5.1: the known table tags, by their 6-bit index
const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep',
  'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS',
  'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln',
  'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf',
  'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

/** The tables of a WOFF2 file (`buf`: a Buffer) as {tag: Buffer}, transformed ones (glyf, loca, hmtx) left out. */
export function woff2Tables(buf) {
  if (buf.toString('latin1', 0, 4) !== 'wOF2') throw new Error('not a WOFF2 file');
  const numTables = buf.readUInt16BE(12);
  const compressed = buf.readUInt32BE(20);
  let p = 48;
  const base128 = () => {
    let v = 0;
    for (let i = 0; i < 5; i++) { const b = buf[p++]; v = v * 128 + (b & 0x7f); if (!(b & 0x80)) return v; }
    throw new Error('bad UIntBase128');
  };
  const dir = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[p++];
    let tag = KNOWN[flags & 0x3f];
    if ((flags & 0x3f) === 63) { tag = buf.toString('latin1', p, p + 4); p += 4; }
    const version = flags >> 6;
    const orig = base128();
    // glyf / loca: version 0 is the transform; any other table: version 0 is none
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    const length = transformed ? base128() : orig;
    dir.push({ tag, length, transformed });
  }
  const data = brotliDecompressSync(buf.subarray(p, p + compressed));
  const out = {};
  let at = 0;
  for (const t of dir) {
    if (!t.transformed) out[t.tag] = data.subarray(at, at + t.length);
    at += t.length;
  }
  return out;
}

/** Every code point the cmap table `t` (a Buffer) maps to a glyph other than .notdef, as a Set of numbers. */
export function cmapCodePoints(t) {
  const n = t.readUInt16BE(2);
  const subtables = [];
  for (let i = 0; i < n; i++) {
    const platform = t.readUInt16BE(4 + i * 8);
    const encoding = t.readUInt16BE(6 + i * 8);
    const offset = t.readUInt32BE(8 + i * 8);
    if (platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10))) subtables.push(offset);
  }
  const cps = new Set();
  for (const off of new Set(subtables)) {
    const format = t.readUInt16BE(off);
    if (format === 12) {
      const groups = t.readUInt32BE(off + 12);
      for (let g = 0; g < groups; g++) {
        const o = off + 16 + g * 12;
        const start = t.readUInt32BE(o);
        const end = t.readUInt32BE(o + 4);
        const gid = t.readUInt32BE(o + 8);
        for (let c = start; c <= end; c++) if (gid + (c - start)) cps.add(c);
      }
    } else if (format === 4) {
      const segX2 = t.readUInt16BE(off + 6);
      const ends = off + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const ranges = deltas + segX2;
      for (let s = 0; s < segX2 / 2; s++) {
        const end = t.readUInt16BE(ends + s * 2);
        const start = t.readUInt16BE(starts + s * 2);
        const delta = t.readInt16BE(deltas + s * 2);
        const ro = t.readUInt16BE(ranges + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let gid;
          if (!ro) gid = (c + delta) & 0xffff;
          else {
            const g = t.readUInt16BE(ranges + s * 2 + ro + (c - start) * 2);
            gid = g ? (g + delta) & 0xffff : 0;
          }
          if (gid) cps.add(c);
        }
      }
    }
  }
  return cps;
}

/** The code points the WOFF2 font in `buf` covers. */
export const woff2CodePoints = (buf) => cmapCodePoints(woff2Tables(buf).cmap);

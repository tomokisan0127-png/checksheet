/* チェックシート編集エンジン: xlsx を XML レベルで直接編集し、書式・画像・数式を保つ */
(function (G) {
'use strict';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const NS_XML = 'http://www.w3.org/XML/1998/namespace';
const T_SHEET = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';
const CT_SHEET = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';

let DP = G.DOMParser, XS = G.XMLSerializer;
function setXml(dp, xs) { DP = dp; XS = xs; }
const parse = s => new DP().parseFromString(s, 'application/xml');
const ser = d => new XS().serializeToString(d);

/* ---------- 小物 ---------- */
const ln = e => e.localName || (e.nodeName || '').replace(/^.*:/, '');
function kids(el, name) { const o = []; if (!el) return o; for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (!name || ln(n) === name)) o.push(n); return o; }
const kid = (el, name) => kids(el, name)[0] || null;
function all(root, name) { const o = []; const els = root.getElementsByTagName('*'); for (let i = 0; i < els.length; i++) if (ln(els[i]) === name) o.push(els[i]); return o; }
function mk(doc, local) { const r = doc.documentElement; return doc.createElementNS(r.namespaceURI, (r.prefix ? r.prefix + ':' : '') + local); }
function txt(el) { return el ? (el.textContent || '') : ''; }
function colNum(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
function colStr(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; }
function pRef(ref) { const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref); return m ? { c: colNum(m[1]), r: +m[2] } : null; }
const aRef = (r, c) => colStr(c) + r;
function pRange(s) { const [a, b] = s.split(':'); const p = pRef(a), q = b ? pRef(b) : p; return p && q ? { r1: p.r, c1: p.c, r2: q.r, c2: q.c } : null; }
const aRange = g => g.r1 === g.r2 && g.c1 === g.c2 ? aRef(g.r1, g.c1) : aRef(g.r1, g.c1) + ':' + aRef(g.r2, g.c2);
function relPath(base, target) { // base: 'xl/worksheets/sheet1.xml', target '../drawings/drawing1.xml'
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/'); parts.pop();
  for (const t of target.split('/')) { if (t === '..') parts.pop(); else if (t !== '.') parts.push(t); }
  return parts.join('/');
}
const relsOf = p => { const a = p.split('/'); const f = a.pop(); return a.join('/') + '/_rels/' + f + '.rels'; };
const norm = s => String(s == null ? '' : s).normalize('NFKC').replace(/\s+/g, '');
function serial(d) { return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5); }
function fromSerial(n) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5); return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); }
const dotDate = d => d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate();

/* ---------- 数式の参照書き換え ---------- */
const REF_RE = /(^|[^A-Za-z0-9_.$'\]!　-￿])((?:'(?:[^']|'')+'|[A-Za-z0-9_.\[\]\u0080-￿]+)!)?(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\$?\d+:\$?\d+|\$?[A-Z]{1,3}:\$?[A-Z]{1,3})(?![A-Za-z0-9_(!　-￿])/g;
function unq(prefix) { if (!prefix) return null; let s = prefix.slice(0, -1); if (s[0] === "'") s = s.slice(1, -1).replace(/''/g, "'"); return s; }
function quoteName(n) { return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) && !/^[A-Z]{1,3}\d+$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'"; }
// cb(sheetName|null, refText, prefix) -> 置換文字列 or undefined
function mapRefs(f, cb) {
  let out = '', i = 0;
  while (i < f.length) {
    const q = f.indexOf('"', i);
    const seg = q < 0 ? f.slice(i) : f.slice(i, q);
    out += seg.replace(REF_RE, (m, pre, prefix, ref) => {
      const r = cb(unq(prefix), ref, prefix || '');
      return r === undefined ? m : pre + r;
    });
    if (q < 0) break;
    let j = q + 1;
    while (j < f.length) { if (f[j] === '"') { if (f[j + 1] === '"') { j += 2; continue; } break; } j++; }
    out += f.slice(q, j + 1); i = j + 1;
  }
  return out;
}
// 行番号の写像 rowFn(r) -> 新しい r or null(削除) / 範囲は rangeFn
function partsOf(ref) {
  const [a, b] = ref.split(':');
  const one = s => { const m = /^(\$?)([A-Z]{1,3})?(\$?)(\d+)?$/.exec(s); return { ca: m[1], c: m[2] || '', ra: m[3], r: m[4] ? +m[4] : null }; };
  return [one(a), b != null ? one(b) : null];
}
function joinPart(p) { return (p.c ? p.ca + p.c : '') + (p.r != null ? (p.c ? p.ra : (p.ra || p.ca)) + p.r : ''); }
function shiftRef(ref, at, n) { // n>0: at 以降を n 下へ / n<0: at..at-n-1 を削除
  const [a, b] = partsOf(ref);
  if (a.r == null) return ref; // 列全体
  const end = at - n - 1;
  if (!b) {
    if (n > 0) { if (a.r >= at) a.r += n; return joinPart(a); }
    if (a.r >= at && a.r <= end) return '#REF!';
    if (a.r > end) a.r += n; return joinPart(a);
  }
  let r1 = a.r, r2 = b.r;
  if (n > 0) { if (r1 >= at) r1 += n; if (r2 >= at) r2 += n; }
  else {
    const k = -n;
    if (r2 < at) { } else if (r1 > end) { r1 -= k; r2 -= k; }
    else if (r1 >= at && r2 <= end) return '#REF!';
    else { r1 = r1 < at ? r1 : at; r2 = r2 > end ? r2 - k : at - 1; }
  }
  a.r = r1; b.r = r2; return joinPart(a) + ':' + joinPart(b);
}
function offsetRef(ref, dr, dc) {
  const ps = partsOf(ref).filter(Boolean);
  for (const p of ps) { if (p.r != null && !(p.c ? p.ra : (p.ra || p.ca))) p.r += dr; if (p.c && !p.ca) p.c = colStr(colNum(p.c) + dc); }
  return ps.map(joinPart).join(':');
}
function shiftFormula(f, own, target, at, n) {
  return mapRefs(f, (sh, ref, prefix) => {
    const s = sh == null ? own : sh;
    if (s !== target) return undefined;
    const r = shiftRef(ref, at, n);
    return r === '#REF!' ? '#REF!' : prefix + r;
  });
}
// range adjust for merges etc.
function adjRange(g, at, n) {
  if (n > 0) { if (g.r1 >= at) { g.r1 += n; g.r2 += n; } else if (g.r2 >= at) g.r2 += n; return g; }
  const k = -n, end = at + k - 1;
  if (g.r2 < at) return g;
  if (g.r1 > end) { g.r1 -= k; g.r2 -= k; return g; }
  if (g.r1 >= at && g.r2 <= end) return null;
  g.r1 = g.r1 < at ? g.r1 : at; g.r2 = g.r2 > end ? g.r2 - k : at - 1; return g;
}
function adjSqref(s, at, n) { return s.split(/\s+/).filter(Boolean).map(x => { const g = pRange(x); if (!g) return x; const r = adjRange(g, at, n); return r ? aRange(r) : null; }).filter(Boolean).join(' '); }

/* ---------- Book ---------- */
class Book {
  static async open(buf, JSZip) {
    const b = new Book(); b.JSZip = JSZip; b.zip = await JSZip.loadAsync(buf); await b._init(); return b;
  }
  async _read(p) { const f = this.zip.file(p); return f ? f.async('string') : null; }
  async _init() {
    this.parts = {}; this.dirty = new Set();
    const get = async p => { if (!(p in this.parts)) { const s = await this._read(p); this.parts[p] = s == null ? null : parse(s); } return this.parts[p]; };
    this._get = get;
    this.ct = await get('[Content_Types].xml');
    const rootRels = await get('_rels/.rels');
    const off = kids(rootRels.documentElement).find(r => /officeDocument$/.test(r.getAttribute('Type')));
    this.wbPath = off.getAttribute('Target').replace(/^\//, '');
    this.wb = await get(this.wbPath);
    this.wbRelsPath = relsOf(this.wbPath);
    this.wbRels = await get(this.wbRelsPath);
    const relMap = {};
    for (const r of kids(this.wbRels.documentElement)) relMap[r.getAttribute('Id')] = r;
    // shared strings / styles
    const sstRel = kids(this.wbRels.documentElement).find(r => /sharedStrings$/.test(r.getAttribute('Type')));
    this.sst = [];
    this.sstDoc = null; this.sstPath = null; this.sstSi = []; this._sstMap = null;
    if (sstRel) { this.sstPath = relPath(this.wbPath, sstRel.getAttribute('Target')); const d = await get(this.sstPath); if (d) { this.sstDoc = d; for (const si of kids(d.documentElement, 'si')) { this.sstSi.push(si); this.sst.push(all(si, 't').filter(t => ln(t.parentNode) !== 'rPh').map(txt).join('')); } } }
    const stRel = kids(this.wbRels.documentElement).find(r => /styles$/.test(r.getAttribute('Type')));
    this.dateXf = [];
    if (stRel) {
      const d = await get(relPath(this.wbPath, stRel.getAttribute('Target')));
      this.stylesDoc = d;
      const custom = {};
      for (const nf of all(d.documentElement, 'numFmt')) custom[nf.getAttribute('numFmtId')] = nf.getAttribute('formatCode') || '';
      const xfs = kid(kid(d.documentElement, 'cellXfs'), null) ? kids(kid(d.documentElement, 'cellXfs'), 'xf') : [];
      this.dateXf = xfs.map(x => { const id = +x.getAttribute('numFmtId'); if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true; if (custom[id] == null && id >= 37) return false; const c = custom[id]; return !!c && /[ymd]/i.test(c.replace(/\[[^\]]*\]|"[^"]*"/g, '')) && !/^[#0.,]+$/.test(c); });
    }
    this.themeDoc = null; { const th = kids(this.wbRels.documentElement).find(r => /\/theme$/.test(r.getAttribute('Type'))); if (th) this.themeDoc = await get(relPath(this.wbPath, th.getAttribute('Target'))); }
    this.sheets = [];
    for (const s of all(this.wb.documentElement, 'sheet')) {
      const rid = s.getAttributeNS(NS_R, 'id') || s.getAttribute('r:id');
      const rel = relMap[rid]; if (!rel || !/worksheet$/.test(rel.getAttribute('Type'))) { this.sheets.push({ name: s.getAttribute('name'), el: s, chart: true }); continue; }
      const path = relPath(this.wbPath, rel.getAttribute('Target'));
      const doc = await get(path);
      const rp = relsOf(path); const rels = await get(rp);
      const sh = { name: s.getAttribute('name'), el: s, rid, path, doc, relsPath: rp, rels, hidden: (s.getAttribute('state') || 'visible') !== 'visible' };
      this.sheets.push(sh);
      this._normSheet(sh);
    }
    // drawings / comments を先読み
    for (const sh of this.sheets) if (!sh.chart) for (const r of this._sheetRels(sh)) { const t = r.getAttribute('Type'); if (/(drawing|vmlDrawing|comments|\/table)$/.test(t) && r.getAttribute('TargetMode') !== 'External') { const dp = relPath(sh.path, r.getAttribute('Target')); await get(dp); if (/\/drawing$/.test(t)) await get(relsOf(dp)); } }
    for (const r of kids(this.wbRels.documentElement)) if (/calcChain$/.test(r.getAttribute('Type'))) this._calcChain = r;
  }
  _sheetRels(sh) { return sh.rels ? kids(sh.rels.documentElement, 'Relationship') : []; }
  touch(p) { this.dirty.add(p); if (this.onTouch) this.onTouch(p); }
  _normSheet(sh) {
    const sd = kid(sh.doc.documentElement, 'sheetData'); sh.sd = sd;
    let rn = 0;
    for (const row of kids(sd, 'row')) {
      if (!row.getAttribute('r')) row.setAttribute('r', rn + 1); rn = +row.getAttribute('r');
      let cn = 0;
      for (const c of kids(row, 'c')) { if (!c.getAttribute('r')) c.setAttribute('r', aRef(rn, cn + 1)); cn = pRef(c.getAttribute('r')).c; }
    }
    // 共有数式を展開
    const masters = {};
    for (const f of all(sd, 'f')) if (f.getAttribute('t') === 'shared' && f.getAttribute('ref') != null && txt(f)) masters[f.getAttribute('si')] = { f: txt(f), at: pRef(f.parentNode.getAttribute('r')) };
    let changed = false;
    for (const f of all(sd, 'f')) if (f.getAttribute('t') === 'shared') {
      const m = masters[f.getAttribute('si')]; changed = true;
      if (m) { const at = pRef(f.parentNode.getAttribute('r')); const t = mapRefs(m.f, (s, ref, pre) => pre + offsetRef(ref, at.r - m.at.r, at.c - m.at.c)); while (f.firstChild) f.removeChild(f.firstChild); f.appendChild(sh.doc.createTextNode(t)); }
      f.removeAttribute('t'); f.removeAttribute('si'); f.removeAttribute('ref');
    }
    if (changed) this.touch(sh.path);
    sh._rows = null;
  }
  sheet(name) { return this.sheets.find(s => s.name === name); }
  rows(sh) { if (!sh._rows) { sh._rows = new Map(); for (const r of kids(sh.sd, 'row')) sh._rows.set(+r.getAttribute('r'), r); } return sh._rows; }
  maxRow(sh) { let m = 0; for (const r of this.rows(sh).keys()) m = Math.max(m, r); return m; }
  cellEl(sh, r, c) { const row = this.rows(sh).get(r); if (!row) return null; const ref = aRef(r, c); return kids(row, 'c').find(x => x.getAttribute('r') === ref) || null; }
  info(sh, r, c) {
    const el = this.cellEl(sh, r, c); if (!el) return { v: '', f: null, num: false };
    const t = el.getAttribute('t'), f = kid(el, 'f'), v = kid(el, 'v');
    let val = '';
    if (t === 's') val = this.sst[+txt(v)] || '';
    else if (t === 'inlineStr') val = all(el, 't').filter(x => ln(x.parentNode) !== 'rPh').map(txt).join('');
    else if (t === 'b') val = txt(v) === '1' ? 'TRUE' : 'FALSE';
    else val = txt(v);
    const num = (!t || t === 'n') && val !== '';
    let show = val;
    if (num) { const s = +(el.getAttribute('s') || 0); if (this.dateXf[s]) show = fromSerial(+val); else show = String(+(+val).toFixed(10)); }
    return { v: show, raw: val, f: f ? txt(f) : null, num, s: el.getAttribute('s') };
  }
  val(sh, r, c) { return this.info(sh, r, c).v; }
  ensureCell(sh, r, c) {
    let row = this.rows(sh).get(r);
    if (!row) {
      row = mk(sh.doc, 'row'); row.setAttribute('r', r);
      const after = kids(sh.sd, 'row').find(x => +x.getAttribute('r') > r);
      sh.sd.insertBefore(row, after || null); sh._rows.set(r, row);
    }
    const ref = aRef(r, c);
    let cell = kids(row, 'c').find(x => x.getAttribute('r') === ref);
    if (!cell) {
      cell = mk(sh.doc, 'c'); cell.setAttribute('r', ref);
      const rs = row.getAttribute('s'); if (rs && row.getAttribute('customFormat') === '1') cell.setAttribute('s', rs);
      const after = kids(row, 'c').find(x => pRef(x.getAttribute('r')).c > c);
      row.insertBefore(cell, after || null);
    }
    return cell;
  }
  // value: string / number / {serial, style} ; '' で空
  set(sh, r, c, value, opt = {}) {
    this.touch(sh.path);
    const cell = this.ensureCell(sh, r, c);
    const prevNum = (!cell.getAttribute('t') || cell.getAttribute('t') === 'n') && kid(cell, 'v');
    const prevSi = cell.getAttribute('t') === 's' && kid(cell, 'v') ? this.sstSi[+txt(kid(cell, 'v'))] || null : null;
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    cell.removeAttribute('t');
    if (opt.style != null) cell.setAttribute('s', opt.style);
    if (value === '' || value == null) return;
    const s = String(value);
    if (typeof value === 'number' || (opt.keepNum !== false && prevNum && /^-?\d+(\.\d+)?$/.test(s))) {
      const v = mk(sh.doc, 'v'); v.appendChild(sh.doc.createTextNode(s)); cell.appendChild(v); return;
    }
    if (this.sstDoc) { // Excel と同じ共有文字列で書く（インライン文字列は一部のアプリで表示されないため）
      const idx = opt.siIdx != null && this.sst[opt.siIdx] === s ? opt.siIdx : this._sstAdd(s, prevSi);
      cell.setAttribute('t', 's'); const v = mk(sh.doc, 'v'); v.appendChild(sh.doc.createTextNode(String(idx))); cell.appendChild(v); return;
    }
    cell.setAttribute('t', 'inlineStr');
    const is = mk(sh.doc, 'is'), t = mk(sh.doc, 't');
    if (/^\s|\s$|\n/.test(s)) t.setAttributeNS(NS_XML, 'xml:space', 'preserve');
    t.appendChild(sh.doc.createTextNode(s)); is.appendChild(t); cell.appendChild(is);
  }
  // 共有文字列に追加（既存の si は書き換えない）。元が書式付き文字列なら、変わっていない部分の書式（赤字など）を引き継ぐ
  _sstAdd(s, prevSi) {
    const d = this.sstDoc, root = d.documentElement;
    const runs = prevSi ? kids(prevSi, 'r').map(r => ({ pr: kid(r, 'rPr'), t: kids(r, 't').map(txt).join('') })) : [];
    let si;
    if (runs.length > 1 && runs.map(r => r.t).join('') !== s) {
      let a = 0, pos = 0; while (a < runs.length - 1 && s.startsWith(runs[a].t, pos) && runs[a].t) { pos += runs[a].t.length; a++; }
      let z = runs.length, end = s.length; while (z - 1 > a && runs[z - 1].t && s.slice(0, end).endsWith(runs[z - 1].t) && end - runs[z - 1].t.length >= pos) { end -= runs[z - 1].t.length; z--; }
      const out = []; for (let i = 0; i < a; i++) out.push(runs[i]);
      const mid = s.slice(pos, end); if (mid) out.push({ pr: (runs[a] || runs[runs.length - 1]).pr, t: mid });
      for (let i = z; i < runs.length; i++) out.push(runs[i]);
      if (out.map(r => r.t).join('') === s && out.length > 1) {
        si = mk(d, 'si');
        for (const r of out) { const re = mk(d, 'r'); if (r.pr) re.appendChild(r.pr.cloneNode(true)); const t = mk(d, 't'); if (/^\s|\s$|\n/.test(r.t)) t.setAttributeNS(NS_XML, 'xml:space', 'preserve'); t.appendChild(d.createTextNode(r.t)); re.appendChild(t); si.appendChild(re); }
      }
    }
    if (!si) {
      if (!this._sstMap) { this._sstMap = new Map(); this.sstSi.forEach((x, i) => { const c = kids(x); if (c.length === 1 && ln(c[0]) === 't' && !this._sstMap.has(this.sst[i])) this._sstMap.set(this.sst[i], i); }); }
      if (this._sstMap.has(s)) return this._sstMap.get(s);
      si = mk(d, 'si'); const t = mk(d, 't'); if (/^\s|\s$|\n/.test(s)) t.setAttributeNS(NS_XML, 'xml:space', 'preserve'); t.appendChild(d.createTextNode(s)); si.appendChild(t);
    }
    root.appendChild(si); this.sstSi.push(si); this.sst.push(s); const idx = this.sst.length - 1;
    if (this._sstMap && kids(si).length === 1) this._sstMap.set(s, idx);
    root.setAttribute('uniqueCount', String(this.sst.length)); root.setAttribute('count', String(Math.max(+(root.getAttribute('count') || 0) + 1, this.sst.length)));
    this.touch(this.sstPath); return idx;
  }
  setCached(sh, r, c, value) { // 数式は残して表示用の値だけ更新
    const el = this.cellEl(sh, r, c); if (!el || !kid(el, 'f')) return;
    let v = kid(el, 'v'); const s = String(value);
    if (v && txt(v) === s) return;
    this.touch(sh.path);
    if (!v) { v = mk(sh.doc, 'v'); el.appendChild(v); }
    v.textContent = s;
    if (typeof value === 'number') el.removeAttribute('t'); else el.setAttribute('t', 'str');
  }
  merges(sh) { const m = kid(sh.doc.documentElement, 'mergeCells'); return m ? kids(m, 'mergeCell').map(e => ({ el: e, g: pRange(e.getAttribute('ref')) })) : []; }
  mergeAt(sh, r, c) { return this.merges(sh).map(x => x.g).find(g => g && r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2) || null; }

  /* ---- 行の挿入/削除 (n>0 挿入 at の前に / n<0 at から削除) ---- */
  shiftRows(sh, at, n, tpl) {
    this.touch(sh.path);
    const k = -n, end = at + k - 1;
    const rows = kids(sh.sd, 'row');
    let tplRow = null;
    if (n > 0 && tpl) { const t = this.rows(sh).get(tpl); if (t) tplRow = t.cloneNode(true); }
    for (const row of rows) {
      const r = +row.getAttribute('r');
      if (n < 0 && r >= at && r <= end) { sh.sd.removeChild(row); continue; }
      const nr = n > 0 ? (r >= at ? r + n : r) : (r > end ? r - k : r);
      if (nr !== r) { row.setAttribute('r', nr); for (const c of kids(row, 'c')) c.setAttribute('r', aRef(nr, pRef(c.getAttribute('r')).c)); }
    }
    sh._rows = null;
    if (n > 0) for (let i = 0; i < n; i++) {
      const nr = at + i;
      let row;
      if (tplRow) {
        row = tplRow.cloneNode(true); row.setAttribute('r', nr);
        for (const c of kids(row, 'c')) { c.setAttribute('r', aRef(nr, pRef(c.getAttribute('r')).c)); while (c.firstChild) c.removeChild(c.firstChild); c.removeAttribute('t'); }
      } else { row = mk(sh.doc, 'row'); row.setAttribute('r', nr); }
      const after = kids(sh.sd, 'row').find(x => +x.getAttribute('r') > nr);
      sh.sd.insertBefore(row, after || null);
    }
    sh._rows = null;
    const root = sh.doc.documentElement;
    // merges
    const mc = kid(root, 'mergeCells');
    if (mc) {
      for (const m of kids(mc, 'mergeCell')) { const g = adjRange(pRange(m.getAttribute('ref')), at, n); if (!g || (g.r1 === g.r2 && g.c1 === g.c2)) mc.removeChild(m); else m.setAttribute('ref', aRange(g)); }
      const cnt = kids(mc, 'mergeCell').length; if (!cnt) root.removeChild(mc); else mc.setAttribute('count', cnt);
    }
    for (const name of ['conditionalFormatting', 'dataValidation', 'selection', 'protectedRange']) for (const e of all(root, name)) if (e.getAttribute('sqref')) { const s = adjSqref(e.getAttribute('sqref'), at, n); if (s) e.setAttribute('sqref', s); else if (name !== 'selection') e.parentNode.removeChild(e); else e.setAttribute('sqref', 'A1'); }
    for (const e of all(root, 'autoFilter')) { const g = e.getAttribute('ref') && adjRange(pRange(e.getAttribute('ref')), at, n); if (g) e.setAttribute('ref', aRange(g)); else e.parentNode.removeChild(e); }
    for (const r of this._sheetRels(sh)) if (/\/table$/.test(r.getAttribute('Type'))) { const tp = relPath(sh.path, r.getAttribute('Target')); const td = this.parts[tp]; if (!td) continue; const tr0 = td.documentElement; const g = tr0.getAttribute('ref') && adjRange(pRange(tr0.getAttribute('ref')), at, n); if (g) { tr0.setAttribute('ref', aRange(g)); for (const af of all(tr0, 'autoFilter')) af.setAttribute('ref', aRange(g)); this.touch(tp); } }
    for (const e of all(root, 'selection')) if (e.getAttribute('activeCell')) { const s = adjSqref(e.getAttribute('activeCell'), at, n); e.setAttribute('activeCell', s || 'A1'); }
    for (const e of all(root, 'hyperlink')) { const s = adjSqref(e.getAttribute('ref') || '', at, n); if (s) e.setAttribute('ref', s); else e.parentNode.removeChild(e); }
    for (const e of all(root, 'pane')) if (e.getAttribute('topLeftCell')) { const s = adjSqref(e.getAttribute('topLeftCell'), at, n); e.setAttribute('topLeftCell', s || 'A1'); }
    const dim = kid(root, 'dimension'); if (dim) { const mr = Math.max(1, this.maxRow(sh)); const g = pRange(dim.getAttribute('ref') || 'A1'); if (g) { g.r2 = Math.max(g.r1, mr); dim.setAttribute('ref', aRange(g)); } }
    const rb = kid(root, 'rowBreaks');
    if (rb) {
      for (const b of kids(rb, 'brk')) { const id = +b.getAttribute('id'); if (n > 0) { if (id >= at) b.setAttribute('id', id + n); } else if (id >= at && id <= end) rb.removeChild(b); else if (id > end) b.setAttribute('id', id - k); }
      const cnt = kids(rb, 'brk').length; if (!cnt) root.removeChild(rb); else { rb.setAttribute('count', cnt); rb.setAttribute('manualBreakCount', kids(rb, 'brk').filter(b => b.getAttribute('man') === '1').length); }
    }
    // 数式（全シート・名前定義）
    this._shiftAllFormulas(sh.name, at, n);
    // 図形・コメント
    for (const r of this._sheetRels(sh)) {
      const t = r.getAttribute('Type'); if (r.getAttribute('TargetMode') === 'External') continue;
      const p = relPath(sh.path, r.getAttribute('Target')); const d = this.parts[p]; if (!d) continue;
      if (/\/drawing$/.test(t)) { this.touch(p); this._shiftDrawing(d, at, n); }
      else if (/vmlDrawing$/.test(t)) { this.touch(p); this._shiftVml(d, at, n); }
      else if (/comments$/.test(t)) { this.touch(p); for (const c of all(d.documentElement, 'comment')) { const s = adjSqref(c.getAttribute('ref'), at, n); if (s && n < 0 && pRef(s) && pRef(c.getAttribute('ref')).r >= at && pRef(c.getAttribute('ref')).r <= end) c.parentNode.removeChild(c); else if (s) c.setAttribute('ref', s); else c.parentNode.removeChild(c); } }
    }
  }
  _shiftAllFormulas(target, at, n) {
    for (const s of this.sheets) {
      if (s.chart) continue;
      let hit = false;
      for (const f of all(s.sd, 'f')) { const t = txt(f); if (!t) continue; const nt = shiftFormula(t, s.name, target, at, n); if (nt !== t) { f.textContent = nt; hit = true; } }
      for (const name of ['formula', 'formula1', 'formula2']) for (const f of all(s.doc.documentElement, name)) { if (ln(f.parentNode) === 'sheetData') continue; const t = txt(f); const nt = shiftFormula(t, s.name, target, at, n); if (nt !== t) { f.textContent = nt; hit = true; } }
      if (hit) this.touch(s.path);
    }
    for (const d of all(this.wb.documentElement, 'definedName')) {
      const t = txt(d); const lid = d.getAttribute('localSheetId'); const own = lid != null ? (this.sheets[+lid] || {}).name : null;
      const nt = shiftFormula(t, own, target, at, n); if (nt !== t) { d.textContent = nt; this.touch(this.wbPath); }
    }
  }
  _shiftDrawing(d, at, n) {
    const a0 = at - 1, k = -n, e0 = a0 + k - 1;
    for (const anc of [...all(d.documentElement, 'twoCellAnchor'), ...all(d.documentElement, 'oneCellAnchor')]) {
      const from = kid(anc, 'from'), to = kid(anc, 'to');
      const fr = kid(from, 'row'), tr = to ? kid(to, 'row') : null;
      const r1 = +txt(fr), r2 = tr ? +txt(tr) : r1;
      if (n > 0) { if (r1 >= a0) fr.textContent = r1 + n; if (tr && r2 >= a0) tr.textContent = r2 + n; continue; }
      if (r1 >= a0 && r1 <= e0) { if (tr && r2 > e0) { fr.textContent = a0; const ro = kid(from, 'rowOff'); if (ro) ro.textContent = '0'; tr.textContent = r2 - k; continue; } anc.parentNode.removeChild(anc); continue; }
      if (r1 > e0) fr.textContent = r1 - k;
      if (tr) { if (r2 > e0) tr.textContent = r2 - k; else if (r2 >= a0) tr.textContent = a0; }
    }
  }
  _shiftVml(d, at, n) {
    const a0 = at - 1, k = -n, e0 = a0 + k - 1;
    for (const cd of all(d.documentElement, 'ClientData')) {
      const row = kid(cd, 'Row'), anc = kid(cd, 'Anchor');
      if (row) { const r = +txt(row); if (n > 0 && r >= a0) row.textContent = r + n; else if (n < 0) { if (r >= a0 && r <= e0) { const sh = cd.parentNode; sh.parentNode.removeChild(sh); continue; } if (r > e0) row.textContent = r - k; } }
      if (anc) { const v = txt(anc).split(',').map(x => +x.trim()); for (const i of [2, 6]) { if (n > 0) { if (v[i] >= a0) v[i] += n; } else if (v[i] > e0) v[i] -= k; else if (v[i] >= a0) v[i] = a0; } anc.textContent = v.join(', '); }
    }
  }

  /* ---- シート複製・削除 ---- */
  _newName(prefix, ext, used) { let i = 1; while (this.zip.file(`${prefix}${i}.${ext}`) || used.has(`${prefix}${i}.${ext}`) || this.parts[`${prefix}${i}.${ext}`] || (this._binCopies || []).some(x => x[1] === `${prefix}${i}.${ext}`) || (this._media || []).some(x => x[0] === `${prefix}${i}.${ext}`)) i++; const p = `${prefix}${i}.${ext}`; used.add(p); return p; }
  _ctOverride(path) { return kids(this.ct.documentElement, 'Override').find(o => o.getAttribute('PartName') === '/' + path); }
  _addCt(path, type) { if (!type || this._ctOverride(path)) return; const o = this.ct.createElementNS(this.ct.documentElement.namespaceURI, 'Override'); o.setAttribute('PartName', '/' + path); o.setAttribute('ContentType', type); this.ct.documentElement.appendChild(o); this.touch('[Content_Types].xml'); }
  _ctType(path) { const o = this._ctOverride(path); if (o) return o.getAttribute('ContentType'); return null; }
  _putPart(path, doc) { this.parts[path] = doc; this.touch(path); }
  validName(name) {
    let n = String(name || '').replace(/[\[\]:*?\/\\]/g, '').replace(/^'+|'+$/g, '').slice(0, 31).trim() || 'Sheet';
    const used = new Set(this.sheets.map(s => s.name.toLowerCase()));
    if (!used.has(n.toLowerCase())) return n;
    for (let i = 2; ; i++) { const c = n.slice(0, 31 - String(i).length - 1) + '_' + i; if (!used.has(c.toLowerCase())) return c; }
  }
  copySheet(src, newName, insertIdx) {
    newName = this.validName(newName);
    const used = new Set();
    const path = this._newName('xl/worksheets/sheet', 'xml', used);
    const doc = parse(ser(src.doc));
    for (const v of all(doc.documentElement, 'sheetView')) v.removeAttribute('tabSelected');
    for (const el of [doc.documentElement, ...all(doc.documentElement, '*')]) for (const a of [...el.attributes]) if ((a.localName || a.name.replace(/^.*:/, '')) === 'uid') el.removeAttributeNode(a);
    for (const t of all(doc.documentElement, 'tableParts')) t.parentNode.removeChild(t);
    this._putPart(path, doc);
    this._addCt(path, this._ctType(src.path) || CT_SHEET);
    let rels = null; const rp = relsOf(path);
    if (src.rels) {
      rels = parse(ser(src.rels));
      for (const r of kids(rels.documentElement, 'Relationship')) {
        const t = r.getAttribute('Type'); if (r.getAttribute('TargetMode') === 'External') continue;
        const sp = relPath(src.path, r.getAttribute('Target'));
        const m = /^(.*\/)([A-Za-z]+?)(\d*)\.(\w+)$/.exec(sp);
        if (/(drawing|vmlDrawing|comments|printerSettings)$/.test(t) && m) {
          const np = this._newName(m[1] + m[2], m[4], used);
          const sd = this.parts[sp];
          if (sd) { this._putPart(np, parse(ser(sd))); }
          else { this._binCopies = this._binCopies || []; this._binCopies.push([sp, np]); }
          this._addCt(np, this._ctType(sp));
          // 画像などの子 rels はそのまま複製（同じ media を参照）
          const srp = relsOf(sp);
          if (this.zip.file(srp) || this.parts[srp]) { this._pendingRelCopy = this._pendingRelCopy || []; this._pendingRelCopy.push([srp, relsOf(np)]); }
          r.setAttribute('Target', '../' + np.split('/').slice(1).join('/'));
        } else { r.parentNode.removeChild(r); for (const e of all(doc.documentElement, '*')) if ((e.getAttributeNS(NS_R, 'id') || e.getAttribute('r:id')) === r.getAttribute('Id') && ln(e) !== 'hyperlink') e.parentNode.removeChild(e); }
      }
      this._putPart(rp, rels);
    }
    // workbook
    const wr = this.wbRels.documentElement; const ids = new Set(kids(wr).map(r => r.getAttribute('Id')));
    let rid; for (let i = 1; ; i++) if (!ids.has('rId' + i)) { rid = 'rId' + i; break; }
    const rel = this.wbRels.createElementNS(NS_PR, 'Relationship'); rel.setAttribute('Id', rid); rel.setAttribute('Type', T_SHEET);
    rel.setAttribute('Target', path.startsWith(this.wbPath.replace(/[^/]*$/, '')) ? path.slice(this.wbPath.replace(/[^/]*$/, '').length) : '/' + path);
    wr.appendChild(rel); this.touch(this.wbRelsPath);
    const sheetsEl = kid(this.wb.documentElement, 'sheets');
    const el = mk(this.wb, 'sheet');
    el.setAttribute('name', newName);
    el.setAttribute('sheetId', Math.max(...this.sheets.map(s => +s.el.getAttribute('sheetId') || 0)) + 1);
    el.setAttributeNS(NS_R, 'r:id', rid);
    sheetsEl.insertBefore(el, this.sheets[insertIdx] ? this.sheets[insertIdx].el : null);
    this.touch(this.wbPath);
    // 名前定義
    const srcIdx = this.sheets.indexOf(src);
    const dn = kid(this.wb.documentElement, 'definedNames');
    if (dn) {
      const copies = [];
      for (const d of kids(dn, 'definedName')) {
        const lid = d.getAttribute('localSheetId');
        if (lid != null && +lid === srcIdx) { const c = d.cloneNode(true); c.textContent = mapRefs(txt(d), (s, ref, pre) => s === src.name ? quoteName(newName) + '!' + ref : undefined); copies.push(c); }
        if (lid != null && +lid >= insertIdx) d.setAttribute('localSheetId', +lid + 1);
      }
      for (const c of copies) { c.setAttribute('localSheetId', insertIdx); dn.appendChild(c); }
    }
    const sh = { name: newName, el, rid, path, doc, relsPath: rp, rels, hidden: false };
    this.sheets.splice(insertIdx, 0, sh);
    this._normSheet(sh);
    // 自シート参照の名前を新名に
    for (const f of all(sh.sd, 'f')) { const t = txt(f); const nt = mapRefs(t, (s, ref, pre) => s === src.name ? quoteName(newName) + '!' + ref : undefined); if (nt !== t) f.textContent = nt; }
    this._fixBookViews();
    return sh;
  }
  // シートの並び（タブの順番）を入れ替える。印刷範囲など localSheetId 付きの名前も付け替える
  reorderSheets(order) {
    if (order.length !== this.sheets.length || order.some(s => !this.sheets.includes(s))) throw new Error('シートの並びが正しくありません');
    const oldIdx = new Map(this.sheets.map((s, i) => [s, i]));
    const map = {}; order.forEach((s, i) => { map[oldIdx.get(s)] = i; });
    const sheetsEl = kid(this.wb.documentElement, 'sheets');
    for (const s of order) sheetsEl.appendChild(s.el);
    const dn = kid(this.wb.documentElement, 'definedNames');
    if (dn) for (const d of kids(dn, 'definedName')) { const lid = d.getAttribute('localSheetId'); if (lid != null && map[+lid] != null) d.setAttribute('localSheetId', map[+lid]); }
    this.sheets.splice(0, this.sheets.length, ...order);
    this._fixBookViews(); this.touch(this.wbPath);
  }
  deleteSheet(sh) {
    const idx = this.sheets.indexOf(sh);
    const name = sh.name;
    sh.el.parentNode.removeChild(sh.el);
    const rel = kids(this.wbRels.documentElement).find(r => r.getAttribute('Id') === sh.rid); if (rel) rel.parentNode.removeChild(rel);
    const o = this._ctOverride(sh.path); if (o) o.parentNode.removeChild(o);
    this.touch('[Content_Types].xml'); this.touch(this.wbPath); this.touch(this.wbRelsPath);
    this._removed = this._removed || []; this._removed.push(sh.path, sh.relsPath);
    this.sheets.splice(idx, 1);
    const dn = kid(this.wb.documentElement, 'definedNames');
    if (dn) for (const d of kids(dn, 'definedName')) {
      const lid = d.getAttribute('localSheetId');
      let refsDel = false; mapRefs(txt(d), s => { if (s === name) refsDel = true; });
      if ((lid != null && +lid === idx) || refsDel) { dn.removeChild(d); continue; }
      if (lid != null && +lid > idx) d.setAttribute('localSheetId', +lid - 1);
    }
    if (dn && !kids(dn).length) dn.parentNode.removeChild(dn);
    for (const s of this.sheets) { if (s.chart) continue; let hit = false; for (const f of all(s.sd, 'f')) { const t = txt(f); const nt = mapRefs(t, (x) => x === name ? '#REF!' : undefined); if (nt !== t) { f.textContent = nt; hit = true; } } if (hit) this.touch(s.path); }
    this._fixBookViews();
  }
  _fixBookViews() {
    for (const v of all(this.wb.documentElement, 'workbookView')) { v.setAttribute('activeTab', Math.max(0, this.sheets.findIndex(s => !s.hidden))); v.setAttribute('firstSheet', 0); }
    this.sheets.forEach((s, i) => { if (s.chart) return; for (const v of all(s.doc.documentElement, 'sheetView')) { const want = i === Math.max(0, this.sheets.findIndex(x => !x.hidden)); if (want) { if (v.getAttribute('tabSelected') !== '1') { this.touch(s.path); v.setAttribute('tabSelected', '1'); } } else if (v.getAttribute('tabSelected')) { v.removeAttribute('tabSelected'); this.touch(s.path); } } });
    this.touch(this.wbPath);
  }
  printArea(sh) {
    const idx = this.sheets.indexOf(sh);
    const d = all(this.wb.documentElement, 'definedName').find(x => x.getAttribute('name') === '_xlnm.Print_Area' && +x.getAttribute('localSheetId') === idx);
    if (!d) return null; let g = null;
    mapRefs(txt(d), (s, ref) => { if (!g) g = pRange(ref.replace(/\$/g, '')); });
    return g;
  }
  setPrintAreaEnd(sh, r2) {
    const idx = this.sheets.indexOf(sh);
    const d = all(this.wb.documentElement, 'definedName').find(x => x.getAttribute('name') === '_xlnm.Print_Area' && +x.getAttribute('localSheetId') === idx);
    if (!d) return; let done = false;
    d.textContent = mapRefs(txt(d), (s, ref, pre) => { if (done) return undefined; done = true; const g = pRange(ref.replace(/\$/g, '')); g.r2 = r2; return pre + '$' + colStr(g.c1) + '$' + g.r1 + ':$' + colStr(g.c2) + '$' + g.r2; });
    this.touch(this.wbPath);
  }
  colWidths(sh) {
    const o = {}; const cols = kid(sh.doc.documentElement, 'cols'); if (!cols) return o;
    for (const c of kids(cols, 'col')) { const a = +c.getAttribute('min'), b2 = Math.min(+c.getAttribute('max'), a + 200); for (let i = a; i <= b2; i++) o[i] = { w: +c.getAttribute('width') || 9, el: c }; }
    return o;
  }
  setColWidths(sh, map) { // {colNo: width}
    const root = sh.doc.documentElement; let cols = kid(root, 'cols');
    if (!cols) { cols = mk(sh.doc, 'cols'); root.insertBefore(cols, kid(root, 'sheetData')); }
    const cur = this.colWidths(sh);
    const all = {}; for (const [c, v] of Object.entries(cur)) all[c] = { w: v.w, attrs: v.el };
    for (const [c, w] of Object.entries(map)) all[c] = { w, attrs: all[c] ? all[c].attrs : null };
    while (cols.firstChild) cols.removeChild(cols.firstChild);
    for (const c of Object.keys(all).map(Number).sort((a, b) => a - b)) {
      const el = mk(sh.doc, 'col'); const src = all[c].attrs;
      if (src) for (const a of [...src.attributes]) el.setAttribute(a.name, a.value);
      el.setAttribute('min', c); el.setAttribute('max', c); el.setAttribute('width', (+all[c].w).toFixed(2)); el.setAttribute('customWidth', '1');
      cols.appendChild(el);
    }
    this.touch(sh.path);
  }
  setPrintArea(sh, g) {
    const idx = this.sheets.indexOf(sh); const wb = this.wb.documentElement;
    const text = quoteName(sh.name) + '!$' + colStr(g.c1) + '$' + g.r1 + ':$' + colStr(g.c2) + '$' + g.r2;
    let dn = kid(wb, 'definedNames');
    if (!dn) { dn = mk(this.wb, 'definedNames'); const after = kids(wb).find(e => ['calcPr', 'oleSize', 'customWorkbookViews', 'pivotCaches', 'smartTagPr', 'smartTagTypes', 'webPublishing', 'fileRecoveryPr', 'webPublishObjects', 'extLst'].includes(ln(e))); wb.insertBefore(dn, after || null); }
    let d = kids(dn, 'definedName').find(x => x.getAttribute('name') === '_xlnm.Print_Area' && +x.getAttribute('localSheetId') === idx);
    if (!d) { d = mk(this.wb, 'definedName'); d.setAttribute('name', '_xlnm.Print_Area'); d.setAttribute('localSheetId', idx); dn.appendChild(d); }
    d.textContent = text; this.touch(this.wbPath);
  }
  addRowBreak(sh, id) {
    const root = sh.doc.documentElement; let rb = kid(root, 'rowBreaks');
    if (!rb) { rb = mk(sh.doc, 'rowBreaks'); const order = ['colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags', 'drawing', 'legacyDrawing', 'legacyDrawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst']; const after = kids(root).find(e => order.includes(ln(e))); root.insertBefore(rb, after || null); }
    if (kids(rb, 'brk').some(b => +b.getAttribute('id') === id)) return;
    const b = mk(sh.doc, 'brk'); b.setAttribute('id', id); b.setAttribute('max', '16383'); b.setAttribute('man', '1');
    const after = kids(rb, 'brk').find(x => +x.getAttribute('id') > id); rb.insertBefore(b, after || null);
    rb.setAttribute('count', kids(rb, 'brk').length); rb.setAttribute('manualBreakCount', kids(rb, 'brk').length); this.touch(sh.path);
  }
  // このツールで入れた簡易表（シートの名前定義 _CS_TBL_n で場所を覚えておく。Excelで行を足しても位置が追従する）
  sheetTables(sh) {
    const idx = this.sheets.indexOf(sh); const out = [];
    for (const d of all(this.wb.documentElement, 'definedName')) {
      if (!/^_CS_(TBL|FIG)_\d+$/.test(d.getAttribute('name') || '') || +d.getAttribute('localSheetId') !== idx) continue;
      const m = /!\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)\s*$/.exec(txt(d)); if (!m) continue;
      const g = pRange(m[1] + m[2] + ':' + m[3] + m[4]); if (g) out.push({ name: d.getAttribute('name'), kind: /_FIG_/.test(d.getAttribute('name')) ? 'fig' : 'tbl', ...g });
    }
    return out.sort((a, b) => a.r1 - b.r1);
  }
  addTableName(sh, g, pre = '_CS_TBL_') {
    const idx = this.sheets.indexOf(sh); let dn = kid(this.wb.documentElement, 'definedNames');
    if (!dn) { dn = mk(this.wb, 'definedNames'); const after = kid(this.wb.documentElement, 'sheets'); after.parentNode.insertBefore(dn, after.nextSibling); }
    const used = new Set(kids(dn, 'definedName').filter(d => +d.getAttribute('localSheetId') === idx).map(d => d.getAttribute('name')));
    let k = 1; while (used.has(pre + k)) k++;
    const d = mk(this.wb, 'definedName'); d.setAttribute('name', pre + k); d.setAttribute('localSheetId', idx); d.setAttribute('hidden', '1');
    d.appendChild(this.wb.createTextNode(quoteName(sh.name) + '!' + aRange(g).replace(/([A-Z]+)(\d+)/g, '$$$1$$$2'))); dn.appendChild(d); this.touch(this.wbPath);
    return pre + k;
  }
  removeTableName(sh, name) {
    const idx = this.sheets.indexOf(sh); const dn = kid(this.wb.documentElement, 'definedNames'); if (!dn) return;
    for (const d of kids(dn, 'definedName')) if (d.getAttribute('name') === name && +d.getAttribute('localSheetId') === idx) dn.removeChild(d);
    if (!kids(dn).length) dn.parentNode.removeChild(dn); this.touch(this.wbPath);
  }
  /* ---- 画像（図） ---- */
  _drawingOf(sh, create) {
    const rel = this._sheetRels(sh).find(r => /\/drawing$/.test(r.getAttribute('Type')));
    if (rel) { const p = relPath(sh.path, rel.getAttribute('Target')); return { path: p, doc: this.parts[p], rels: this.parts[relsOf(p)] || null }; }
    if (!create) return null;
    const used = new Set(); const p = this._newName('xl/drawings/drawing', 'xml', used);
    const doc = parse('<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/>');
    this._putPart(p, doc); this._addCt(p, 'application/vnd.openxmlformats-officedocument.drawing+xml');
    if (!sh.rels) { sh.rels = parse(`<Relationships xmlns="${NS_PR}"/>`); this._putPart(sh.relsPath, sh.rels); }
    const ids = new Set(kids(sh.rels.documentElement).map(r => r.getAttribute('Id'))); let rid; for (let i = 1; ; i++) if (!ids.has('rId' + i)) { rid = 'rId' + i; break; }
    const r = sh.rels.createElementNS(NS_PR, 'Relationship'); r.setAttribute('Id', rid); r.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing'); r.setAttribute('Target', '../drawings/' + p.split('/').pop()); sh.rels.documentElement.appendChild(r); this.touch(sh.relsPath);
    const root = sh.doc.documentElement; const el = mk(sh.doc, 'drawing'); el.setAttributeNS(NS_R, 'r:id', rid);
    const order = ['legacyDrawing', 'legacyDrawingHF', 'drawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];
    root.insertBefore(el, kids(root).find(e => order.includes(ln(e))) || null); this.touch(sh.path);
    return { path: p, doc, rels: null };
  }
  // 画像を貼る。g: {c1,c1o,r1,r1o,c2,c2o,r2,r2o}（0始まりの列・行とpxのずれ）、w,h: px
  addPicture(sh, g, w, h, bytes, ext, name, descr) {
    const D = this._drawingOf(sh, true);
    if (!D.rels) { D.rels = parse(`<Relationships xmlns="${NS_PR}"/>`); this._putPart(relsOf(D.path), D.rels); }
    const used = new Set(); const mp = this._newName('xl/media/image', ext, used); (this._media = this._media || []).push([mp, bytes]);
    const ct = this.ct.documentElement; if (!kids(ct, 'Default').some(d => (d.getAttribute('Extension') || '').toLowerCase() === ext)) { const d = this.ct.createElementNS(ct.namespaceURI, 'Default'); d.setAttribute('Extension', ext); d.setAttribute('ContentType', ext === 'png' ? 'image/png' : 'image/jpeg'); ct.insertBefore(d, kids(ct)[0] || null); this.touch('[Content_Types].xml'); }
    const ids = new Set(kids(D.rels.documentElement).map(r => r.getAttribute('Id'))); let rid; for (let i = 1; ; i++) if (!ids.has('rId' + i)) { rid = 'rId' + i; break; }
    const r = D.rels.createElementNS(NS_PR, 'Relationship'); r.setAttribute('Id', rid); r.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'); r.setAttribute('Target', '../media/' + mp.split('/').pop()); D.rels.documentElement.appendChild(r); this.touch(relsOf(D.path));
    let maxId = 1; for (const e of all(D.doc.documentElement, 'cNvPr')) maxId = Math.max(maxId, +e.getAttribute('id') || 0);
    const E = px => Math.round(px * 9525); const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
    const xml = `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NS_R}"><xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${g.c1}</xdr:col><xdr:colOff>${E(g.c1o)}</xdr:colOff><xdr:row>${g.r1}</xdr:row><xdr:rowOff>${E(g.r1o)}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${g.c2}</xdr:col><xdr:colOff>${E(g.c2o)}</xdr:colOff><xdr:row>${g.r2}</xdr:row><xdr:rowOff>${E(g.r2o)}</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${maxId + 1}" name="${x(name)}" descr="${x(descr || '')}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;
    const frag = parse(xml).documentElement.firstChild;
    D.doc.documentElement.appendChild(D.doc.importNode ? D.doc.importNode(frag, true) : frag.cloneNode(true)); this.touch(D.path);
  }
  // シートの画像の一覧（プレビュー用）
  sheetPictures(sh) {
    const D = this._drawingOf(sh, false); if (!D || !D.doc) return [];
    const rmap = {}; if (D.rels) for (const r of kids(D.rels.documentElement)) rmap[r.getAttribute('Id')] = r.getAttribute('TargetMode') === 'External' ? null : relPath(D.path, r.getAttribute('Target'));
    const out = []; const num = (el, n) => +txt(kid(el, n) || { textContent: 0 }) || 0;
    for (const anc of [...all(D.doc.documentElement, 'twoCellAnchor'), ...all(D.doc.documentElement, 'oneCellAnchor')]) {
      const pic = kid(anc, 'pic'); if (!pic) continue; const blip = all(pic, 'blip')[0]; if (!blip) continue;
      const rid = blip.getAttributeNS(NS_R, 'embed') || blip.getAttribute('r:embed'); const media = rmap[rid]; if (!media) continue;
      const f = kid(anc, 'from'), t = kid(anc, 'to'), ext = kid(anc, 'ext') || all(pic, 'ext').find(x => x.getAttribute('cx')); const nv = all(pic, 'cNvPr')[0];
      out.push({ name: nv ? nv.getAttribute('name') : '', descr: nv ? nv.getAttribute('descr') || '' : '', media, from: { c: num(f, 'col'), co: num(f, 'colOff') / 9525, r: num(f, 'row'), ro: num(f, 'rowOff') / 9525 }, to: t ? { c: num(t, 'col'), co: num(t, 'colOff') / 9525, r: num(t, 'row'), ro: num(t, 'rowOff') / 9525 } : null, ext: ext ? { w: +ext.getAttribute('cx') / 9525, h: +ext.getAttribute('cy') / 9525 } : null });
    }
    return out;
  }
  removePicture(sh, name) {
    const D = this._drawingOf(sh, false); if (!D || !D.doc) return;
    for (const anc of [...all(D.doc.documentElement, 'twoCellAnchor'), ...all(D.doc.documentElement, 'oneCellAnchor')]) { const nv = all(anc, 'cNvPr')[0]; if (nv && nv.getAttribute('name') === name) { anc.parentNode.removeChild(anc); this.touch(D.path); } }
  }
  async mediaBytes(path) { const m = (this._media || []).find(x => x[0] === path); if (m) return m[1]; const f = this.zip.file(path); return f ? f.async('uint8array') : null; }
  // 使われなくなった画像の参照を片付ける（保存の前に）
  _cleanMedia() {
    for (const sh of this.sheets) { const D = sh.chart ? null : this._drawingOf(sh, false); if (!D || !D.doc || !D.rels) continue;
      const used = new Set(all(D.doc.documentElement, 'blip').map(b => b.getAttributeNS(NS_R, 'embed') || b.getAttribute('r:embed')));
      for (const r of kids(D.rels.documentElement)) if (/\/image$/.test(r.getAttribute('Type')) && !used.has(r.getAttribute('Id'))) { r.parentNode.removeChild(r); this.touch(relsOf(D.path)); } }
    const refs = new Set(); for (const p in this.parts) { const d = this.parts[p]; if (!d || !/_rels\/.*\.rels$/.test(p)) continue; for (const r of kids(d.documentElement)) if (r.getAttribute('TargetMode') !== 'External') refs.add(relPath(p.replace(/_rels\/(.*)\.rels$/, '$1'), r.getAttribute('Target'))); }
    for (const [a, b] of this._pendingRelCopy || []) { const d = this.parts[a]; if (d) for (const r of kids(d.documentElement)) refs.add(relPath(b.replace(/_rels\/(.*)\.rels$/, '$1'), r.getAttribute('Target'))); }
    this._media = (this._media || []).filter(x => refs.has(x[0]));
  }
  rowBreaks(sh) { const rb = kid(sh.doc.documentElement, 'rowBreaks'); return rb ? kids(rb, 'brk').map(b => +b.getAttribute('id')) : []; }

  /* ---- 保存 ---- */
  async save() {
    const z = this.zip;
    for (const [a, b] of this._binCopies || []) { const f = z.file(a); if (f) z.file(b, await f.async('uint8array')); }
    for (const [a, b] of this._pendingRelCopy || []) { if (this.parts[a]) z.file(b, ser(this.parts[a])); else { const f = z.file(a); if (f) z.file(b, await f.async('string')); } }
    this._cleanMedia(); for (const [p, bytes] of this._media || []) z.file(p, bytes);
    // calcChain 削除・再計算フラグ
    if (this._calcChain) {
      const p = relPath(this.wbPath, this._calcChain.getAttribute('Target'));
      if (this._calcChain.parentNode) this._calcChain.parentNode.removeChild(this._calcChain); z.remove(p);
      const o = this._ctOverride(p); if (o) o.parentNode.removeChild(o);
      this.touch(this.wbRelsPath); this.touch('[Content_Types].xml'); this._calcChain = null;
    }
    let cp = kid(this.wb.documentElement, 'calcPr');
    if (!cp) { cp = mk(this.wb, 'calcPr'); const after = kids(this.wb.documentElement).find(e => ['oleSize', 'customWorkbookViews', 'pivotCaches', 'smartTagPr', 'smartTagTypes', 'webPublishing', 'fileRecoveryPr', 'webPublishObjects', 'extLst'].includes(ln(e))); this.wb.documentElement.insertBefore(cp, after || null); }
    cp.setAttribute('fullCalcOnLoad', '1'); this.touch(this.wbPath);
    // app.xml のシート名一覧はずれるので除去
    const app = await this._get('docProps/app.xml');
    if (app) { for (const n of ['HeadingPairs', 'TitlesOfParts']) for (const e of all(app.documentElement, n)) e.parentNode.removeChild(e); z.file('docProps/app.xml', ser(app)); }
    for (const p of this._removed || []) { if (!this.sheets.some(s => s.path === p || s.relsPath === p)) { z.remove(p); delete this.parts[p]; this.dirty.delete(p); } }
    // インライン文字列（以前の版で書いたもの）を共有文字列にそろえる
    if (this.sstDoc) for (const sh of this.sheets) {
      if (!sh.doc) continue; let ch = false;
      for (const c of all(sh.doc.documentElement, 'c')) {
        if (c.getAttribute('t') !== 'inlineStr') continue; const is = kid(c, 'is'); if (!is) continue;
        let idx;
        if (kids(is, 'r').length) { const si = mk(this.sstDoc, 'si'); for (const n of kids(is)) si.appendChild(this.sstDoc.importNode ? this.sstDoc.importNode(n, true) : n.cloneNode(true)); this.sstDoc.documentElement.appendChild(si); this.sstSi.push(si); this.sst.push(all(si, 't').filter(t => ln(t.parentNode) !== 'rPh').map(txt).join('')); idx = this.sst.length - 1; const root = this.sstDoc.documentElement; root.setAttribute('uniqueCount', String(this.sst.length)); this.touch(this.sstPath); }
        else idx = this._sstAdd(kids(is, 't').map(txt).join(''), null);
        while (c.firstChild) c.removeChild(c.firstChild); c.setAttribute('t', 's'); const v = mk(sh.doc, 'v'); v.appendChild(sh.doc.createTextNode(String(idx))); c.appendChild(v); ch = true;
      }
      if (ch) this.touch(sh.path);
    }
    for (const p of this.dirty) { const d = this.parts[p]; if (d) { let x = ser(d); if (!/^<\?xml/.test(x)) x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + x; z.file(p, x); } }
    return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
}

/* ================= チェックシート構造の解析と操作 ================= */
const HDR = { no: /^(No\.?|NO\.?|№)$/i, proc: /^工程$/, item: /チェック項目/, std: /基準値/, work: /^作業$/, date: /^日付$/, person: /担当/ };
const MEMO_RE = /^\s*\d{4}[.\/]\d{1,2}[.\/]\d{1,2}/;

class CheckBook {
  constructor(book) { this.b = book; this.today = new Date(); this.analyze(); }
  get sheets() { return this.b.sheets; }
  isCover(sh) { return /表紙/.test(sh.name); }
  isToc(sh) { return /目次/.test(sh.name); }
  analyze() {
    const b = this.b; this.pages = []; this.tocOf = {}; // cover -> toc
    const tocRe = /VLOOKUP\(\s*(\$?[A-Z]+\$?\d+)\s*,\s*'?([^'!]+?)'?!/;
    for (const sh of b.sheets) {
      if (sh.chart) continue; sh.pages = [];
      if (this.isToc(sh)) { sh.pages.push({ sheet: sh, start: 1, end: Math.max(1, b.maxRow(sh)), single: true }); for (const p of sh.pages) this._table(p); this.pages.push(...sh.pages); continue; }
      // ページの見出し: 「/47」のような総ページ数を参照しているセルを探す（表紙のM2・改訂履歴のN2 など、場所は問わない）
      const heads = [];
      for (const [r, row] of b.rows(sh)) for (const c of kids(row, 'c')) {
        const f = kid(c, 'f'); if (!f) continue;
        const ft = txt(f).trim();
        const m = /^(?:('(?:[^']|'')+'|[^'!]+)!)?\$?([A-Z]{1,3})\$?(\d+)$/.exec(ft); if (!m) continue;
        const rc = pRef(c.getAttribute('r'));
        if (!/^\/\s*\d+$/.test(b.val(sh, r, rc.c).trim())) continue;
        const src = m[1] ? (m[1][0] === "'" ? m[1].slice(1, -1).replace(/''/g, "'") : m[1]) : sh.name;
        heads.push({ r, c: rc.c, cover: src + '!' + m[2] + m[3] });
      }
      heads.sort((a, b2) => a.r - b2.r);
      const breaks = b.rowBreaks(sh);
      heads.forEach(h => {
        let pc = h.c - 1; let toc = null, titleRef = null, vm = null;
        // 同じ行の VLOOKUP(タイトル, 目次) のうち、タイトルが入っているものをページ番号セルとする
        for (let c = h.c - 1; c >= 1; c--) { const f = b.info(sh, h.r, c).f; const m = f && tocRe.exec(f); if (!m || !/目次/.test(m[2])) continue; const tr = pRef(m[1].replace(/\$/g, '')); if (!vm || b.val(sh, tr.r, tr.c) !== '') { vm = m; pc = c; titleRef = tr; toc = m[2]; if (b.val(sh, tr.r, tr.c) !== '') break; } }
        if (vm) this.tocOf[h.cover] = toc;
        if (!titleRef) { for (let c = 1; c <= pc; c++) { const v = b.val(sh, h.r + 1, c); if (v && !b.info(sh, h.r + 1, c).f) { titleRef = { r: h.r + 1, c }; break; } } }
        let start = Math.max(1, h.r - 2);
        const br = breaks.find(x => x + 1 >= h.r - 3 && x + 1 <= h.r); if (br != null) start = br + 1;
        h.page = { sheet: sh, start, pn: { r: h.r, c: pc }, pnFormula: !!vm, toc, cover: h.cover, total: { r: h.r, c: h.c }, title: titleRef };
      });
      if (!heads.length) {
        const pa = b.printArea(sh);
        sh.pages.push({ sheet: sh, start: 1, end: Math.max(pa ? pa.r2 : 0, b.maxRow(sh)), single: true });
      } else {
        const pa = b.printArea(sh);
        if (heads[0].page.start > 1) sh.pages.push({ sheet: sh, start: 1, end: heads[0].page.start - 1, single: true, lead: true });
        heads.forEach((h, i) => { const p = h.page; p.end = i + 1 < heads.length ? heads[i + 1].page.start - 1 : Math.max(pa ? pa.r2 : 0, this._lastUsed(sh)); sh.pages.push(p); });
      }
      for (const p of sh.pages) this._table(p);
      this.pages.push(...sh.pages);
    }
    for (const p of this.pages) if (!p.toc && p.cover && this.tocOf[p.cover]) p.toc = this.tocOf[p.cover];
    for (const p of this.pages) if (/記入例/.test(p.sheet.name)) { p.example = true; p.toc = null; p.cover = null; }
    this._memoCols();
  }
  _lastUsed(sh) { let m = 0; for (const [r, row] of this.b.rows(sh)) if (kids(row, 'c').some(c => kid(c, 'v') || kid(c, 'is') || kid(c, 'f'))) m = Math.max(m, r); return m; }
  title(p) { return p.title ? this.b.val(p.sheet, p.title.r, p.title.c) : p.sheet.name.trim(); }
  pageNo(p) {
    if (!p.pn) return null;
    if (p.toc) { const e = this.tocEntries(p.toc).find(x => x.title === this.title(p)); if (e && p.pnFormula) return e.no; }
    const v = this.b.val(p.sheet, p.pn.r, p.pn.c); return v === '' ? null : +v || v;
  }
  _src(key) { const i = key.lastIndexOf('!'); const sh = this.b.sheet(key.slice(0, i)); const rc = pRef(key.slice(i + 1)); return sh && rc ? { sh, r: rc.r, c: rc.c } : null; }
  totalOf(p) { if (!p.cover) return null; const s = this._src(p.cover); return s ? (this.b.val(s.sh, s.r, s.c) || '').replace(/^\/\s*/, '') : null; }
  _table(p) {
    const b = this.b, sh = p.sheet;
    p.cols = null; p.items = [];
    const maxC = Math.min(30, this._maxCol(sh));
    for (let r = p.start; r <= Math.min(p.end, p.start + 12); r++) {
      const cols = {};
      for (let c = 1; c <= maxC; c++) { const v = norm(b.val(sh, r, c)); if (!v) continue; for (const [k, re] of Object.entries(HDR)) if (!cols[k] && re.test(v.replace(/[／/]/g, '/'))) cols[k] = c; }
      if (cols.item && (cols.std || cols.work)) { p.hdr = r; p.cols = cols; break; }
    }
    if (!p.cols) {
      const prev = sh.pages && sh.pages.filter(x => x !== p && x.cols && x.start < p.start).pop();
      if (!prev || !p.title) return;
      p.cols = { ...prev.cols }; p.hdr = p.title.r;
      for (let r = p.title.r + 1; r <= Math.min(p.end, p.title.r + 6); r++) { if (/^\d+$/.test(b.val(sh, r, p.cols.no || 1))) { p.hdr = r - 1; break; } }
      p.inherited = true;
    }
    const C = p.cols;
    if (!C.no || !C.proc) {
      const cnt = {};
      for (let r = p.hdr + 1; r <= Math.min(p.end, p.hdr + 60); r++) for (let c = 1; c < C.item; c++) { const v = b.val(sh, r, c); if (!v) continue; cnt[c] = cnt[c] || { n: 0, t: 0 }; if (/^\d+(\.\d+)?$/.test(v)) cnt[c].n++; else cnt[c].t++; }
      if (!C.no) { let best = 0, bn = 0; for (const [c, k] of Object.entries(cnt)) if (k.n > bn) { bn = k.n; best = +c; } if (best) C.no = best; }
      if (!C.proc) { let best = 0, bt = 0; for (const [c, k] of Object.entries(cnt)) if (+c !== C.no && k.t > bt && k.t > k.n) { bt = k.t; best = +c; } if (best) C.proc = best; }
    }
    let cur = null;
    p.tables = b.sheetTables(sh).filter(t => t.r1 > p.hdr && t.r1 <= p.end);
    const stopAt = p.tables.length ? p.tables[0].r1 : p.end + 1;
    for (let r = p.hdr + 1; r < stopAt; r++) {
      const no = C.no ? b.val(sh, r, C.no) : '';
      const it = b.val(sh, r, C.item);
      const inItemMerge = (() => { const g = b.mergeAt(sh, r, C.item); return g && g.r1 < r; })();
      if (inItemMerge && cur) { cur.r2 = r; continue; }
      if (no !== '' || it !== '') { cur = { r1: r, r2: r }; p.items.push(cur); continue; }
      const other = [C.std, C.proc].some(c => c && b.val(sh, r, c) !== '');
      if (other && cur) { cur.r2 = r; continue; }
      cur = null;
    }
    // 大項目：同じページの中の「見出し（例：WEBカメラSA）＋表の見出し行（No／チェック項目…）」のまとまり
    // 項目の並び（index）は変えずに印だけ付ける（保存済みの操作ログと番号がずれないように）
    const isHdrRow = r => HDR.item.test(norm(b.val(sh, r, C.item))) && (!C.no || HDR.no.test(norm(b.val(sh, r, C.no))));
    p.items.forEach((it, i) => { if (!isHdrRow(it.r1)) return; it.sec = 'hdr'; const t = p.items[i - 1]; if (t && !t.sec && C.no && b.val(sh, t.r1, C.no) === '' && b.val(sh, t.r1, C.item) !== '') t.sec = 'title'; });
    // 最後の項目の後ろの空き行（書式だけある行）
    p.blank = [];
    const last = p.items.length ? p.items[p.items.length - 1].r2 : p.hdr;
    for (let r = last + 1; r < stopAt; r++) { if ([C.no, C.item, C.std].some(c => c && b.val(sh, r, c) !== '')) break; if (b.rows(sh).get(r) && kids(b.rows(sh).get(r), 'c').length) p.blank.push(r); else break; }
  }
  _maxCol(sh) { let m = 1; for (const row of this.b.rows(sh).values()) for (const c of kids(row, 'c')) m = Math.max(m, pRef(c.getAttribute('r')).c); return m; }
  _memoCols() {
    for (const sh of this.sheets) {
      if (sh.chart) continue; const cnt = {};
      for (const row of this.b.rows(sh).values()) for (const c of kids(row, 'c')) { const r = pRef(c.getAttribute('r')); const v = this.b.info(sh, r.r, r.c).v; if (MEMO_RE.test(v) && !/年/.test(v)) cnt[r.c] = (cnt[r.c] || 0) + 1; }
      const pa = this.b.printArea(sh);
      let best = null, bc = 0;
      for (const [c, k] of Object.entries(cnt)) if (k > bc && (!pa || +c > pa.c2)) { best = +c; bc = k; }
      if (!best) { const p = sh.pages.find(x => x.cols); if (p) best = (pa ? pa.c2 : Math.max(...Object.values(p.cols))) + 2; }
      sh.memoCol = best;
    }
  }
  memo(p, r, kind) { const c = p.sheet.memoCol; if (!c) return; this.b.set(p.sheet, r, c, dotDate(this.today) + ' ' + kind, { keepNum: false }); }

  refreshCache() {
    for (const p of this.pages) {
      if (!p.pn) continue;
      const no = this.pageNo(p); if (p.pnFormula && typeof no === 'number') this.b.setCached(p.sheet, p.pn.r, p.pn.c, no);
      const t = this.totalOf(p); if (t) this.b.setCached(p.sheet, p.total.r, p.total.c, '/' + t);
    }
  }
  /* ---- 目次 ---- */
  tocEntries(name) {
    const sh = this.b.sheet(name); if (!sh) return [];
    const o = [];
    for (const r of [...this.b.rows(sh).keys()].sort((a, b) => a - b)) { if (r === 1) continue; const t = this.b.val(sh, r, 1); if (t !== '') o.push({ r, title: t, no: +this.b.val(sh, r, 2) || null }); }
    return o;
  }
  _renumberToc(name) { const sh = this.b.sheet(name); let k = 1; for (const e of this.tocEntries(name)) { if (e.no == null) continue; if (e.no !== k) this.b.set(sh, e.r, 2, k); k++; } }
  _bumpTotal(cover, d) { const cv = this.b.sheet(cover); if (!cv) return; const v = this.b.val(cv, 2, 13); const m = /^\/?\s*(\d+)/.exec(v); if (m) this.b.set(cv, 2, 13, '/' + (+m[1] + d), { keepNum: false }); }
  _shiftConstPages(cover, from, d, except) { // 直接書かれたページ番号を詰める
    for (const p of this.pages) { if (p === except || p.cover !== cover || !p.pn || p.pnFormula || p.sheet.hidden) continue; const v = +this.b.val(p.sheet, p.pn.r, p.pn.c); if (v && v >= from) this.b.set(p.sheet, p.pn.r, p.pn.c, v + d); }
  }
  setTitle(p, t) {
    const old = this.title(p);
    // 目次の行は「同じ名前」→「空白・全角半角の違いだけの名前」の順で探す（見つからないと VLOOKUP が #N/A になる）
    if (p.toc) { const es = this.tocEntries(p.toc); const e = es.find(x => x.title === old) || es.find(x => norm(x.title) === norm(old)); if (e) this.b.set(this.b.sheet(p.toc), e.r, 1, t, { keepNum: false }); }
    if (p.title) this.b.set(p.sheet, p.title.r, p.title.c, t, { keepNum: false });
  }

  // 目次に名前がなく、ページ番号（VLOOKUP）が #N/A になるページ。直し方の案（sug：目次の行）も付ける
  tocMisses() {
    const out = []; const by = new Map();
    for (const p of this.pages) { if (!p.toc || !p.pnFormula || !p.title || p.sheet.hidden || p.example || !this.b.sheet(p.toc)) continue; if (!by.has(p.toc)) by.set(p.toc, []); by.get(p.toc).push(p); }
    for (const [toc, ps] of by) {
      const ents = this.tocEntries(toc).filter(e => e.no != null);
      const miss = ps.filter(p => !ents.some(e => e.title === this.title(p))); if (!miss.length) continue;
      const used = new Set(ps.map(p => this.title(p)));
      const orphan = ents.filter(e => !used.has(e.title)); const left = new Set(orphan);
      const pick = (p, f) => { const e = orphan.find(x => left.has(x) && f(x, norm(this.title(p)), norm(x.title))); if (e) left.delete(e); return e || null; };
      const sug = new Map();
      for (const p of miss) { const e = pick(p, (x, a, b) => a === b); if (e) sug.set(p, e); }
      for (const p of miss) if (!sug.has(p)) { const e = pick(p, (x, a, b) => b.length >= 3 && (a.includes(b) || b.includes(a))); if (e) sug.set(p, e); }
      const rest = miss.filter(p => !sug.has(p)); const restE = orphan.filter(e => left.has(e));
      if (rest.length && rest.length === restE.length) rest.forEach((p, i) => sug.set(p, restE[i])); // 残りが同じ数なら並び順で組み合わせる
      for (const p of miss) out.push({ p, toc, sug: sug.get(p) || null, orphan });
    }
    return out;
  }
  // 目次の行（r）の名前をページ名に合わせる。r が無いときは、前のページの次に目次の行を足す
  fixToc(p, r) {
    const b = this.b, tsh = b.sheet(p.toc); if (!tsh) throw new Error('目次が見つかりません'); const t = this.title(p);
    if (r) b.set(tsh, r, 1, t, { keepNum: false });
    else {
      const ents = this.tocEntries(p.toc); let prev = null;
      for (const q of this.pages) { if (q === p) break; if (q.toc !== p.toc || q.sheet.hidden || q.example) continue; const e = ents.find(x => x.title === this.title(q)); if (e) prev = e; }
      const at = prev ? prev.r + 1 : (ents.length ? ents[0].r : 2);
      b.shiftRows(tsh, at, 1, prev ? prev.r : (ents.length ? ents[0].r : null));
      b.set(tsh, at, 1, t, { keepNum: false }); b.set(tsh, at, 2, prev && prev.no ? prev.no + 1 : 1);
      this._renumberToc(p.toc);
    }
    this.analyze(); this.recountTotals();
  }

  /* ---- ページ番号の振り直し（シートのタブの順番が正。目次・番号・総ページ数をそれに合わせる） ---- */
  numberGroups() { return [...new Set(this.pages.filter(p => p.cover && !p.example && p.pn).map(p => p.cover))]; }
  // cover のまとまりの「あるべき姿」。drop: 目次から消す行（ページの無い目次の行）の行番号の Set。省略時は消さない
  numberPlan(cover, drop) {
    const b = this.b; const toc = this.tocOf[cover]; const tsh = toc ? b.sheet(toc) : null;
    const ents = tsh ? this.tocEntries(toc).filter(e => e.no != null) : [];
    const used = new Set(); const take = f => { const e = ents.find(x => !used.has(x) && f(x)); if (e) used.add(e); return e || null; };
    // ページ：タブの順番（＝this.pages の順番）で集める。並びは下で、今の目次の番号を優先して決める
    // 工程名が空で番号も出ていないページ（同じシートの2枚目以降など）は、目次に載せられないので数えない
    let ps = this.pages.filter(p => p.cover === cover && !p.example && p.pn && !p.lead && (String(this.title(p) || '').trim() || /^\d+$/.test(String(this.pageNo(p) || ''))));
    const ent = new Map();
    if (tsh) {
      for (const p of ps) { const t = this.title(p); const e = take(x => x.title === t); if (e) ent.set(p, e); }
      for (const p of ps) if (!ent.has(p) && p.pnFormula) { const t = norm(this.title(p)); const e = take(x => norm(x.title) === t); if (e) ent.set(p, e); }
      // 名前を変えたページ：古い名前が今の名前に含まれている（またはその逆）目次の行を使う（例：WEBカメラSA → WEBカメラSA/エアブローピアスSA）
      const named = new Set(ps.map(p => this.title(p)));
      for (const p of ps) if (!ent.has(p) && p.pnFormula) { const t = norm(this.title(p)); const e = take(x => !named.has(x.title) && norm(x.title).length >= 3 && (t.includes(norm(x.title)) || norm(x.title).includes(t))); if (e) ent.set(p, e); }
      for (const p of ps) if (!ent.has(p) && !p.pnFormula) { const v = +b.val(p.sheet, p.pn.r, p.pn.c); const e = v ? take(x => x.no === v) : null; if (e) ent.set(p, e); }
      ps = ps.filter(p => !p.sheet.hidden || ent.has(p)); // 非表示のシートは目次にあるときだけ数える
    } else ps = ps.filter(p => !p.sheet.hidden);
    // 並び順：今の番号（目次の番号・直接書かれた番号）があるページはその番号の順。
    // 番号の無いページ（新しく足したページなど）は、タブで1つ前のページのすぐ後ろ。表紙が途中にある（L72の【大物SA】【本機】など）場合もそのまま
    { let last = 0, k = 0; const key = new Map();
      for (const p of ps) { const e = ent.get(p); const v = e ? e.no : (!p.pnFormula ? parseFloat(b.val(p.sheet, p.pn.r, p.pn.c)) : NaN); if (v > 0) { last = v; k = 0; key.set(p, v); } else key.set(p, last + 0.001 * (++k)); }
      ps = ps.map((p, i) => ({ p, i })).sort((x, y) => key.get(x.p) - key.get(y.p) || x.i - y.i).map(x => x.p); }
    const orphan = ents.filter(e => !used.has(e));
    const dropSet = drop || new Set(); const keep = orphan.filter(e => !dropSet.has(e.r));
    // 残す目次の行は、元の番号の位置に置く（元の番号より小さいページの後ろ）
    const seq = ps.map(p => ({ p, e: ent.get(p) || null }));
    for (const o of keep.sort((x, y) => x.no - y.no)) { let at = 0; seq.forEach((x, i) => { const n = x.e ? x.e.no : null; if (n != null && n < o.no) at = i + 1; }); seq.splice(at, 0, { p: null, e: o }); }
    const changes = [];
    seq.forEach((x, i) => {
      const want = i + 1;
      if (x.p) {
        const now = this.pageNo(x.p); const t = this.title(x.p);
        if (+now !== want) changes.push({ kind: 'no', p: x.p, from: now, to: want });
        if (tsh && x.p.pnFormula && !x.e) changes.push({ kind: 'tocAdd', p: x.p, to: want });
        else if (tsh && x.p.pnFormula && x.e && x.e.title !== t) changes.push({ kind: 'tocName', p: x.p, from: x.e.title, to: t });
      } else if (x.e.no !== want) changes.push({ kind: 'tocNo', e: x.e, from: x.e.no, to: want });
    });
    for (const o of orphan) if (dropSet.has(o.r)) changes.push({ kind: 'tocDel', e: o });
    const tot = this._src(cover); const nowT = tot ? (b.val(tot.sh, tot.r, tot.c) || '').replace(/^\/\s*/, '') : '';
    if (tot && String(seq.length) !== nowT) changes.push({ kind: 'total', from: nowT, to: seq.length });
    return { cover, toc, seq, orphan, changes, n: seq.length };
  }
  syncNumbers(cover, drop) {
    const b = this.b; const P = this.numberPlan(cover, drop); const tsh = P.toc ? b.sheet(P.toc) : null;
    if (tsh) {
      const rows = this.tocEntries(P.toc).filter(e => e.no != null).map(e => e.r).sort((x, y) => x - y);
      let maxC = 2; for (const r of rows) { const row = b.rows(tsh).get(r); if (row) for (const c of kids(row, 'c')) maxC = Math.max(maxC, pRef(c.getAttribute('r')).c); }
      const rowVals = r => { const o = {}; for (let c = 1; c <= maxC; c++) if (c !== 2) { const inf = b.info(tsh, r, c); if (!inf.f) o[c] = inf.raw; } return o; };
      const vals = P.seq.map(x => { const o = x.e ? rowVals(x.e.r) : { 1: '' }; if (x.p && x.p.pnFormula) o[1] = this.title(x.p); else if (x.p && !x.e) o[1] = this.title(x.p); return o; });
      const N = vals.length;
      if (rows.length > N) { for (const r of rows.slice(N).sort((x, y) => y - x)) b.shiftRows(tsh, r, -1); rows.length = N; }
      while (rows.length < N) { const last = rows.length ? rows[rows.length - 1] : 1; b.shiftRows(tsh, last + 1, 1, rows.length ? last : null); rows.push(last + 1); }
      rows.forEach((r, i) => {
        const o = vals[i];
        for (let c = 1; c <= maxC; c++) { if (c === 2) continue; const inf = b.info(tsh, r, c); if (inf.f) continue; const v = o[c] === undefined ? '' : o[c]; if (String(inf.raw) !== String(v)) b.set(tsh, r, c, v === '' ? '' : (typeof v === 'number' ? v : String(v)), { keepNum: true }); }
        if (+b.val(tsh, r, 2) !== i + 1) b.set(tsh, r, 2, i + 1);
      });
    }
    // 直接書かれたページ番号
    P.seq.forEach((x, i) => { const p = x.p; if (p && p.pn && !p.pnFormula && +b.val(p.sheet, p.pn.r, p.pn.c) !== i + 1) b.set(p.sheet, p.pn.r, p.pn.c, i + 1); });
    const tot = this._src(cover); if (tot && /^\/?\s*\d*$/.test(b.val(tot.sh, tot.r, tot.c)) && b.val(tot.sh, tot.r, tot.c).replace(/^\/\s*/, '') !== String(P.n)) b.set(tot.sh, tot.r, tot.c, '/' + P.n, { keepNum: false });
    this.analyze();
  }
  syncAllNumbers() { for (const c of this.numberGroups()) this.syncNumbers(c); }

  /* ---- 項目操作 ---- */
  itemCols(p) { const C = p.cols; return ['no', 'proc', 'item', 'std', 'work', 'date', 'person'].filter(k => C[k]); }
  readItem(p, it) {
    const b = this.b, C = p.cols, o = { r1: it.r1, r2: it.r2 };
    for (const k of this.itemCols(p)) o[k] = b.val(p.sheet, it.r1, C[k]);
    if (C.proc) { const g = b.mergeAt(p.sheet, it.r1, C.proc); o.procTop = !g || g.r1 === it.r1; if (g && g.r1 !== it.r1) o.proc = b.val(p.sheet, g.r1, C.proc); }
    o.memo = p.sheet.memoCol ? b.val(p.sheet, it.r1, p.sheet.memoCol) : '';
    return o;
  }
  writeItem(p, it, data, kind = '変更') {
    const b = this.b, C = p.cols;
    for (const k of ['item', 'std', 'work', 'proc']) if (C[k] && data[k] !== undefined) {
      let r = it.r1; if (k === 'proc') { const g = b.mergeAt(p.sheet, it.r1, C.proc); if (g) r = g.r1; }
      if (b.val(p.sheet, r, C[k]) !== data[k]) b.set(p.sheet, r, C[k], data[k], { keepNum: false });
    }
    this.memo(p, it.r1, kind);
  }
  // after: 項目 index（-1 で先頭）の後ろに 1 行追加
  addItem(p, after, data) {
    const b = this.b, sh = p.sheet, C = p.cols;
    let r;
    const prev = after >= 0 ? p.items[after] : null;
    if (after === p.items.length - 1 && p.blank && p.blank.length) r = p.blank[0];
    else {
      r = prev ? prev.r2 + 1 : p.hdr + 1;
      // 大項目の見出しのすぐ下に入れるときは、見出しではなく普通の項目の書式をひな形にする
      const norm0 = prev && prev.sec ? (p.items.slice(after + 1).find(x => !x.sec) || p.items.find(x => !x.sec)) : null;
      const tpl = prev ? (prev.sec ? (norm0 ? norm0.r1 : prev.r1) : prev.r1) : (p.items[0] ? p.items[0].r1 : p.hdr + 1);
      const pa = b.printArea(sh);
      b.shiftRows(sh, r, 1, tpl);
      if (pa && pa.r2 === r - 1 && p.end >= r - 1) b.setPrintAreaEnd(sh, r);
      // 工程セルの結合を伸ばす（直前の工程グループに入れる）
      const newGroup = data.proc !== undefined && data.proc !== '';
      if (C.proc && prev && !newGroup) { const m = b.merges(sh).find(x => x.g && x.g.c1 === C.proc && x.g.r2 === r - 1 && x.g.r1 <= prev.r1); if (m) { m.g.r2 = r; m.el.setAttribute('ref', aRange(m.g)); } }
      if (C.proc && prev && !newGroup && !b.mergeAt(sh, r, C.proc) && b.val(sh, prev.r1, C.proc) !== '' && !b.mergeAt(sh, prev.r1, C.proc)) { this._mergeAdd(sh, { r1: prev.r1, c1: C.proc, r2: r, c2: C.proc }); }
      // 1 行項目の横結合を複製
      const tplA = tpl >= r ? tpl + 1 : tpl; // 行を入れた後の、ひな形の行番号
      if (prev) for (const m of b.merges(sh)) if (m.g && m.g.r1 === tplA && m.g.r2 === tplA && m.g.c1 !== m.g.c2) this._mergeAdd(sh, { r1: r, c1: m.g.c1, r2: r, c2: m.g.c2 });
      // 行の高さは項目テンプレートに合わせる（作業列の文字は複製）
    }
    if (C.work) { const src = prev && prev.sec ? (p.items.find(x => !x.sec) || null) : prev; const w = src ? b.val(sh, src.r1 + (src.r1 >= r && src !== prev ? 1 : 0), C.work) : (p.items[0] ? b.val(sh, p.items[0].r1, C.work) : ''); if (w && !b.val(sh, r, C.work)) b.set(sh, r, C.work, w, { keepNum: false }); }
    const it = { r1: r, r2: r };
    if (C.no) { const f0 = after < 0 && p.items[0] ? parseFloat(b.val(sh, p.items[0].r1 + (r <= p.items[0].r1 ? 1 : 0), C.no)) : NaN; b.set(sh, r, C.no, f0 > 0 ? f0 : 0); }
    this.writeItem(p, it, data, '追加');
    this.reanalyze(); this.renumber(this._samePage(p));
    return this._samePage(p);
  }
  _mergeAdd(sh, g) {
    const root = sh.doc.documentElement; let mc = kid(root, 'mergeCells');
    if (!mc) { mc = mk(sh.doc, 'mergeCells'); const sd = kid(root, 'sheetData'); let after = sd.nextSibling; const before = ['sheetCalcPr', 'sheetProtection', 'protectedRanges', 'scenarios', 'autoFilter', 'sortState', 'dataConsolidate', 'customSheetViews']; while (after && (after.nodeType !== 1 || before.includes(ln(after)))) after = after.nextSibling; root.insertBefore(mc, after); }
    const e = mk(sh.doc, 'mergeCell'); e.setAttribute('ref', aRange(g)); mc.appendChild(e); mc.setAttribute('count', kids(mc, 'mergeCell').length); this.b.touch(sh.path);
  }
  deleteItem(p, idx) {
    const it = p.items[idx]; const b = this.b, sh = p.sheet;
    const n = it.r2 - it.r1 + 1;
    // 工程名が消える場合は次の行に引き継ぐ
    if (p.cols.proc) { const g = b.mergeAt(sh, it.r1, p.cols.proc); if (g && g.r1 === it.r1 && g.r2 > it.r2) { const v = b.val(sh, g.r1, p.cols.proc); b.set(sh, it.r2 + 1, p.cols.proc, v, { keepNum: false }); } }
    // 消した項目の番号を、すぐ下の項目が引き継ぐ（大項目の中の 1 番を消しても、下が 1 番に繰り上がる）
    const C = p.cols; const nx = p.items[idx + 1];
    const myNo = C.no && !it.sec ? parseFloat(b.val(sh, it.r1, C.no)) : NaN;
    const nxNo = nx && !nx.sec && C.no && !b.info(sh, nx.r1, C.no).f ? parseFloat(b.val(sh, nx.r1, C.no)) : NaN;
    const inherit = myNo > 0 && nxNo > 0 && (idx === 0 || nxNo === myNo + 1);
    b.shiftRows(sh, it.r1, -n);
    this.reanalyze(); const np = this._samePage(p);
    if (inherit && np && np.items[idx] && !np.items[idx].sec) b.set(sh, np.items[idx].r1, C.no, myNo);
    this.renumber(np); return np;
  }
  moveItem(p, idx, d) {
    const j = idx + d; if (j < 0 || j >= p.items.length) return p;
    const A = this.readItem(p, p.items[idx]), B = this.readItem(p, p.items[j]);
    const keys = ['item', 'std', 'work'];
    const a = {}, bb = {}; for (const k of keys) { a[k] = B[k]; bb[k] = A[k]; }
    this.writeItem(p, p.items[idx], a, '変更'); this.writeItem(p, p.items[j], bb, '変更');
    if (p.sheet.memoCol) { const swap = (x, y) => { this.b.set(p.sheet, x.r1, p.sheet.memoCol, dotDate(this.today) + ' 順番変更', { keepNum: false }); }; swap(p.items[idx]); swap(p.items[j]); }
    return p;
  }
  canMove(p, idx, d) { const j = idx + d; if (j < 0 || j >= p.items.length) return false; const a = p.items[idx], b = p.items[j]; return !a.sec && !b.sec && a.r1 === a.r2 && b.r1 === b.r2; }
  // 大項目を追加：after の項目の下に「空き行・見出し・空き行・表の見出し行・項目」を入れる（見出しと表の見出しはこのページの書式をまねる）
  addSection(p, after, title, list) {
    const b = this.b, sh = p.sheet, C = p.cols; if (!C) throw new Error('チェック項目の表がないページです');
    title = String(title || '').trim(); if (!title) throw new Error('大項目の名前を入れてください');
    list = (list && list.length ? list : [{}]).slice(0, 50);
    const its = p.items; if (after == null || after < -1 || after >= its.length) after = its.length - 1;
    const prev = after >= 0 ? its[after] : null; if (prev && prev.sec) throw new Error('見出しのすぐ下には入れられません');
    const at = prev ? prev.r2 + 1 : p.hdr + 1, n = list.length;
    const pa = b.printArea(sh); const paEnd = pa && pa.r2 === at - 1;
    const tplItem = (prev || its.find(x => !x.sec) || { r1: null }).r1;
    const st = (r, c) => { const el = r ? b.cellEl(sh, r, c) : null; return el ? el.getAttribute('s') : null; };
    const hmerges = r => b.merges(sh).map(m => m.g).filter(g => g && g.r1 === r && g.r2 === r && g.c1 !== g.c2);
    const tR = p.title ? p.title.r : null, tC = p.title ? p.title.c : C.item;
    const tMer = tR ? hmerges(tR) : [], hMer = hmerges(p.hdr), iMer = tplItem ? hmerges(tplItem) : [];
    const hdrCells = kids(b.rows(sh).get(p.hdr) || mk(sh.doc, 'row'), 'c').map(c => ({ c: pRef(c.getAttribute('r')).c, v: b.val(sh, p.hdr, pRef(c.getAttribute('r')).c) })).filter(x => x.v !== '');
    const work = C.work && tplItem ? b.val(sh, tplItem, C.work) : '';
    const htOf = r => { const row = r ? b.rows(sh).get(r) : null; return row && row.getAttribute('ht'); };
    const tHt = htOf(tR);
    b.shiftRows(sh, at, 3);                       // 空き・見出し・空き
    b.shiftRows(sh, at + 3, 1, p.hdr);            // 表の見出し行（No／チェック項目…）
    b.shiftRows(sh, at + 4, n, tplItem ? tplItem + (tplItem >= at ? 4 : 0) : p.hdr); // 項目
    const tr = at + 1, hr = at + 3;
    b.set(sh, tr, tC, title, { keepNum: false, ...(st(tR, tC) ? { style: st(tR, tC) } : {}) });
    for (const g of tMer) this._mergeAdd(sh, { r1: tr, c1: g.c1, r2: tr, c2: g.c2 });
    if (tHt) { const row = b.rows(sh).get(tr); if (row) { row.setAttribute('ht', tHt); row.setAttribute('customHeight', '1'); } }
    for (const x of hdrCells) b.set(sh, hr, x.c, x.v, { keepNum: false });
    for (const g of hMer) this._mergeAdd(sh, { r1: hr, c1: g.c1, r2: hr, c2: g.c2 });
    list.forEach((d, j) => {
      const r = hr + 1 + j;
      if (C.no) b.set(sh, r, C.no, j + 1);
      if (C.item) b.set(sh, r, C.item, String(d.item || ''), { keepNum: false });
      if (C.std && d.std) b.set(sh, r, C.std, String(d.std), { keepNum: false });
      if (C.work && work) b.set(sh, r, C.work, work, { keepNum: false });
      for (const g of iMer) this._mergeAdd(sh, { r1: r, c1: g.c1, r2: r, c2: g.c2 });
      this.memo(p, r, '追加');
    });
    this.memo(p, tr, '大項目追加');
    if (paEnd) b.setPrintAreaEnd(sh, hr + n);
    this.reanalyze(); const np = this._samePage(p); this.renumber(np); return np;
  }
  // 大項目の見出しを消す（見出し・表の見出し行と、その上の空き行）。項目は残り、上の大項目の続きの番号になる
  deleteSection(p, idx) {
    const b = this.b, sh = p.sheet, its = p.items; let it = its[idx]; if (!it || !it.sec) throw new Error('大項目の見出しではありません');
    const h = it.sec === 'hdr' ? idx : (its[idx + 1] && its[idx + 1].sec === 'hdr' ? idx + 1 : -1); if (h < 0) throw new Error('表の見出し行が見つかりません');
    const t = its[h - 1] && its[h - 1].sec === 'title' ? h - 1 : h;
    let start = its[t].r1; const lim = t > 0 ? its[t - 1].r2 + 1 : p.hdr + 1;
    const C = p.cols; const empty = r => ![C.no, C.item, C.std].some(c => c && b.val(sh, r, c) !== '');
    while (start - 1 >= lim && empty(start - 1)) start--;
    const end = its[h].r2;
    b.shiftRows(sh, start, -(end - start + 1));
    this.reanalyze(); const np = this._samePage(p); this.renumber(np); return np;
  }
  // restart: 大項目の後は 1 から（「番号を振り直す」ボタン用）
  renumber(p, restart) {
    if (!p || !p.cols || !p.cols.no) return;
    const sh = p.sheet; const pages = [p];
    let n = null; let fresh = false;
    for (const pg of pages) for (const it of pg.items) {
      if (it.sec) { n = null; if (restart) fresh = true; continue; }
      const inf = this.b.info(sh, it.r1, pg.cols.no); if (inf.f) continue;
      if (fresh && n == null && inf.raw !== '' && !isNaN(parseFloat(inf.raw))) { fresh = false; if (parseFloat(inf.raw) !== 1) this.b.set(sh, it.r1, pg.cols.no, 1); n = 1; continue; }
      const v = parseFloat(inf.raw);
      if (n == null && (inf.raw === '' || isNaN(v))) continue;
      if (n == null) { if (isNaN(v) || inf.raw === '') continue; n = v; if (v === 0) { n = 1; this.b.set(sh, it.r1, pg.cols.no, 1); } continue; }
      n++;
      if (inf.raw === '' || isNaN(v)) { n = null; continue; }
      if (v !== n) this.b.set(sh, it.r1, pg.cols.no, n);
    }
  }
  reanalyze() { this.analyze(); }
  _samePage(p) { const sh = this.b.sheets.find(s => s === p.sheet || s.path === p.sheet.path); if (!sh || !sh.pages) return null; const i = Math.min(p.sheet.pages ? p.sheet.pages.findIndex(x => x.start === p.start) : 0, sh.pages.length - 1); return sh.pages.find(x => x.start === p.start) || sh.pages[Math.max(0, i)]; }

  /* ---- ページ操作 ---- */
  addPage(p, title, mode, pos) { // mode: 'blank' | 'copy' / pos: このページの後ろに入れる（省略時はひな形シートの最後のページ）
    const b = this.b, sh = p.sheet;
    pos = pos || sh.pages[sh.pages.length - 1];
    pos = pos.sheet.pages[pos.sheet.pages.length - 1];
    if (p.lead) throw new Error('このページはひな形にできません');
    const idx = b.sheets.indexOf(pos.sheet);
    const ns = b.copySheet(sh, title, idx + 1);
    const maxR = b.maxRow(ns);
    if (p.end < maxR) b.shiftRows(ns, p.end + 1, -(maxR - p.end));
    if (p.start > 1) b.shiftRows(ns, 1, -(p.start - 1));
    for (const br of b.rowBreaks(ns)) { /* 1 ページなので改ページ不要 */ }
    const rb = kid(ns.doc.documentElement, 'rowBreaks'); if (rb) rb.parentNode.removeChild(rb);
    const pa0 = b.printArea(sh); if (pa0) b.setPrintArea(ns, { r1: 1, c1: pa0.c1, r2: Math.max(1, p.end - p.start + 1), c2: pa0.c2 });
    this.analyze();
    const np = ns.pages[0];
    // ページ番号と目次
    const lastOfSheet = pos.sheet.pages[pos.sheet.pages.length - 1];
    const toc = lastOfSheet.toc || p.toc, cover = lastOfSheet.cover || p.cover;
    let newNo = null;
    if (toc && this.b.sheet(toc)) {
      const tsh = b.sheet(toc);
      const ents = this.tocEntries(toc);
      const ref = ents.find(e => e.title === this.title(lastOfSheet)) || ents.find(e => e.no === +this.pageNo(lastOfSheet));
      const at = ref ? ref.r + 1 : (ents.length ? ents[ents.length - 1].r + 1 : 2);
      newNo = ref ? ref.no + 1 : ents.length + 1;
      b.shiftRows(tsh, at, 1, ref ? ref.r : null);
      b.set(tsh, at, 1, title, { keepNum: false }); b.set(tsh, at, 2, newNo);
      this._renumberToc(toc);
    } else if (lastOfSheet.pn) newNo = (+this.b.val(lastOfSheet.sheet, lastOfSheet.pn.r, lastOfSheet.pn.c) || 0) + 1;
    if (cover && newNo) this._shiftConstPages(cover, newNo, 1, np);
    if (np.title) b.set(ns, np.title.r, np.title.c, title, { keepNum: false });
    if (np.pn && !np.pnFormula && newNo) b.set(ns, np.pn.r, np.pn.c, newNo);
    if (mode === 'blank' && np.cols) {
      for (const [r, row] of b.rows(ns)) if (r > np.hdr) for (const c of kids(row, 'c')) { const rc = pRef(c.getAttribute('r')); if (rc.c === np.cols.work) continue; const inf = b.info(ns, r, rc.c); if (!inf.f && inf.raw !== '') b.set(ns, r, rc.c, ''); }
    } else if (mode === 'blank') {
      // 特殊表: 見出し(ヘッダ 5 行)より下の文字だけ消す
      for (const [r, row] of b.rows(ns)) if (r > 5) for (const c of kids(row, 'c')) { const rc = pRef(c.getAttribute('r')); const inf = b.info(ns, rc.r, rc.c); if (!inf.f && inf.raw !== '') b.set(ns, rc.r, rc.c, ''); }
    }
    this.analyze(); this.recountTotals();
    return ns.pages[0];
  }
  // 列見出しと行数を指定して、ヘッダー（客先・文書番号・ページ番号・タイトル）付きの表ページを作る
  // 今のページの、チェック項目の下に簡易表を入れる（列幅は変えず、見出しの数に合わせてセルを結合）
  addInlineTable(p, title, headers, nRows) {
    const b = this.b, sh = p.sheet, C = p.cols; if (!C) throw new Error('チェック項目の表がないページです');
    headers = headers.map(h => String(h).trim()).filter(Boolean); nRows = Math.max(1, Math.min(100, nRows | 0));
    const cs = Object.values(C).filter(Boolean); const c1 = Math.min(...cs), c2 = Math.max(...cs, b.printArea(sh) ? Math.min(b.printArea(sh).c2, Math.max(...cs)) : 0);
    const m = c2 - c1 + 1, k = headers.length; if (k > m) throw new Error(`このページの表は${m}列なので、見出しは${m}個までです`);
    const st = (r, c) => { const el = b.cellEl(sh, r, c); return el ? el.getAttribute('s') : null; };
    const r0 = p.items.length ? p.items[0].r1 : p.hdr + 1;
    const sHead = st(p.hdr, C.item), sBody = st(r0, C.item), sNoH = C.no ? st(p.hdr, C.no) || sHead : sHead, sNo = C.no ? st(r0, C.no) || sBody : sBody;
    const sTitle = p.title ? st(p.title.r, p.title.c) : null;
    // 見出しごとの列の割り当て：列幅をなるべく均等に
    const cw = b.colWidths(sh); const w = c => cw[c] ? cw[c].w : 9; const isNo = h => /^(No\.?|NO\.?|№|番号)$/i.test(h.normalize('NFKC'));
    const spans = []; let c = c1;
    for (let i = 0; i < k; i++) {
      const left = k - i; const restW = (() => { let t = 0; for (let x = c; x <= c2; x++) t += w(x); return t; })();
      const target = isNo(headers[i]) ? 0 : restW / left; let e = c, acc = w(c);
      while (e < c2 - (left - 1) && acc < target * 0.85) { e++; acc += w(e); }
      if (i === k - 1) e = c2; spans.push([c, e]); c = e + 1;
    }
    // 入れる位置：最後の項目（後ろの空き行も含む）の下。ページの最後まで埋まっているときはページ区切りも下げる
    const lastItem = p.items.length ? p.items[p.items.length - 1].r2 : p.hdr;
    const lastRow = p.blank && p.blank.length ? Math.max(lastItem, p.blank[p.blank.length - 1]) : lastItem;
    const at = lastRow + 1, n = nRows + 3; const pa = b.printArea(sh); const atEnd = at > p.end;
    b.shiftRows(sh, at, n);
    if (atEnd) {
      const rb = kid(sh.doc.documentElement, 'rowBreaks'); if (rb) for (const x of kids(rb, 'brk')) if (+x.getAttribute('id') === p.end) x.setAttribute('id', p.end + n);
      if (pa && pa.r2 === p.end) b.setPrintArea(sh, { ...pa, r2: p.end + n });
    }
    const put = (r, i, v, s) => { const [a, z] = spans[i]; b.set(sh, r, a, v, { keepNum: false, ...(s ? { style: s } : {}) }); for (let x = a + 1; x <= z; x++) b.set(sh, r, x, '', s ? { style: s } : {}); if (z > a) this._mergeAdd(sh, { r1: r, c1: a, r2: r, c2: z }); };
    const tr = at + 1, hr = at + 2;
    b.set(sh, tr, c1, '■ ' + title, { keepNum: false, ...(sTitle ? { style: sTitle } : {}) }); for (let x = c1 + 1; x <= c2; x++) b.set(sh, tr, x, '', sTitle ? { style: sTitle } : {}); this._mergeAdd(sh, { r1: tr, c1, r2: tr, c2 });
    headers.forEach((h, i) => put(hr, i, h, isNo(h) ? sNoH : sHead));
    for (let j = 1; j <= nRows; j++) headers.forEach((h, i) => put(hr + j, i, isNo(h) ? j : '', isNo(h) ? sNo : sBody));
    const ht = (r, v) => { const row = b.rows(sh).get(r); if (row) { row.setAttribute('ht', v); row.setAttribute('customHeight', '1'); } };
    ht(at, '9'); ht(tr, '24'); ht(hr, '21'); for (let j = 1; j <= nRows; j++) ht(hr + j, '21');
    b.addTableName(sh, { r1: at, c1, r2: hr + nRows, c2 });
    this.analyze();
    return this._samePage(p);
  }
  // ページの中に図（画像）を入れる。fig: {w,h(画像のpx), pct(幅%), align:'left'|'center', bytes, ext, title, descr}
  addFigure(p, fig, atRow) {
    const b = this.b, sh = p.sheet, C = p.cols;
    const cs = C ? Object.values(C).filter(Boolean) : []; const pa = b.printArea(sh);
    const c1 = cs.length ? Math.min(...cs) : (pa ? pa.c1 : 1), c2 = cs.length ? Math.max(...cs) : (pa ? pa.c2 : 8);
    const cw = b.colWidths(sh); const dW = 8.43; const px = c => { const x = cw[c]; const w = x ? x.w : dW; return Math.round(w * 7 + 5); };
    const totalW = (() => { let t = 0; for (let c = c1; c <= c2; c++) t += px(c); return t; })();
    const W = Math.max(40, Math.round(totalW * 0.97 * Math.min(1, (fig.pct || 100) / 100))); const H = Math.round(W * fig.h / fig.w);
    const blocks = b.sheetTables(sh).filter(t => t.r1 > (p.hdr || p.start) && t.r1 <= p.end);
    let at = atRow;
    if (!at) {
      const lastItem = p.items && p.items.length ? p.items[p.items.length - 1].r2 : (p.hdr || p.start);
      let lastRow = p.blank && p.blank.length ? Math.max(lastItem, p.blank[p.blank.length - 1]) : lastItem;
      if (!C) { lastRow = p.start; for (let r = p.start; r <= p.end; r++) { const row = b.rows(sh).get(r); if (row && kids(row, 'c').some(c => b.val(sh, r, pRef(c.getAttribute('r')).c) !== '')) lastRow = r; } }
      for (const t of blocks) lastRow = Math.max(lastRow, t.r2);
      at = lastRow + 1;
    }
    const RH = 20, n = Math.max(1, Math.ceil((H + 6) / RH)); const atEnd = at > p.end; const total = n + 1;
    b.shiftRows(sh, at, total);
    if (atEnd) {
      const rb = kid(sh.doc.documentElement, 'rowBreaks'); if (rb) for (const x of kids(rb, 'brk')) if (+x.getAttribute('id') === p.end) x.setAttribute('id', p.end + total);
      if (pa && pa.r2 === p.end) b.setPrintArea(sh, { ...pa, r2: p.end + total });
    }
    const ht = (r, v) => { let row = b.rows(sh).get(r); if (!row) { b.set(sh, r, c1, ''); row = b.rows(sh).get(r); } if (row) { row.setAttribute('ht', v); row.setAttribute('customHeight', '1'); } };
    ht(at, '6'); for (let k = 1; k <= n; k++) ht(at + k, String(RH * 0.75));
    // 横位置
    let left = fig.align === 'center' ? Math.round((totalW - W) / 2) : 0;
    let c = c1; while (c < c2 && left >= px(c)) { left -= px(c); c++; }
    let right = left + W, ce = c; while (ce < c2 + 20 && right > px(ce)) { right -= px(ce); ce++; }
    const top = 3, r1 = at + 1; let bottom = top + H, re = r1; while (bottom > RH) { bottom -= RH; re++; }
    b.addPicture(sh, { c1: c - 1, c1o: left, r1: r1 - 1, r1o: top, c2: ce - 1, c2o: right, r2: re - 1, r2o: bottom }, W, H, fig.bytes, fig.ext, fig.name, fig.descr);
    b.addTableName(sh, { r1: at, c1, r2: at + n, c2 }, '_CS_FIG_');
    this.analyze(); return this._samePage(p);
  }
  deleteFigure(p, name) {
    const b = this.b, sh = p.sheet; const t = b.sheetTables(sh).find(x => x.name === name); if (!t) throw new Error('図が見つかりません');
    for (const pic of b.sheetPictures(sh)) if (pic.from.r + 1 >= t.r1 && pic.from.r + 1 <= t.r2) b.removePicture(sh, pic.name);
    b.removeTableName(sh, name); b.shiftRows(sh, t.r1, -(t.r2 - t.r1 + 1));
    this.analyze(); return this._samePage(p);
  }
  deleteInlineTable(p, name) {
    const b = this.b, sh = p.sheet; const t = b.sheetTables(sh).find(x => x.name === name); if (!t) throw new Error('表が見つかりません');
    b.removeTableName(sh, name); b.shiftRows(sh, t.r1, -(t.r2 - t.r1 + 1));
    this.analyze(); return this._samePage(p);
  }
  createTablePage(tpl, pos, title, headers, nRows) {
    const b = this.b;
    headers = headers.map(h => String(h).trim()).filter(Boolean); nRows = Math.max(1, Math.min(300, nRows | 0));
    const base = tpl.cols && tpl.items.length ? tpl : (this.pages.find(p => p.cols && p.items.length && p.cover === tpl.cover) || this.pages.find(p => p.cols && p.items.length));
    const st = (r, c) => { if (!base) return null; const el = b.cellEl(base.sheet, r, c); return el ? el.getAttribute('s') : null; };
    const sHead = base && st(base.hdr, base.cols.item), sBody = base && st(base.items[0].r1, base.cols.item);
    const lastC = base ? Math.max(...Object.values(base.cols)) : null;
    const sHeadL = base && st(base.hdr, lastC) || sHead, sBodyL = base && st(base.items[0].r1, lastC) || sBody;
    const sHeadNo = base && base.cols.no ? st(base.hdr, base.cols.no) || sHead : sHead, sNo = base && base.cols.no ? st(base.items[0].r1, base.cols.no) || sBody : sBody;
    const np = this.addPage(tpl, title, 'blank', pos); const sh = np.sheet;
    const hb = np.title ? np.title.r : (np.pn ? np.pn.r + 1 : 4);
    const mr = b.maxRow(sh); if (mr > hb) b.shiftRows(sh, hb + 1, -(mr - hb));
    let pa = b.printArea(sh); if (!pa) pa = { r1: 1, c1: 1, r2: hb, c2: Math.max(headers.length, 6) };
    const oc = pa.c2 - pa.c1 + 1, k = headers.length, isNo = h => /^(No\.?|NO\.?|№|番号)$/i.test(h.normalize('NFKC'));
    let c2 = pa.c2;
    if (k > oc) {
      const cb2 = kid(sh.doc.documentElement, 'colBreaks'); if (cb2) cb2.parentNode.removeChild(cb2);
      const cw = b.colWidths(sh); let W = 0; for (let c = pa.c1; c <= pa.c2; c++) W += cw[c] ? cw[c].w : 9;
      const nNo = headers.filter(isNo).length; const noW = Math.min(6, W / k); const other = (W - noW * nNo) / Math.max(1, k - nNo);
      const map = {}; headers.forEach((h, i) => map[pa.c1 + i] = isNo(h) ? noW : other); b.setColWidths(sh, map);
      c2 = pa.c1 + k - 1;
      // ヘッダーの右側（ページ番号・文書番号など）を右端へ寄せ、左側の結合を広げる
      const d = c2 - pa.c2, mid = pa.c1 + Math.floor(oc / 2);
      for (let r = 1; r <= hb; r++) {
        const row = b.rows(sh).get(r); if (!row) continue;
        const cells = kids(row, 'c');
        for (const c of cells) { const rc = pRef(c.getAttribute('r')); if (rc.c > mid) c.setAttribute('r', aRef(r, rc.c + d)); }
        const seen = new Set(); const sorted = kids(row, 'c').sort((x, y) => pRef(x.getAttribute('r')).c - pRef(y.getAttribute('r')).c);
        for (const c of sorted) { const ref = c.getAttribute('r'); if (seen.has(ref)) { row.removeChild(c); continue; } seen.add(ref); row.appendChild(c); }
      }
      for (const m of b.merges(sh)) if (m.g && m.g.r2 <= hb) { if (m.g.c1 > mid) { m.g.c1 += d; m.g.c2 += d; } else if (m.g.c2 > mid) m.g.c2 += d; else m.g.c2 = Math.min(m.g.c2 + d, mid + d); m.el.setAttribute('ref', aRange(m.g)); }
      sh._rows = null;
    }
    else if (k > 1) { // 列幅を見出しの数で割り振る（No は細く）。最後の列は残りの列をまとめて使う
      const cb2 = kid(sh.doc.documentElement, 'colBreaks'); if (cb2) cb2.parentNode.removeChild(cb2);
      const cw = b.colWidths(sh); let W = 0; for (let c = pa.c1; c <= pa.c2; c++) W += cw[c] ? cw[c].w : 9;
      const nNo = headers.filter(isNo).length; const noW = Math.min(6, W / k); const other = (W - noW * nNo) / Math.max(1, k - nNo);
      const map = {}; headers.forEach((h, i) => { const w = isNo(h) ? noW : other; if (i < k - 1) map[pa.c1 + i] = w; else { const n = pa.c2 - (pa.c1 + i) + 1; for (let c = pa.c1 + i; c <= pa.c2; c++) map[c] = w / n; } });
      b.setColWidths(sh, map);
    }
    const span = i => { const s = pa.c1 + i; return k <= oc ? [s, i === k - 1 ? pa.c2 : s] : [s, s]; };
    const ts = hb + 2;
    const put = (r, i, v, s) => { const [a, z] = span(i); b.set(sh, r, a, v, { keepNum: false, ...(s ? { style: s } : {}) }); for (let c = a + 1; c <= z; c++) b.set(sh, r, c, '', s ? { style: s } : {}); if (z > a) this._mergeAdd(sh, { r1: r, c1: a, r2: r, c2: z }); };
    headers.forEach((h, i) => put(ts, i, h, isNo(h) ? sHeadNo : (i === k - 1 ? sHeadL : sHead)));
    for (let j = 1; j <= nRows; j++) headers.forEach((h, i) => isNo(h) ? (() => { const [a, z] = span(i); b.set(sh, ts + j, a, j, sNo ? { style: sNo } : {}); for (let c = a + 1; c <= z; c++) b.set(sh, ts + j, c, '', sNo ? { style: sNo } : {}); if (z > a) this._mergeAdd(sh, { r1: ts + j, c1: a, r2: ts + j, c2: z }); })() : put(ts + j, i, '', i === k - 1 ? sBodyL : sBody));
    for (let r = ts; r <= ts + nRows; r++) { const row = b.rows(sh).get(r); if (row) { row.setAttribute('ht', r === ts ? '24' : '21'); row.setAttribute('customHeight', '1'); } }
    b.setPrintArea(sh, { r1: pa.r1, c1: pa.c1, r2: ts + nRows, c2 });
    this.analyze();
    return sh.pages[0];
  }
  deletePage(p) {
    const b = this.b, sh = p.sheet;
    const no = p.pn ? (+this.pageNo(p) || null) : null;
    const title = this.title(p);
    if (p.toc) { const e = this.tocEntries(p.toc).find(x => x.title === title) || (no ? this.tocEntries(p.toc).find(x => x.no === no) : null); if (e) { b.shiftRows(b.sheet(p.toc), e.r, -1); this._renumberToc(p.toc); } }
    if (sh.pages.length <= 1) b.deleteSheet(sh);
    else {
      const n = p.end - p.start + 1;
      const pa = b.printArea(sh);
      b.shiftRows(sh, p.start, -n);
      const brs = b.rowBreaks(sh); const mr = b.maxRow(sh);
      if (brs.some(x => x >= mr)) { const rb = kid(sh.doc.documentElement, 'rowBreaks'); for (const x of kids(rb, 'brk')) if (+x.getAttribute('id') >= mr) rb.removeChild(x); if (!kids(rb, 'brk').length) rb.parentNode.removeChild(rb); }
    }
    if (p.cover && no) { this.analyze(); this._shiftConstPages(p.cover, no + 1, -1); }
    this.analyze(); this.recountTotals();
  }

  // そのシートのすぐ後ろにある、ページ番号のない別紙（例：パネルSA①②）。並べ替えのとき一緒に動かす
  attachedSheets(sh) {
    const b = this.b; const out = []; const numbered = s => (s.pages || []).some(p => p.pn && this.pageNo(p));
    for (let i = b.sheets.indexOf(sh) + 1; i < b.sheets.length; i++) { const s = b.sheets[i]; if (s.chart || numbered(s) || this.isCover(s) || this.isToc(s) || /改訂履歴|記入例/.test(s.name)) break; out.push(s); }
    return out;
  }
  // ページの順番を入れ替える（同じ表紙のまとまりの中）。units: シートごとのページの配列を、新しい順番で
  // ・シートのタブの順番 ・目次の並び（ページ番号） ・直接書かれたページ番号 をそろえる
  reorderGroup(units) {
    const b = this.b; const pages = units.flat();
    const oldNo = new Map(pages.map(p => [p, +this.pageNo(p)]));
    const nums = pages.map(p => oldNo.get(p)).filter(n => n).sort((x, y) => x - y);
    if (nums.length !== pages.length) throw new Error('ページ番号のないページは並べ替えできません');
    // 目次：元の番号の行に、新しい順番のページの中身（番号の列以外）を入れ直す
    const tocs = [...new Set(pages.map(p => p.toc).filter(Boolean))];
    for (const toc of tocs) {
      const tsh = b.sheet(toc); if (!tsh) continue; const ents = this.tocEntries(toc);
      const tp = pages.filter(p => p.toc === toc); const rows = tp.map(p => ents.find(e => e.no === oldNo.get(p))); if (rows.some(e => !e)) continue;
      let maxC = 2; for (const e of rows) { const row = b.rows(tsh).get(e.r); if (row) for (const c of kids(row, 'c')) maxC = Math.max(maxC, pRef(c.getAttribute('r')).c); }
      const vals = new Map(tp.map((p, i) => { const r = rows[i].r; const o = {}; for (let c = 1; c <= maxC; c++) if (c !== 2) { const inf = b.info(tsh, r, c); if (!inf.f) o[c] = inf.raw; } return [p, o]; }));
      const sortedRows = rows.map(e => e.r).sort((x, y) => x - y);
      const newTp = pages.filter(p => p.toc === toc);
      newTp.forEach((p, i) => { const r = sortedRows[i]; const o = vals.get(p); for (const c in o) { const inf = b.info(tsh, r, +c); if (inf.f) continue; if (String(inf.raw) !== String(o[c])) b.set(tsh, r, +c, o[c] === '' ? '' : (typeof o[c] === 'number' ? o[c] : String(o[c])), { keepNum: true }); } });
    }
    // 直接書かれたページ番号
    pages.forEach((p, i) => { if (p.pn && !p.pnFormula) { const v = b.val(p.sheet, p.pn.r, p.pn.c); if (+v !== nums[i]) b.set(p.sheet, p.pn.r, p.pn.c, nums[i]); } });
    // シートのタブの順番：まとまりのシートが今いる位置に、新しい順番で入れ直す
    const blocks = units.map(u => [u[0].sheet, ...this.attachedSheets(u[0].sheet)]); const shs = blocks.flat();
    const pos = shs.map(s => b.sheets.indexOf(s)).sort((x, y) => x - y);
    const order = b.sheets.slice(); pos.forEach((at, i) => { order[at] = shs[i]; });
    b.reorderSheets(order);
    this.analyze();
  }
  // 総ページ数を数え直して表紙の「/21」を更新（目次があれば目次の件数、なければ表紙＋そのページ数）
  totals() {
    const o = {};
    const keys = [...new Set(this.pages.filter(p => p.cover && !p.example).map(p => p.cover))];
    for (const k of keys) {
      const s = this._src(k); if (!s) continue;
      const toc = this.tocOf[k];
      const n = toc && this.b.sheet(toc) ? this.tocEntries(toc).filter(e => e.no != null).length : this.pages.filter(p => p.cover === k && !p.example && !p.sheet.hidden).length;
      o[k] = { now: (this.b.val(s.sh, s.r, s.c) || '').replace(/^\/\s*/, ''), want: n, src: s };
    }
    return o;
  }
  recountTotals() { for (const t of Object.values(this.totals())) if (String(t.want) !== t.now && /^\/?\s*\d*$/.test(this.b.val(t.src.sh, t.src.r, t.src.c))) this.b.set(t.src.sh, t.src.r, t.src.c, '/' + t.want, { keepNum: false }); }
  // 文書番号（例 L81-Q201-08）: 各ページが参照しているセルを探す
  docCell() {
    const cnt = {};
    for (const p of this.pages) { if (!p.pn) continue; for (let c = 1; c <= p.pn.c + 2; c++) { const f = this.b.info(p.sheet, p.pn.r - 1, c).f; const m = f && /^'?(.+?)'?!\$?([A-Z]{1,3})\$?(\d+)$/.exec(f.trim()); if (m && /改訂履歴/.test(m[1])) { const k = m[1] + '!' + m[2] + m[3]; cnt[k] = (cnt[k] || 0) + 1; } } }
    const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; if (!best) return null;
    const [s, ref] = best[0].split('!'); const sh = this.b.sheet(s.replace(/''/g, "'")); const rc = pRef(ref);
    return sh && rc ? { sheet: sh, r: rc.r, c: rc.c, value: this.b.val(sh, rc.r, rc.c) } : null;
  }
  static nextDocNo(v) { const m = /^(.*?)(\d+)(\D*)$/.exec(v || ''); if (!m) return v; const n = String(+m[2] + 1).padStart(m[2].length, '0'); return m[1] + n + m[3]; }
  setDocNo(v) {
    const d = this.docCell(); if (!d || !v || v === d.value) return;
    const old = d.value; this.b.set(d.sheet, d.r, d.c, v, { keepNum: false });
    const re = new RegExp("^'?" + d.sheet.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'?!\\$?" + colStr(d.c) + '\\$?' + d.r + '$');
    for (const sh of this.sheets) { if (sh.chart) continue; for (const [r, row] of this.b.rows(sh)) for (const c of kids(row, 'c')) { const rc = pRef(c.getAttribute('r')); const inf = this.b.info(sh, rc.r, rc.c); if (inf.f && re.test(inf.f.trim())) this.b.setCached(sh, rc.r, rc.c, v); else if (!inf.f && old && inf.raw === old && !(sh === d.sheet && rc.r === d.r && rc.c === d.c)) this.b.set(sh, rc.r, rc.c, v, { keepNum: false }); } }
  }
  /* ---- 改訂履歴 ---- */
  revisionInfo() {
    const sh = this.sheets.find(s => /改訂履歴/.test(s.name)); if (!sh) return null;
    const b = this.b; let hdr = null, cols = {};
    for (let r = 1; r <= 12 && !hdr; r++) { const cc = {}; for (let c = 1; c <= 15; c++) { const v = norm(b.val(sh, r, c)); if (/ｻﾌﾞ|サブ/.test(v)) cc.sub = c; else if (v === '作成日') cc.date = c; else if (/改訂工程/.test(v)) cc.proc = c; else if (/改訂ページ/.test(v)) cc.page = c; else if (/変更理由/.test(v)) cc.reason = c; else if (/変更内容/.test(v)) cc.content = c; else if (v === '作成') cc.author = c; } if (cc.date && cc.content) { hdr = r; cols = cc; } }
    if (!hdr) return null;
    let last = hdr, lastSub = null, lastSubRow = null;
    for (const r of [...b.rows(sh).keys()].sort((a, c) => a - c)) { if (r <= hdr) continue; if (Object.values(cols).some(c => { const v = b.val(sh, r, c); return v !== '' && v.trim() !== ''; })) last = r; if (cols.sub) { const v = b.val(sh, r, cols.sub); const m = /-?\s*(\d+)/.exec(v); if (m) { lastSub = +m[1]; lastSubRow = r; } } }
    return { sh, hdr, cols, last, nextSub: lastSub != null ? '-' + (lastSub + 1) : '-01', lastSubRow };
  }
  addRevision(entries, author) { // entries: [{proc,page,reason,content}]
    const R = this.revisionInfo(); if (!R || !entries.length) return;
    const b = this.b, sh = R.sh;
    const styleFrom = c => { for (let r = R.last; r > R.hdr; r--) { const e = b.cellEl(sh, r, c); if (e && e.getAttribute('s')) return e.getAttribute('s'); } return null; };
    const dateStyle = (() => { for (let r = R.last; r > R.hdr; r--) { const inf = b.info(sh, r, R.cols.date); if (inf.num && b.dateXf[+(inf.s || 0)]) return inf.s; } return null; })();
    entries.forEach((e, i) => {
      const r = R.last + 1 + i;
      const put = (k, v, opt = {}) => { if (!R.cols[k]) return; const el = b.cellEl(sh, r, R.cols[k]); const st = el && el.getAttribute('s') ? null : styleFrom(R.cols[k]); b.set(sh, r, R.cols[k], v, { keepNum: false, ...(st ? { style: st } : {}), ...opt }); };
      if (i === 0) put('sub', R.nextSub);
      if (dateStyle) put('date', serial(this.today), { style: dateStyle }); else put('date', dotDate(this.today));
      put('proc', e.proc); put('page', e.page); put('reason', e.reason); put('content', e.content); put('author', author || '');
    });
  }
}

G.XLS = { Book, CheckBook, setXml, util: { mapRefs, shiftFormula, offsetRef, colStr, colNum, pRef, aRef, dotDate, serial } };
})(typeof window !== 'undefined' ? window : globalThis);

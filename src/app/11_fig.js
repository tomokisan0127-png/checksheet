/* ---------- 図・表エディタ（絵にしてページに貼る） ---------- */
const FIG_COLORS = [['#e53935', '赤'], ['#1e5fd6', '青'], ['#111111', '黒'], ['#f5b400', '黄'], ['#ffffff', '白']];
const FIG_TOOLS = [['sel', '選ぶ・動かす'], ['arrow', '矢印'], ['line', '線'], ['dim', '寸法'], ['ell', '丸'], ['rect', '四角'], ['tbl', '表'], ['text', '文字'], ['num', '番号'], ['crop', '切り取り']];
const NUMS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const newFigId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function figBlank(kind) {
  return { id: newFigId(), kind: kind || 'draw', title: '', pct: 100, align: 'center',
    draw: { base: null, W: 1200, H: 800, objs: [] },
    table: { colW: [1, 3, 2, 2], rows: [[{ v: 'No' }, { v: '項目' }, { v: '基準' }, { v: '結果' }], [{ v: '1' }, { v: '' }, { v: '' }, { v: '' }], [{ v: '2' }, { v: '' }, { v: '' }, { v: '' }], [{ v: '3' }, { v: '' }, { v: '' }, { v: '' }]], head: true, fs: 'm', rowH: 'm' } };
}
async function openFig(p, block) {
  let src = null;
  if (block) src = await figSourceOf(p, block);
  S.fig = { key: key(p), name: block ? block.name : null, src: src || figBlank(), tool: 'arrow', color: '#e53935', lw: 2, fs: 2, sel: -1, hist: [], tsel: new Set(), crop: null };
  if (S.fig.src.draw.base) await figLoadBase(S.fig.src.draw.base);
  S.view = 'fig'; render(); scrollTo(0, 0);
}
async function figSourceOf(p, block) {
  const pic = S.bk.sheetPictures(p.sheet).find(x => x.from.r + 1 >= block.r1 && x.from.r + 1 <= block.r2);
  if (!pic) return null;
  let meta = {}; try { meta = JSON.parse((pic.descr || '').replace(/^CSFIG:/, '')); } catch (e) { }
  if (meta.id) { try { const s = await DB.get('fig:' + meta.id); if (s) return s; } catch (e) { } }
  const src = figBlank(meta.kind || 'draw'); Object.assign(src, { id: meta.id || newFigId(), title: meta.title || '', pct: meta.pct || 100, align: meta.align || 'center' });
  if (meta.kind === 'table' && meta.table) { src.table = meta.table; return src; }
  // 別の端末で作った図：貼ってある絵を下絵にして、上から書き足す
  const bytes = await S.bk.mediaBytes(pic.media); if (!bytes) return src;
  const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([bytes], { type: /\.png$/i.test(pic.media) ? 'image/png' : 'image/jpeg' })); });
  src.kind = 'draw'; src.draw.base = url; const im = await loadImg(url); src.draw.W = im.naturalWidth; src.draw.H = im.naturalHeight; src.flattened = true;
  return src;
}
const loadImg = url => new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ng(new Error('画像を読めません')); im.src = url; });
async function figLoadBase(url) { S.fig.img = await loadImg(url); }
// 写真は長い辺 1600px までに縮めて JPEG に
async function fileToBase(file) {
  const url = URL.createObjectURL(file); try {
    const im = await loadImg(url); const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    return { url: c.toDataURL('image/jpeg', 0.88), W: c.width, H: c.height };
  } finally { URL.revokeObjectURL(url); }
}
function figPush() { const F = S.fig; F.hist.push(JSON.stringify({ draw: { ...F.src.draw }, table: F.src.table })); if (F.hist.length > 40) F.hist.shift(); }
function figUndo() { const F = S.fig; const h = F.hist.pop(); if (!h) return; const o = JSON.parse(h); F.src.draw = o.draw; F.src.table = o.table; F.sel = -1; if (F.src.draw.base) figLoadBase(F.src.draw.base).then(renderFig); else { F.img = null; renderFig(); } }

/* ---- 描画 ---- */
function figUnit(D) { return Math.max(D.W, D.H) / 600; }
function drawArrowHead(x, x1, y1, x2, y2, s) { const a = Math.atan2(y2 - y1, x2 - x1); x.beginPath(); x.moveTo(x2, y2); x.lineTo(x2 - s * Math.cos(a - 0.45), y2 - s * Math.sin(a - 0.45)); x.lineTo(x2 - s * Math.cos(a + 0.45), y2 - s * Math.sin(a + 0.45)); x.closePath(); x.fill(); }
function drawObj(x, o, u) {
  const lw = u * [0, 1.6, 2.8, 4.4][o.lw || 2]; const fs = u * [0, 11, 16, 24][o.fs || 2];
  x.strokeStyle = o.c; x.fillStyle = o.c; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round';
  const halo = (fn) => { if (o.c === '#ffffff' || o.c === '#f5b400') { x.save(); x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = lw + u * 1.6; fn(); x.restore(); } fn(); };
  if (o.t === 'line' || o.t === 'arrow' || o.t === 'dim') {
    halo(() => { x.beginPath(); x.moveTo(o.x1, o.y1); x.lineTo(o.x2, o.y2); x.stroke(); });
    const hs = lw * 3.2 + u * 4;
    if (o.t === 'arrow') drawArrowHead(x, o.x1, o.y1, o.x2, o.y2, hs);
    if (o.t === 'dim') { drawArrowHead(x, o.x1, o.y1, o.x2, o.y2, hs); drawArrowHead(x, o.x2, o.y2, o.x1, o.y1, hs); if (o.s) { const mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2; labelBox(x, o.s, mx, my, fs, o.c, u, true); } }
  } else if (o.t === 'ell') { halo(() => { x.beginPath(); x.ellipse(o.x + o.w / 2, o.y + o.h / 2, Math.abs(o.w / 2), Math.abs(o.h / 2), 0, 0, Math.PI * 2); x.stroke(); }); }
  else if (o.t === 'rect') { halo(() => { x.strokeRect(o.x, o.y, o.w, o.h); }); }
  else if (o.t === 'tbl') drawTbl(x, o, u, lw, fs * 1.3);
  else if (o.t === 'text') labelBox(x, o.s, o.x, o.y, fs, o.c, u, false);
  else if (o.t === 'num') { const r = fs * 0.85; x.beginPath(); x.arc(o.x, o.y, r, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.lineWidth = Math.max(lw * 0.8, u * 1.4); x.strokeStyle = o.c; x.stroke(); x.fillStyle = o.c; x.font = `700 ${fs * 1.05}px "BIZ UDPゴシック","Hiragino Sans",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(o.n), o.x, o.y + fs * 0.04); }
}
function labelBox(x, s, cx, cy, fs, c, u, center) {
  x.font = `700 ${fs}px "BIZ UDPゴシック","Hiragino Sans",sans-serif`; const lines = String(s).split('\n'); const lh = fs * 1.25;
  const w = Math.max(...lines.map(l => x.measureText(l).width)); const h = lh * lines.length; const pad = fs * 0.3;
  const x0 = center ? cx - w / 2 : cx, y0 = center ? cy - h / 2 : cy;
  x.fillStyle = c === '#ffffff' ? 'rgba(0,0,0,.65)' : 'rgba(255,255,255,.88)'; x.fillRect(x0 - pad, y0 - pad, w + pad * 2, h + pad * 2);
  x.fillStyle = c; x.textAlign = 'left'; x.textBaseline = 'top'; lines.forEach((l, i) => x.fillText(l, x0, y0 + i * lh + fs * 0.08));
}
function objBox(o, x, u) {
  if ('x1' in o) return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) };
  if (o.t === 'text') { const fs = u * [0, 11, 16, 24][o.fs || 2]; x.font = `700 ${fs}px sans-serif`; const ls = String(o.s).split('\n'); return { x: o.x, y: o.y, w: Math.max(...ls.map(l => x.measureText(l).width)), h: fs * 1.25 * ls.length }; }
  if (o.t === 'num') { const r = u * [0, 11, 16, 24][o.fs || 2] * 0.85; return { x: o.x - r, y: o.y - r, w: r * 2, h: r * 2 }; }
  return { x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) };
}
function paintDraw(cv, D, img, opt = {}) {
  cv.width = D.W; cv.height = D.H; const x = cv.getContext('2d'); const u = figUnit(D);
  x.fillStyle = '#fff'; x.fillRect(0, 0, D.W, D.H); if (img) x.drawImage(img, 0, 0, D.W, D.H);
  for (const o of D.objs) drawObj(x, o, u); if (opt.temp) drawObj(x, opt.temp, u);
  if (opt.sel >= 0 && D.objs[opt.sel]) { const o = D.objs[opt.sel]; const b = objBox(o, x, u); x.save(); x.setLineDash([u * 4, u * 3]); x.strokeStyle = '#1a56b5'; x.lineWidth = u * 1.2; x.strokeRect(b.x - u * 5, b.y - u * 5, b.w + u * 10, b.h + u * 10); x.setLineDash([]); if (['tbl', 'rect', 'ell'].includes(o.t)) { const s = u * 9; x.fillStyle = '#1a56b5'; x.fillRect(b.x + b.w - s / 2, b.y + b.h - s / 2, s, s); } x.restore(); }
  if (opt.crop) { const c = opt.crop; x.save(); x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.rect(0, 0, D.W, D.H); x.rect(c.x, c.y, c.w, c.h); x.fill('evenodd'); x.setLineDash([u * 5, u * 3]); x.strokeStyle = '#fff'; x.lineWidth = u * 1.5; x.strokeRect(c.x, c.y, c.w, c.h); x.restore(); }
}
function hitObj(D, px, py) {
  const cv = document.createElement('canvas'); const x = cv.getContext('2d'); const u = figUnit(D); const tol = u * 10;
  for (let i = D.objs.length - 1; i >= 0; i--) {
    const o = D.objs[i];
    if ('x1' in o) { const dx = o.x2 - o.x1, dy = o.y2 - o.y1; const L = dx * dx + dy * dy || 1; let t = ((px - o.x1) * dx + (py - o.y1) * dy) / L; t = Math.max(0, Math.min(1, t)); const qx = o.x1 + t * dx, qy = o.y1 + t * dy; if (Math.hypot(px - qx, py - qy) < tol) return i; continue; }
    const b = objBox(o, x, u); if (px >= b.x - tol && px <= b.x + b.w + tol && py >= b.y - tol && py <= b.y + b.h + tol) return i;
  }
  return -1;
}

/* ---- 図の中の表（行・列を決めて置く。大きさ・列の幅・行の高さはドラッグで変える） ---- */
const TBL_MIN = 12;
function tblEdges(o) { const xs = [o.x], ys = [o.y]; o.cw.forEach((f, i) => xs.push(xs[i] + f * o.w)); o.rh.forEach((f, i) => ys.push(ys[i] + f * o.h)); return { xs, ys }; }
function newTbl(a, b, nr, nc, head, base) {
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
  return { t: 'tbl', x: x0, y: y0, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), cw: Array(nc).fill(1 / nc), rh: Array(nr).fill(1 / nr), cells: Array.from({ length: nr }, () => Array(nc).fill('')), head, ...base };
}
function drawTbl(x, o, u, lw, fs) {
  const { xs, ys } = tblEdges(o); const tc = o.c === '#ffffff' || o.c === '#f5b400' ? '#111111' : o.c;
  x.save(); x.fillStyle = 'rgba(255,255,255,.92)'; x.fillRect(o.x, o.y, o.w, o.h);
  if (o.head) { x.fillStyle = 'rgba(204,242,255,.95)'; x.fillRect(o.x, o.y, o.w, ys[1] - ys[0]); }
  const font = b => `${b ? 700 : 400} ${fs}px "BIZ UDPゴシック","Hiragino Sans",sans-serif`; const pad = fs * 0.25, lh = fs * 1.2;
  o.cells.forEach((row, i) => row.forEach((v, j) => {
    if (!v) return; const X = xs[j], Y = ys[i], W = xs[j + 1] - X, H = ys[i + 1] - Y;
    x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.font = font(o.head && i === 0); x.fillStyle = tc; x.textBaseline = 'top';
    const lines = []; for (const para of String(v).split('\n')) { let line = ''; for (const ch of para) { if (x.measureText(line + ch).width > W - pad * 2 && line) { lines.push(line); line = ch; } else line += ch; } lines.push(line); }
    const th = lines.length * lh; const center = (o.head && i === 0) || lines.length === 1;
    lines.forEach((l, k) => { const tw = x.measureText(l).width; x.fillText(l, center ? X + (W - tw) / 2 : X + pad, Y + Math.max(pad, (H - th) / 2) + k * lh + fs * 0.1); });
    x.restore();
  }));
  x.strokeStyle = o.c === '#ffffff' ? '#111111' : o.c; x.lineWidth = Math.max(lw * 0.7, u * 1.2); x.beginPath();
  for (const X of xs) { x.moveTo(X, o.y); x.lineTo(X, o.y + o.h); } for (const Y of ys) { x.moveTo(o.x, Y); x.lineTo(o.x + o.w, Y); } x.stroke(); x.restore();
}
// 選んでいる図形のどこをつかんだか：右下の角（大きさ）／表の縦線・横線（幅・高さ）
function grabAt(o, p, u) {
  const tol = u * 12; if (!['tbl', 'rect', 'ell'].includes(o.t)) return null;
  const b = { x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) };
  if (Math.abs(p.x - (b.x + b.w)) < tol && Math.abs(p.y - (b.y + b.h)) < tol) return { mode: 'size' };
  if (o.t !== 'tbl') return null; const { xs, ys } = tblEdges(o); const t2 = tol * 0.7;
  if (p.y > o.y && p.y < o.y + o.h) for (let k = 1; k < xs.length - 1; k++) if (Math.abs(p.x - xs[k]) < t2) return { mode: 'col', k };
  if (p.x > o.x && p.x < o.x + o.w) for (let k = 1; k < ys.length - 1; k++) if (Math.abs(p.y - ys[k]) < t2) return { mode: 'row', k };
  return null;
}
function tblCellAt(o, p) { const { xs, ys } = tblEdges(o); let i = -1, j = -1; for (let k = 0; k < ys.length - 1; k++) if (p.y >= ys[k] && p.y <= ys[k + 1]) i = k; for (let k = 0; k < xs.length - 1; k++) if (p.x >= xs[k] && p.x <= xs[k + 1]) j = k; return i >= 0 && j >= 0 ? [i, j] : null; }
function tblResize(o, n, isRow, add) { // 行・列を足す／減らす（大きさはそのまま、等分ではなく今の比率を保つ）
  const arr = isRow ? o.rh : o.cw; if (!add && arr.length <= 1) return;
  if (add) { const f = 1 / (arr.length + 1); for (let i = 0; i < arr.length; i++) arr[i] *= (1 - f); arr.push(f); if (isRow) o.cells.push(Array(o.cw.length).fill('')); else o.cells.forEach(r => r.push('')); }
  else { const f = arr.pop(); for (let i = 0; i < arr.length; i++) arr[i] /= (1 - f); if (isRow) o.cells.pop(); else o.cells.forEach(r => r.pop()); }
}
async function tblTextDlg(o, focus) {
  const nr = o.cells.length, nc = o.cw.length;
  let body = `<p class="meta">マスに文字を入れます（改行もできます）。</p><div class="twrap"><table class="ted"><tbody>`;
  o.cells.forEach((r, i) => { body += '<tr>' + r.map((v, j) => `<td${o.head && i === 0 ? ' class="th"' : ''}><textarea rows="1" name="c${i}_${j}" id="tc${i}_${j}" aria-label="${i + 1}行${j + 1}列">${esc(v)}</textarea></td>`).join('') + '</tr>'; });
  body += `</tbody></table></div><label class="opt" style="margin-top:8px"><input type="checkbox" name="head"${o.head ? ' checked' : ''}> 1行目を見出しにする（太字・水色）</label>`;
  const pr = modal({ title: `表の文字（${nr}行×${nc}列）`, body, buttons: ['|', { label: 'やめる', value: null }, { label: 'OK', value: 'ok', cls: 'pri' }] });
  if (focus) { const t = $(`#tc${focus[0]}_${focus[1]}`); if (t) t.focus(); }
  const r = await pr; if (r.v !== 'ok') return false;
  figPush(); o.cells = o.cells.map((row, i) => row.map((v, j) => r.data[`c${i}_${j}`] ?? v)); o.head = !!r.data.head; return true;
}

/* ---- 表を絵にする ---- */
function tableCanvas(T) {
  const W = 1400, fs = { s: 24, m: 28, l: 34 }[T.fs || 'm'], pad = fs * 0.35, lh = fs * 1.3;
  const minH = { s: 1.6, m: 2.1, l: 2.8 }[T.rowH || 'm'] * fs;
  const cols = T.colW.length; const sum = T.colW.reduce((a, b) => a + b, 0); const cw = T.colW.map(w => W * w / sum); const cx = [0]; cw.forEach((w, i) => cx.push(cx[i] + w));
  const c = document.createElement('canvas'); const x = c.getContext('2d'); x.font = `${fs}px "BIZ UDPゴシック","Hiragino Sans",sans-serif`;
  const wrap = (s, w) => { const out = []; for (const para of String(s || '').split('\n')) { let line = ''; for (const ch of para) { if (x.measureText(line + ch).width > w && line) { out.push(line); line = ch; } else line += ch; } out.push(line); } return out; };
  const rows = T.rows; const rh = rows.map((r, i) => { let h = minH; r.forEach((cell, j) => { if (!cell || cell.hide) return; const cs = cell.cs || 1; const w = cx[Math.min(cols, j + cs)] - cx[j] - pad * 2; x.font = `${cell.b || (T.head && i === 0) ? 700 : 400} ${fs}px sans-serif`; const n = wrap(cell.v, w).length; if ((cell.rs || 1) === 1) h = Math.max(h, n * lh + pad * 2); }); return Math.ceil(h); });
  const ry = [0]; rh.forEach((h, i) => ry.push(ry[i] + h));
  c.width = W + 4; c.height = ry[rows.length] + 4; x.translate(2, 2);
  x.fillStyle = '#fff'; x.fillRect(-2, -2, c.width, c.height);
  rows.forEach((r, i) => r.forEach((cell, j) => {
    if (!cell || cell.hide) return; const cs = cell.cs || 1, rs = cell.rs || 1;
    const X = cx[j], Y = ry[i], Wc = cx[Math.min(cols, j + cs)] - X, Hc = ry[Math.min(rows.length, i + rs)] - Y;
    const fill = cell.f || (T.head && i === 0 ? '#ccf2ff' : null); if (fill) { x.fillStyle = fill; x.fillRect(X, Y, Wc, Hc); }
    x.strokeStyle = '#000'; x.lineWidth = 2; x.strokeRect(X, Y, Wc, Hc);
    const bold = cell.b || (T.head && i === 0); x.font = `${bold ? 700 : 400} ${fs}px "BIZ UDPゴシック","Hiragino Sans",sans-serif`; x.fillStyle = cell.c || '#000'; x.textBaseline = 'top';
    const lines = wrap(cell.v, Wc - pad * 2); const th = lines.length * lh; const al = cell.al || (T.head && i === 0 ? 'center' : (/^\d+$/.test(cell.v || '') ? 'center' : 'left'));
    lines.forEach((l, k) => { const tw = x.measureText(l).width; const tx = al === 'center' ? X + (Wc - tw) / 2 : al === 'right' ? X + Wc - pad - tw : X + pad; x.fillText(l, tx, Y + (Hc - th) / 2 + k * lh + fs * 0.12); });
  }));
  return c;
}

/* ---- 画面 ---- */
function renderFig() {
  setHeader(); $('#ttl').textContent = S.fig.name ? '図・表を直す' : '図・表を作る';
  const F = S.fig, src = F.src, D = src.draw;
  const kt = (v, l) => `<button data-fk="${v}" aria-pressed="${src.kind === v}">${l}</button>`;
  let h = `<div class="tabs">${kt('draw', '図（写真・図面）')}${kt('table', '表')}</div>`;
  if (src.flattened) h += '<p class="meta">別の端末で作った図なので、貼ってある絵を下絵にして書き足す形になります（前の矢印などは動かせません）。</p>';
  if (src.kind === 'draw') {
    if (!D.base && !D.blank) {
      h += `<div class="figstart"><button class="pri" id="fPhoto">📷 写真を撮る・選ぶ</button><button id="fBlank">白紙に描く</button><p class="meta">図面や現物の写真に、矢印・丸・文字・番号・寸法を書き込めます。写真は長い辺1600pxに縮めて入れます。</p></div><input type="file" id="fFile" accept="image/*" hidden>`;
    } else {
      h += `<div class="ftools">${FIG_TOOLS.map(([v, l]) => `<button class="sm" data-ft="${v}" aria-pressed="${F.tool === v}">${l}</button>`).join('')}</div>
      <div class="ftools">${FIG_COLORS.map(([c, l]) => `<button class="sm sw" data-fc="${c}" aria-pressed="${F.color === c}" aria-label="${l}"><span style="background:${c}"></span>${l}</button>`).join('')}<span class="fsep"></span>${['細', '中', '太'].map((l, i) => `<button class="sm" data-fw="${i + 1}" aria-pressed="${F.lw === i + 1}">線${l}</button>`).join('')}${['小', '中', '大'].map((l, i) => `<button class="sm" data-fs="${i + 1}" aria-pressed="${F.fs === i + 1}">字${l}</button>`).join('')}</div>
      <div class="ftools"><button class="sm" id="fUndo"${F.hist.length ? '' : ' disabled'}>↶ 元に戻す</button><button class="sm danger" id="fDel"${F.sel >= 0 ? '' : ' disabled'}>選んだものを消す</button>${F.sel >= 0 && ['text', 'dim'].includes((D.objs[F.sel] || {}).t) ? '<button class="sm" id="fEdT">文字を直す</button>' : ''}${F.sel >= 0 && (D.objs[F.sel] || {}).t === 'tbl' ? '<button class="sm pri" id="tbTx">表の文字を入れる</button><button class="sm" data-tbr="1">＋行</button><button class="sm" data-tbr="0">－行</button><button class="sm" data-tbc="1">＋列</button><button class="sm" data-tbc="0">－列</button>' : ''}${F.crop ? '<button class="sm pri" id="fCropGo">この範囲で切り取る</button>' : ''}<button class="sm" id="fRe">${D.base ? '写真を変える' : '写真を入れる'}</button></div>
      <div class="cvwrap"><canvas id="fCv"></canvas></div><p class="meta">${{ sel: '書いたものをタップで選び、ドラッグで動かします。四角・丸・表は右下の■で大きさを変えます。表は中の線をドラッグで幅・高さ、選んだ表のマスをタップで文字。', arrow: 'ドラッグで矢印を引きます（指を離した所が矢じり）。', line: 'ドラッグで線を引きます。', dim: 'ドラッグで寸法線を引くと、寸法の文字を聞きます。', ell: 'ドラッグで丸を描きます。', rect: 'ドラッグで四角を描きます。', tbl: 'ドラッグで表を置く範囲を囲むと、行と列の数を聞きます。置いた表は「選ぶ・動かす」で、右下の■で大きさ、中の線で列の幅・行の高さを変えられます。もう一度タップしたマスに文字を入れられます。', text: '文字を置きたい所をタップします。', num: 'タップした所に①②③…と順に番号を置きます。', crop: '残したい範囲をドラッグで囲み、「この範囲で切り取る」を押します。' }[F.tool]}</p><input type="file" id="fFile" accept="image/*" hidden>`;
    }
  } else h += figTableEditor();
  h += `<div class="box figout"><label class="f" for="fTitle">名前（ページには出ません。一覧での見分け用）</label><input type="text" id="fTitle" value="${esc(src.title || '')}" placeholder="例：カラーの向き、トルク記録">
  <div class="fopt"><span>幅</span>${[100, 75, 50].map(v => `<label class="wopt"><input type="radio" name="fpct" value="${v}"${src.pct === v ? ' checked' : ''}><span>${v === 100 ? 'ページの幅' : v + '%'}</span></label>`).join('')}</div>
  <div class="fopt"><span>位置</span>${[['center', '中央'], ['left', '左寄せ']].map(([v, l]) => `<label class="wopt"><input type="radio" name="falign" value="${v}"${src.align === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
  <p class="meta">チェック項目のいちばん下（簡易表や図があればその下）に、絵として入ります。ページが長くなったら、プレビューで印刷が2枚にならないか確かめてください。</p>
  <div class="row2"><button class="pri" id="fGo">${F.name ? 'この内容で入れ直す' : 'このページに入れる'}</button></div></div>`;
  $('#main').innerHTML = h;
  bindFig();
}
function bindFig() {
  const F = S.fig, src = F.src, D = src.draw;
  for (const b of document.querySelectorAll('[data-fk]')) b.onclick = () => { src.kind = b.dataset.fk; renderFig(); };
  $('#fTitle').oninput = e => { src.title = e.target.value; };
  for (const r of document.querySelectorAll('[name=fpct]')) r.onchange = () => { src.pct = +r.value; };
  for (const r of document.querySelectorAll('[name=falign]')) r.onchange = () => { src.align = r.value; };
  $('#fGo').onclick = figInsert;
  if ($('#fFile')) $('#fFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; busy(true); try { const b = await fileToBase(f); figPush(); D.base = b.url; D.W = b.W; D.H = b.H; D.blank = false; if (!F.keepObjs) D.objs = []; await figLoadBase(b.url); src.flattened = false; } catch (err) { toast(err.message); } busy(false); renderFig(); };
  if ($('#fPhoto')) $('#fPhoto').onclick = () => $('#fFile').click();
  if ($('#fBlank')) $('#fBlank').onclick = () => { D.blank = true; D.base = null; F.img = null; D.W = 1200; D.H = 800; renderFig(); };
  if ($('#fRe')) $('#fRe').onclick = () => $('#fFile').click();
  if (src.kind === 'table') return bindTableEditor();
  if (!$('#fCv')) return;
  for (const b of document.querySelectorAll('[data-ft]')) b.onclick = () => { F.tool = b.dataset.ft; F.crop = null; if (F.tool !== 'sel') F.sel = -1; renderFig(); };
  for (const b of document.querySelectorAll('[data-fc]')) b.onclick = () => { F.color = b.dataset.fc; if (F.sel >= 0) { figPush(); D.objs[F.sel].c = F.color; } renderFig(); };
  for (const b of document.querySelectorAll('[data-fw]')) b.onclick = () => { F.lw = +b.dataset.fw; if (F.sel >= 0) { figPush(); D.objs[F.sel].lw = F.lw; } renderFig(); };
  for (const b of document.querySelectorAll('[data-fs]')) b.onclick = () => { F.fs = +b.dataset.fs; if (F.sel >= 0) { figPush(); D.objs[F.sel].fs = F.fs; } renderFig(); };
  $('#fUndo').onclick = figUndo;
  $('#fDel').onclick = () => { if (F.sel < 0) return; figPush(); D.objs.splice(F.sel, 1); F.sel = -1; renderFig(); };
  if ($('#fEdT')) $('#fEdT').onclick = async () => { const o = D.objs[F.sel]; const s = await askText(o.t === 'dim' ? '寸法の文字' : '文字', o.s || ''); if (s == null) return; figPush(); o.s = s; renderFig(); };
  if ($('#fCropGo')) $('#fCropGo').onclick = figCrop;
  if ($('#tbTx')) $('#tbTx').onclick = async () => { if (await tblTextDlg(D.objs[F.sel])) renderFig(); };
  for (const b of document.querySelectorAll('[data-tbr]')) b.onclick = () => { figPush(); tblResize(D.objs[F.sel], 0, true, b.dataset.tbr === '1'); renderFig(); };
  for (const b of document.querySelectorAll('[data-tbc]')) b.onclick = () => { figPush(); tblResize(D.objs[F.sel], 0, false, b.dataset.tbc === '1'); renderFig(); };
  const cv = $('#fCv'); const paint = temp => paintDraw(cv, D, F.img, { sel: F.sel, temp, crop: F.crop }); paint();
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * D.W / r.width, y: (e.clientY - r.top) * D.H / r.height }; };
  let st = null;
  cv.onpointerdown = async e => {
    e.preventDefault(); const p = pt(e); const base = { c: F.color, lw: F.lw, fs: F.fs };
    if (F.tool === 'text') { const s = await askText('文字', ''); if (s) { figPush(); D.objs.push({ t: 'text', x: p.x, y: p.y, s, ...base }); F.sel = D.objs.length - 1; } renderFig(); return; }
    if (F.tool === 'num') { figPush(); const n = D.objs.filter(o => o.t === 'num').reduce((m, o) => Math.max(m, o.n), 0) + 1; D.objs.push({ t: 'num', x: p.x, y: p.y, n, ...base }); paint(); renderFig(); return; }
    if (F.tool === 'sel') {
      const was = F.sel; const u = figUnit(D);
      const g = was >= 0 && D.objs[was] ? grabAt(D.objs[was], p, u) : null;
      if (g) { figPush(); st = { mode: g.mode, k: g.k, p, o: JSON.parse(JSON.stringify(D.objs[was])) }; cv.setPointerCapture(e.pointerId); return; }
      const i = hitObj(D, p.x, p.y); F.sel = i; if (i < 0) { renderFig(); return; } figPush(); st = { mode: 'move', p, o: JSON.parse(JSON.stringify(D.objs[i])), again: i === was }; cv.setPointerCapture(e.pointerId); paint(); return;
    }
    st = { mode: 'draw', p }; cv.setPointerCapture(e.pointerId);
  };
  cv.onpointermove = e => {
    if (!st) return; const p = pt(e); const dx = p.x - st.p.x, dy = p.y - st.p.y;
    if (st.mode === 'size') { const o = D.objs[F.sel], s0 = st.o; const m = figUnit(D) * TBL_MIN; const sx = Math.sign(s0.w) || 1, sy = Math.sign(s0.h) || 1; o.w = sx * Math.max(m, Math.abs(s0.w) + sx * dx); o.h = sy * Math.max(m, Math.abs(s0.h) + sy * dy); st.moved = true; paint(); return; }
    if (st.mode === 'col' || st.mode === 'row') {
      const o = D.objs[F.sel], s0 = st.o, k = st.k, isR = st.mode === 'row'; const arr = isR ? 'rh' : 'cw'; const L = isR ? s0.h : s0.w; const d = (isR ? dy : dx) / L; const mn = figUnit(D) * TBL_MIN / L;
      const a = s0[arr][k - 1], b2 = s0[arr][k]; const na = Math.max(mn, Math.min(a + b2 - mn, a + d)); o[arr][k - 1] = na; o[arr][k] = a + b2 - na; st.moved = true; paint(); return;
    }
    if (Math.hypot(dx, dy) > figUnit(D) * 4) st.moved = true;
    if (st.mode === 'move') { const o = D.objs[F.sel], s0 = st.o; if ('x1' in o) { o.x1 = s0.x1 + dx; o.y1 = s0.y1 + dy; o.x2 = s0.x2 + dx; o.y2 = s0.y2 + dy; } else { o.x = s0.x + dx; o.y = s0.y + dy; } paint(); return; }
    st.temp = figShape(F.tool, st.p, p, { c: F.color, lw: F.lw, fs: F.fs });
    if (F.tool === 'crop') { F.crop = { x: Math.min(st.p.x, p.x), y: Math.min(st.p.y, p.y), w: Math.abs(dx), h: Math.abs(dy) }; paint(); } else paint(st.temp);
  };
  cv.onpointerup = cv.onpointercancel = async () => {
    const s0 = st; st = null; if (!s0) return;
    if (s0.mode === 'move' && !s0.moved && s0.again && (D.objs[F.sel] || {}).t === 'tbl') { F.hist.pop(); const o = D.objs[F.sel]; const c = tblCellAt(o, s0.p); if (c) { await tblTextDlg(o, c); } renderFig(); return; }
    if (s0.mode === 'move' && !s0.moved) F.hist.pop();
    if (['move', 'size', 'col', 'row'].includes(s0.mode)) { renderFig(); return; }
    if (F.tool === 'crop') { renderFig(); return; }
    const o = s0.temp; if (!o) return; const b = objBox(o, cv.getContext('2d'), figUnit(D)); if (Math.max(b.w, b.h) < figUnit(D) * 6) { paint(); return; }
    if (o.t === 'dim') { const s = await askText('寸法の文字（例：12.9mm）', ''); o.s = s || ''; }
    if (o.t === 'tbl') {
      const r = await modal({ title: '表を置く', body: `<div class="row2" style="gap:12px"><div style="flex:1"><label class="f" for="f_nr">行の数</label><input type="number" id="f_nr" name="nr" min="1" max="30" value="3" inputmode="numeric"></div><div style="flex:1"><label class="f" for="f_nc">列の数</label><input type="number" id="f_nc" name="nc" min="1" max="12" value="3" inputmode="numeric"></div></div><label class="opt" style="margin-top:8px"><input type="checkbox" name="head" checked> 1行目を見出しにする</label><p class="meta">置いたあとで、大きさ・列の幅・行の高さはドラッグで変えられます。行・列もあとで足せます。</p>`, buttons: ['|', { label: 'やめる', value: null }, { label: '置く', value: 'ok', cls: 'pri' }] });
      if (r.v !== 'ok') { paint(); return; }
      const nr = Math.max(1, Math.min(30, +r.data.nr || 3)), nc = Math.max(1, Math.min(12, +r.data.nc || 3));
      figPush(); D.objs.push(newTbl(s0.p, { x: s0.p.x + o.w, y: s0.p.y + o.h }, nr, nc, !!r.data.head, { c: F.color, lw: F.lw, fs: F.fs })); F.tool = 'sel'; F.sel = D.objs.length - 1; renderFig(); return;
    }
    figPush(); D.objs.push(o); renderFig();
  };
}
function figShape(t, a, b, base) {
  if (['arrow', 'line', 'dim'].includes(t)) return { t, x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...base };
  if (['ell', 'rect'].includes(t)) return { t, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, ...base };
  if (t === 'tbl') return { ...newTbl(a, b, 3, 3, true, base), w: b.x - a.x, h: b.y - a.y, x: a.x, y: a.y, preview: true };
  return null;
}
async function askText(title, v) { const r = await modal({ title, body: fld('文字（改行もできます）', 'tx', v), buttons: ['|', { label: 'やめる', value: null }, { label: 'OK', value: 'ok', cls: 'pri' }] }); return r.v === 'ok' ? r.data.tx : null; }
async function figCrop() {
  const F = S.fig, D = F.src.draw, c = F.crop; if (!c || c.w < 10 || c.h < 10) return;
  const cv = document.createElement('canvas'); cv.width = Math.round(c.w); cv.height = Math.round(c.h); const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); if (F.img) x.drawImage(F.img, -c.x, -c.y, D.W, D.H);
  figPush(); D.base = cv.toDataURL('image/jpeg', 0.9); D.W = cv.width; D.H = cv.height; D.blank = false;
  for (const o of D.objs) { if ('x1' in o) { o.x1 -= c.x; o.x2 -= c.x; o.y1 -= c.y; o.y2 -= c.y; } else { o.x -= c.x; o.y -= c.y; } }
  F.crop = null; F.tool = 'arrow'; await figLoadBase(D.base); renderFig();
}

/* ---- 表エディタ ---- */
function figTableEditor() {
  const F = S.fig, T = F.src.table; const nc = T.colW.length;
  let h = `<div class="ftools"><button class="sm" id="tRowA">＋行</button><button class="sm" id="tRowD">－行</button><button class="sm" id="tColA">＋列</button><button class="sm" id="tColD">－列</button><span class="fsep"></span><button class="sm" id="tSel" aria-pressed="${!!F.tselMode}">${F.tselMode ? '✓ マスを選び中' : 'マスを選ぶ'}</button></div>`;
  if (F.tselMode) h += `<div class="ftools"><button class="sm" id="tMerge"${F.tsel.size > 1 ? '' : ' disabled'}>結合</button><button class="sm" id="tSplit"${F.tsel.size ? '' : ' disabled'}>結合を解く</button>${[['', 'なし'], ['#ccf2ff', '水色'], ['#fff3b0', '黄'], ['#e6e6e6', '灰']].map(([c, l]) => `<button class="sm sw" data-tf="${c}"${F.tsel.size ? '' : ' disabled'}><span style="background:${c || '#fff'}"></span>${l}</button>`).join('')}<button class="sm" data-ta="left"${F.tsel.size ? '' : ' disabled'}>左</button><button class="sm" data-ta="center"${F.tsel.size ? '' : ' disabled'}>中央</button><button class="sm" data-tb="1"${F.tsel.size ? '' : ' disabled'}>太字</button></div>`;
  h += `<div class="ftools"><label class="opt" style="min-height:40px"><input type="checkbox" id="tHead"${T.head ? ' checked' : ''}> 1行目を見出しにする</label><span class="fsep"></span>${[['s', '字小'], ['m', '字中'], ['l', '字大']].map(([v, l]) => `<button class="sm" data-tfs="${v}" aria-pressed="${T.fs === v}">${l}</button>`).join('')}${[['s', '行低'], ['m', '行中'], ['l', '行高']].map(([v, l]) => `<button class="sm" data-trh="${v}" aria-pressed="${T.rowH === v}">${l}</button>`).join('')}</div>`;
  h += `<p class="meta">列の幅：数字が大きいほど広くなります（1〜12）。</p><div class="twrap"><table class="ted"><thead><tr>${T.colW.map((w, j) => `<th><input type="number" min="1" max="12" value="${w}" data-cw="${j}" aria-label="${j + 1}列目の幅"></th>`).join('')}</tr></thead><tbody>`;
  const sum = T.colW.reduce((a, b) => a + b, 0);
  T.rows.forEach((r, i) => { h += '<tr>'; r.forEach((cell, j) => { if (cell.hide) return; const sel = F.tsel.has(i + ':' + j); h += `<td${cell.cs > 1 ? ` colspan="${cell.cs}"` : ''}${cell.rs > 1 ? ` rowspan="${cell.rs}"` : ''} class="${sel ? 'tsel' : ''}${T.head && i === 0 ? ' th' : ''}" style="${cell.f ? `background:${cell.f};` : ''}" data-ij="${i}:${j}">${F.tselMode ? `<div class="tv">${esc(cell.v || '')}</div>` : `<textarea rows="1" data-ij="${i}:${j}">${esc(cell.v || '')}</textarea>`}</td>`; }); h += '</tr>'; });
  h += `</tbody></table></div><p class="meta">表の見本（実際に入る絵）：</p><div class="tprev"><img id="tImg" alt="表の見本"></div>`;
  return h.replace('<table class="ted">', `<table class="ted"><colgroup>${T.colW.map(w => `<col style="width:${(w / sum * 100).toFixed(1)}%">`).join('')}</colgroup>`);
}
function bindTableEditor() {
  const F = S.fig, T = F.src.table; const re = () => renderFig();
  const prev = () => { const c = tableCanvas(T); $('#tImg').src = c.toDataURL('image/png'); }; prev();
  const nc = () => T.colW.length;
  const normalize = () => { for (const r of T.rows) for (const c of r) { c.hide = false; } T.rows.forEach((r, i) => r.forEach((c, j) => { if (c.cs > 1 || c.rs > 1) { c.cs = Math.min(c.cs || 1, nc() - j); c.rs = Math.min(c.rs || 1, T.rows.length - i); for (let a = i; a < i + (c.rs || 1); a++) for (let b = j; b < j + (c.cs || 1); b++) if (a !== i || b !== j) T.rows[a][b].hide = true; } })); };
  $('#tRowA').onclick = () => { figPush(); const last = T.rows[T.rows.length - 1]; T.rows.push(Array.from({ length: nc() }, (_, j) => ({ v: j === 0 && /^\d+$/.test((last[0] || {}).v || '') ? String(+last[0].v + 1) : '' }))); normalize(); re(); };
  $('#tRowD').onclick = () => { if (T.rows.length <= 1) return; figPush(); T.rows.pop(); normalize(); re(); };
  $('#tColA').onclick = () => { if (nc() >= 12) return; figPush(); T.colW.push(2); T.rows.forEach(r => r.push({ v: '' })); normalize(); re(); };
  $('#tColD').onclick = () => { if (nc() <= 1) return; figPush(); T.colW.pop(); T.rows.forEach(r => r.pop()); normalize(); re(); };
  $('#tSel').onclick = () => { F.tselMode = !F.tselMode; F.tsel = new Set(); re(); };
  $('#tHead').onchange = e => { T.head = e.target.checked; re(); };
  for (const b of document.querySelectorAll('[data-tfs]')) b.onclick = () => { T.fs = b.dataset.tfs; re(); };
  for (const b of document.querySelectorAll('[data-trh]')) b.onclick = () => { T.rowH = b.dataset.trh; re(); };
  for (const i of document.querySelectorAll('[data-cw]')) i.onchange = () => { T.colW[+i.dataset.cw] = Math.max(1, Math.min(12, +i.value || 1)); re(); };
  for (const t of document.querySelectorAll('textarea[data-ij]')) { const fit = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }; fit(); t.oninput = () => { const [i, j] = t.dataset.ij.split(':').map(Number); T.rows[i][j].v = t.value; fit(); clearTimeout(t._h); t._h = setTimeout(prev, 300); }; }
  if (F.tselMode) for (const td of document.querySelectorAll('td[data-ij]')) td.onclick = () => { const k = td.dataset.ij; F.tsel.has(k) ? F.tsel.delete(k) : F.tsel.add(k); re(); };
  const selCells = () => [...F.tsel].map(k => k.split(':').map(Number));
  if ($('#tMerge')) $('#tMerge').onclick = () => {
    const s = selCells(); const i1 = Math.min(...s.map(x => x[0])), i2 = Math.max(...s.map(x => x[0] + (T.rows[x[0]][x[1]].rs || 1) - 1)), j1 = Math.min(...s.map(x => x[1])), j2 = Math.max(...s.map(x => x[1] + (T.rows[x[0]][x[1]].cs || 1) - 1));
    figPush(); const txt2 = []; for (let a = i1; a <= i2; a++) for (let b = j1; b <= j2; b++) { const c = T.rows[a][b]; if (c.v && !c.hide) txt2.push(c.v); c.cs = 1; c.rs = 1; if (a !== i1 || b !== j1) c.v = ''; }
    const c0 = T.rows[i1][j1]; c0.v = txt2.join('\n'); c0.cs = j2 - j1 + 1; c0.rs = i2 - i1 + 1; normalize(); F.tsel = new Set(); re();
  };
  if ($('#tSplit')) $('#tSplit').onclick = () => { figPush(); for (const [i, j] of selCells()) { const c = T.rows[i][j]; c.cs = 1; c.rs = 1; } normalize(); F.tsel = new Set(); re(); };
  for (const b of document.querySelectorAll('[data-tf]')) b.onclick = () => { figPush(); for (const [i, j] of selCells()) T.rows[i][j].f = b.dataset.tf || null; re(); };
  for (const b of document.querySelectorAll('[data-ta]')) b.onclick = () => { figPush(); for (const [i, j] of selCells()) T.rows[i][j].al = b.dataset.ta; re(); };
  for (const b of document.querySelectorAll('[data-tb]')) b.onclick = () => { figPush(); const on = !selCells().every(([i, j]) => T.rows[i][j].b); for (const [i, j] of selCells()) T.rows[i][j].b = on; re(); };
}

/* ---- ページに入れる ---- */
async function figInsert() {
  const F = S.fig, src = F.src; const p = pageByKey(F.key); if (!p) { toast('ページが見つかりません'); return; }
  let cv, ext;
  if (src.kind === 'table') { cv = tableCanvas(src.table); ext = 'png'; }
  else { if (!src.draw.base && !src.draw.blank) { toast('写真を選ぶか、白紙を選んでください'); return; } cv = document.createElement('canvas'); paintDraw(cv, src.draw, F.img, {}); ext = src.draw.base ? 'jpeg' : 'png'; }
  const data = ext === 'png' ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.85);
  const meta = { id: src.id, kind: src.kind, title: src.title || '', pct: src.pct, align: src.align }; if (src.kind === 'table') meta.table = src.table;
  const fig = { w: cv.width, h: cv.height, pct: src.pct, align: src.align, ext, data, name: 'CS_FIG_' + src.id, descr: 'CSFIG:' + JSON.stringify(meta) };
  let srcSaved = true; try { await DB.put('fig:' + src.id, JSON.parse(JSON.stringify({ ...src, flattened: false }))); } catch (e) { console.error(e); srcSaved = false; }
  S.view = 'page'; S.mode = 'items';
  if (F.name) await run({ t: 'repFig', key: key(p), name: F.name, fig }, { kind: '図変更' });
  else await run({ t: 'addFig', key: key(p), fig }, { kind: '図追加' });
  S.fig = null; render();
  if (!srcSaved && src.kind !== 'table') await modal({ title: '元データを保存できませんでした', body: '<p>図はページに入りましたが、あとで矢印などを動かして直すための元データを、この端末に保存できませんでした（空き容量が足りない可能性があります）。直すときは、貼った絵の上から書き足す形になります。</p>', buttons: ['|', { label: 'わかった', cls: 'pri' }] });
  else toast(F.name ? '図・表を入れ直しました' : '図・表を入れました');
}
function b64bytes(dataUrl) { const b = atob(dataUrl.split(',')[1]); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function applyFig(op, p) {
  const f = op.fig; const fig = { ...f, bytes: b64bytes(f.data) };
  if (op.t === 'addFig') return S.cb.addFigure(p, fig);
  const t = S.bk.sheetTables(p.sheet).find(x => x.name === op.name); if (!t) throw new Error('図が見つかりません');
  const at = t.r1; const np = S.cb.deleteFigure(p, op.name); return S.cb.addFigure(np, fig, at);
}

/* ---- 画像の表示（ページの一覧・プレビュー） ---- */
const MEDIA_URL = new WeakMap();
async function mediaUrl(B, path) {
  let m = MEDIA_URL.get(B); if (!m) { m = new Map(); MEDIA_URL.set(B, m); }
  if (m.has(path)) return m.get(path);
  const pr = (async () => { if (!/\.(png|jpe?g|gif|bmp)$/i.test(path)) return null; const b = await B.mediaBytes(path); if (!b) return null; return URL.createObjectURL(new Blob([b], { type: /\.png$/i.test(path) ? 'image/png' : /\.gif$/i.test(path) ? 'image/gif' : 'image/jpeg' })); })();
  m.set(path, pr); return pr;
}
function fillMedia(root) {
  for (const im of (root || document).querySelectorAll('img[data-media]')) { if (im.dataset.done) continue; im.dataset.done = 1; const B = im.dataset.bk === 'orig' && S._ob ? S._ob.bk : S.bk; mediaUrl(B, im.dataset.media).then(u => { if (u) im.src = u; else im.remove(); }); }
}
function figThumb(p, t) {
  const pic = S.bk.sheetPictures(p.sheet).find(x => x.from.r + 1 >= t.r1 && x.from.r + 1 <= t.r2);
  let meta = {}; try { meta = JSON.parse(((pic || {}).descr || '').replace(/^CSFIG:/, '')); } catch (e) { }
  return { pic, meta };
}
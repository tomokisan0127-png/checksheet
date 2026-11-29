/* ---------- 印刷イメージのプレビュー ---------- */
const PAL = ['000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','800000','008000','000080','808000','800080','008080','C0C0C0','808080','9999FF','993366','FFFFCC','CCFFFF','660066','FF8080','0066CC','CCCCFF','000080','FF00FF','FFFF00','00FFFF','800080','800000','008080','0000FF','00CCFF','CCFFFF','CCFFCC','FFFF99','99CCFF','FF99CC','CC99FF','FFCC99','3366FF','33CCCC','99CC00','FFCC00','FF9900','FF6600','666699','969696','003366','339966','003300','333300','993300','993366','333399','333333'];
const xch = (el, n) => { const o = []; if (!el) return o; for (let x = el.firstChild; x; x = x.nextSibling) if (x.nodeType === 1 && (x.localName || x.nodeName.replace(/^.*:/, '')) === n) o.push(x); return o; };
const x1 = (el, n) => xch(el, n)[0] || null;
function themeColors(B = S.bk) {
  const def = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
  const d = B.themeDoc; if (!d) return def;
  const cs = d.getElementsByTagNameNS('*', 'clrScheme')[0]; if (!cs) return def;
  const get = n => { const e = cs.getElementsByTagNameNS('*', n)[0]; if (!e) return null; const c = e.firstElementChild || [...e.childNodes].find(x => x.nodeType === 1); if (!c) return null; return c.getAttribute('lastClr') || c.getAttribute('val'); };
  const v = [get('lt1'), get('dk1'), get('lt2'), get('dk2'), get('accent1'), get('accent2'), get('accent3'), get('accent4'), get('accent5'), get('accent6')];
  return v.map((x, i) => x && /^[0-9A-F]{6}$/i.test(x) ? x : def[i]);
}
function tintHex(hex, t) {
  if (!t) return '#' + hex; const n = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  const m = n.map(c => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t));
  return '#' + m.map(c => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('');
}
function colorOf(el, th) {
  if (!el) return null; const rgb = el.getAttribute('rgb'), ix = el.getAttribute('indexed'), t = el.getAttribute('theme'), tn = +(el.getAttribute('tint') || 0);
  if (rgb) return tintHex(rgb.slice(-6), tn);
  if (ix != null) { const i = +ix; if (i === 64) return '#000000'; if (i === 65) return '#FFFFFF'; return PAL[i] ? tintHex(PAL[i], tn) : null; }
  if (t != null) return th[+t] ? tintHex(th[+t], tn) : null;
  return null;
}
function fontCss(f, th) {
  if (!f) return '';
  const sz = x1(f, 'sz'), col = colorOf(x1(f, 'color'), th);
  let c = '';
  if (sz) c += `font-size:${(+sz.getAttribute('val') * 4 / 3).toFixed(1)}px;`;
  if (x1(f, 'b') && x1(f, 'b').getAttribute('val') !== '0') c += 'font-weight:700;';
  if (x1(f, 'i') && x1(f, 'i').getAttribute('val') !== '0') c += 'font-style:italic;';
  if (x1(f, 'u')) c += 'text-decoration:underline;';
  if (x1(f, 'strike')) c += 'text-decoration:line-through;';
  if (col) c += `color:${col};`;
  return c;
}
const ST_CACHE = new WeakMap();
function styleTable(B = S.bk) {
  if (ST_CACHE.has(B)) return ST_CACHE.get(B);
  const d = B.stylesDoc; const th = themeColors(B); const root = d ? d.documentElement : null;
  const fonts = xch(x1(root, 'fonts'), 'font'), fills = xch(x1(root, 'fills'), 'fill'), borders = xch(x1(root, 'borders'), 'border'), xfs = xch(x1(root, 'cellXfs'), 'xf');
  const BW = { thin: '1px solid', hair: '1px dotted', dotted: '1px dotted', dashed: '1px dashed', dashDot: '1px dashed', dashDotDot: '1px dashed', medium: '2px solid', mediumDashed: '2px dashed', mediumDashDot: '2px dashed', mediumDashDotDot: '2px dashed', slantDashDot: '2px dashed', thick: '3px solid', double: '3px double' };
  const fontC = fonts.map(f => fontCss(f, th));
  const fillC = fills.map(f => { const pf = x1(f, 'patternFill'); if (!pf || (pf.getAttribute('patternType') || 'none') === 'none') return ''; const c = colorOf(x1(pf, 'fgColor'), th) || colorOf(x1(pf, 'bgColor'), th); return c ? `background:${c};` : ''; });
  const bordC = borders.map(b => ['left', 'right', 'top', 'bottom'].map(sd => { const e = x1(b, sd); const st = e && e.getAttribute('style'); if (!st || !BW[st]) return ''; const c = colorOf(x1(e, 'color'), th) || '#000'; return `border-${sd}:${BW[st]} ${c};`; }).join(''));
  const xf = xfs.map(x => {
    const al = x1(x, 'alignment'); const h = al && al.getAttribute('horizontal'), v = al && al.getAttribute('vertical');
    return { font: fontC[+(x.getAttribute('fontId') || 0)] || '', fill: fillC[+(x.getAttribute('fillId') || 0)] || '', border: bordC[+(x.getAttribute('borderId') || 0)] || '', h: h || '', v: v || 'bottom', wrap: !!(al && al.getAttribute('wrapText') === '1') || !!(al && al.getAttribute('shrinkToFit') === '1') };
  });
  const out = { xf, base: fontC[0] || '', fonts, th }; ST_CACHE.set(B, out);
  return out;
}
function richHtml(sh, r, c, B = S.bk) {
  const el = B.cellEl(sh, r, c); if (!el || el.getAttribute('t') !== 's') return null;
  const si = B.sstSi[+((x1(el, 'v') || {}).textContent || -1)]; if (!si) return null;
  const runs = xch(si, 'r'); if (!runs.length) return null; const st = styleTable(B);
  return runs.map(ru => { const t = xch(ru, 't').map(x => x.textContent).join(''); const pr = x1(ru, 'rPr'); return pr ? `<span style="${fontCss(pr, st.th)}">${esc(t)}</span>` : esc(t); }).join('');
}
function previewHtml(p, B = S.bk, mark = null) {
  const b = B, sh = p.sheet, st = styleTable(B); const root = sh.doc.documentElement;
  const pa = b.printArea(sh); const fmt = x1(root, 'sheetFormatPr');
  const dW = +(fmt && (fmt.getAttribute('defaultColWidth') || fmt.getAttribute('baseColWidth')) || 8.43), dH = +(fmt && fmt.getAttribute('defaultRowHeight') || 13.5);
  const cw = {}; for (const c of xch(x1(root, 'cols'), 'col')) { const w = c.getAttribute('hidden') === '1' ? 0 : +(c.getAttribute('width') || dW); for (let i = +c.getAttribute('min'); i <= Math.min(+c.getAttribute('max'), 200); i++) cw[i] = w; }
  let c1 = pa ? pa.c1 : 1, c2 = pa ? pa.c2 : 1;
  if (!pa) for (let r = p.start; r <= p.end; r++) { const row = b.rows(sh).get(r); if (!row) continue; for (const ce of xch(row, 'c')) { const rc = XLS.util.pRef(ce.getAttribute('r')); if (b.val(sh, r, rc.c) !== '') c2 = Math.max(c2, rc.c); } }
  const cut = c2 > 60; c2 = Math.min(c2, 60);
  let r1 = Math.max(p.start, pa ? pa.r1 : p.start), r2 = Math.min(p.end, pa ? pa.r2 : p.end);
  const px = w => Math.round(w * 7 + (w > 0 ? 5 : 0));
  const cols = []; for (let c = c1; c <= c2; c++) cols.push({ c, w: px(cw[c] != null ? cw[c] : dW) });
  const cover = new Set(), span = {};
  for (const m of b.merges(sh)) { const g = m.g; if (!g || g.r2 < r1 || g.r1 > r2) continue; span[g.r1 + ':' + g.c1] = g; for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) if (r !== g.r1 || c !== g.c1) cover.add(r + ':' + c); }
  const chgRows = mark || new Set(); if (!mark && sh.memoCol) for (let r = r1; r <= r2; r++) { const v = b.val(sh, r, sh.memoCol); if (v && v.startsWith(today)) chgRows.add(r); }
  const vis = cols.filter(x => x.w > 0); const W = vis.reduce((s, x) => s + x.w, 0);
  let h = `<table class="pv" style="width:${W}px;${st.base}"><colgroup>${vis.map(x => `<col style="width:${x.w}px">`).join('')}</colgroup><tbody>`;
  for (let r = r1; r <= r2; r++) {
    const row = b.rows(sh).get(r); if (row && row.getAttribute('hidden') === '1') continue;
    const ht = Math.round(+(row && row.getAttribute('ht') || dH) * 4 / 3);
    h += `<tr style="height:${ht}px"${chgRows.has(r) ? ' class="chg"' : ''}>`;
    for (const { c, w } of cols) {
      if (!w || cover.has(r + ':' + c)) continue; const g = span[r + ':' + c];
      const inf = b.info(sh, r, c); let sx = st.xf[+(inf.s || (row && row.getAttribute('customFormat') === '1' ? row.getAttribute('s') : '') || (() => { const cc = xch(x1(root, 'cols'), 'col').find(e => +e.getAttribute('min') <= c && +e.getAttribute('max') >= c); return cc ? cc.getAttribute('style') : 0; })() || 0)] || {};
      let bord = sx.border || '';
      if (g) { const ge = b.cellEl(sh, g.r1, g.c2); const gs = st.xf[+(ge && ge.getAttribute('s') || inf.s || 0)] || {}; const rb = /border-right:[^;]+;/.exec(gs.border || ''); if (rb && !/border-right/.test(bord)) bord += rb[0]; const be = b.cellEl(sh, g.r2, g.c1); const bs = st.xf[+(be && be.getAttribute('s') || 0)] || {}; const bb = /border-bottom:[^;]+;/.exec(bs.border || ''); if (bb && !/border-bottom/.test(bord)) bord += bb[0]; }
      const ha = sx.h === 'center' || sx.h === 'centerContinuous' ? 'center' : sx.h === 'right' ? 'right' : sx.h === 'left' ? 'left' : (inf.num ? 'right' : 'left');
      const va = sx.v === 'center' ? 'middle' : sx.v === 'top' ? 'top' : 'bottom';
      const content = richHtml(sh, r, c, B) || esc(inf.v);
      const rs = g ? Math.min(g.r2, r2) - g.r1 + 1 : 1; let cs = 1; if (g) { cs = 0; for (let k = g.c1; k <= Math.min(g.c2, c2); k++) if (cols.find(x => x.c === k && x.w)) cs++; }
      h += `<td${g ? ` rowspan="${rs}" colspan="${cs}"` : ''} style="${sx.fill || ''}${bord}${sx.font || ''}text-align:${ha};vertical-align:${va};white-space:${sx.wrap ? 'pre-wrap' : 'pre'}">${content}</td>`;
    }
    h += '</tr>';
  }
  // 画像（図・写真）を重ねる
  const colX = {}; { let xx = 0; for (const { c, w } of cols) { colX[c] = xx; xx += w; } }
  const rowY = {}; { let yy = 0; for (let r = r1; r <= r2 + 1; r++) { rowY[r] = yy; const row = b.rows(sh).get(r); if (row && row.getAttribute('hidden') === '1') continue; yy += Math.round(+(row && row.getAttribute('ht') || dH) * 4 / 3); } }
  let imgs = ''; const bkTag = B === S.bk ? 'cur' : 'orig';
  for (const pc of b.sheetPictures(sh)) {
    const R = pc.from.r + 1, C = pc.from.c + 1; if (R < r1 || R > r2 || C < c1 || C > c2 || colX[C] == null) continue;
    const x = colX[C] + pc.from.co, y = rowY[R] + pc.from.ro; let w = pc.ext && pc.ext.w, hh = pc.ext && pc.ext.h;
    if ((!w || !hh) && pc.to) { const C2 = pc.to.c + 1, R2 = pc.to.r + 1; w = (colX[C2] != null ? colX[C2] : W) + pc.to.co - x; hh = (rowY[R2] != null ? rowY[R2] : rowY[r2 + 1]) + pc.to.ro - y; }
    if (!(w > 0 && hh > 0)) continue;
    imgs += `<img class="pvimg" alt="" data-media="${esc(pc.media)}" data-bk="${bkTag}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px">`;
  }
  return { html: `<div class="pvbox" style="position:relative;width:${W}px">` + h + '</tbody></table>' + imgs + '</div>' + (cut ? '<p class="meta" style="padding:4px 8px">※列が多いため、60列目までを表示しています。</p>' : ''), W };
}
function renderPreview(p) {
  const fit = S.pvFit !== false, mark = S.pvMark !== false, md = S.pvMode || 'after';
  const O = origReady(); if (!O) { ensureOrig().then(() => { if (S.view === 'page' && S.mode === 'preview') renderPage(); }); }
  const op = O ? origPageOf(p) : undefined;
  let mA = null, mB = null;
  if (O && op !== undefined) { const rows = pageRows(p, op); mA = new Set(); mB = new Set(); for (const x of rows) { if ((x.t === 'chg' || x.t === 'add') && x.br) for (let r = x.br.r1; r <= x.br.r2; r++) mA.add(r); if ((x.t === 'chg' || x.t === 'del') && x.ar) for (let r = x.ar.r1; r <= x.ar.r2; r++) mB.add(r); } }
  const paper = (pg, B, mk, lab, cls) => { let out; try { out = previewHtml(pg, B, mk); } catch (e) { console.error(e); return `<p class="err">プレビューを作れませんでした：${esc(e.message)}</p>`; } return `${lab ? `<div class="pvlab ${cls}">${lab}</div>` : ''}<div class="pvwrap${mark ? ' mk ' + cls : ''}"><div class="pvpaper" data-w="${out.W}">${out.html}</div></div>`; };
  const seg = (v, l) => `<button data-pm="${v}" aria-pressed="${md === v}">${l}</button>`;
  let h = `<div class="tabs pvm">${seg('after', '変更後')}${seg('before', '変更前')}${seg('both', '前後を並べる')}</div>
  <div class="pvbar"><label class="opt"><input type="checkbox" id="pvMark"${mark ? ' checked' : ''}> 変えた行に色を付ける</label><button class="sm" id="pvFit">${fit ? '原寸で見る' : '画面に合わせる'}</button></div>`;
  const before = () => !O ? '<p class="meta">変更前を読み込んでいます…</p>' : op ? paper(op, O.bk, mB, md === 'both' ? '変更前' : '', 'old') : '<p class="meta" style="padding:12px;background:var(--tint);border-radius:10px">このページは今回追加したページなので、変更前はありません。</p>';
  if (md === 'before') h += before();
  else if (md === 'both') h += before() + paper(p, S.bk, mA, '変更後', 'new');
  else h += paper(p, S.bk, mA, '', 'new');
  h += `<p class="meta">保存したときの印刷イメージです（印刷範囲の中だけ）。${mark ? '変更後は<span class="kA">黄色</span>が変えた・足した行、変更前は<span class="kB">赤</span>が変えた・消した行です。' : ''}図・写真や、ページ番号などの自動計算の欄は、保存後のExcelと少し違うことがあります。指2本で拡大できます。</p>`;
  return h;
}
function bindPreview() {
  const fitNow = () => { for (const paper of document.querySelectorAll('.pvpaper')) { const wrap = paper.parentElement; const W = +paper.dataset.w; const t = paper.firstElementChild; const s = S.pvFit !== false ? Math.min(1, (wrap.clientWidth - 16) / W) : 1; t.style.transform = `scale(${s})`; t.style.transformOrigin = '0 0'; paper.style.width = Math.ceil(W * s) + 'px'; paper.style.height = Math.ceil(t.offsetHeight * s) + 'px'; } };
  fillMedia(document.getElementById('main')); fitNow(); window.onresize = () => { if (document.querySelector('.pvpaper')) fitNow(); };
  if ($('#pvFit')) $('#pvFit').onclick = () => { S.pvFit = S.pvFit === false; renderPage(); };
  if ($('#pvMark')) $('#pvMark').onchange = e => { S.pvMark = e.target.checked; renderPage(); };
  for (const b of document.querySelectorAll('[data-pm]')) b.onclick = () => { S.pvMode = b.dataset.pm; renderPage(); };
}
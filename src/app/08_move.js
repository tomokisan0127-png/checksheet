/* ---------- 項目の移動・コピー、ページの並べ替え ---------- */
const isNumbered = p => !p.sheet.hidden && !p.example && p.pn && S.cb.pageNo(p);
function groupUnits(cover) {
  const cb = S.cb;
  const ps = cb.pages.filter(p => p.cover === cover && isNumbered(p) && !cb.isCover(p.sheet)).sort((a, b) => (+cb.pageNo(a)) - (+cb.pageNo(b)));
  const m = new Map(); for (const p of ps) { if (!m.has(p.sheet)) m.set(p.sheet, []); m.get(p.sheet).push(p); }
  return [...m.values()];
}
function applyOrder(op) {
  const U = groupUnits(op.cover); const by = new Map(U.map(u => [u[0].sheet.name, u]));
  const units = op.order.map(n => by.get(n)).filter(Boolean);
  for (const u of U) if (!units.includes(u)) units.push(u);
  S.cb.reorderGroup(units);
}
function applyXfer(op) {
  const cb = S.cb, b = S.bk; const src = pageByKey(op.src), dst = pageByKey(op.dst); if (!src || !dst) throw new Error('ページが見つかりません');
  const sSh = src.sheet, sI = sSh.pages.indexOf(src), dSh = dst.sheet, dI = dSh.pages.indexOf(dst);
  const idx = op.idx.slice().sort((x, y) => x - y);
  const data = idx.map(i => {
    const it = src.items[i]; const o = cb.readItem(src, it); const d = { item: o.item || '', std: o.std || '' };
    if (dst.cols.work && src.cols.work) d.work = o.work;
    if (dst.cols.proc && src.cols.proc && o.procTop && o.proc) d.proc = o.proc;
    const si = c => { const el = c && b.cellEl(sSh, it.r1, c); return el && el.getAttribute('t') === 's' && kid1(el, 'v') ? +kid1(el, 'v').textContent : null; };
    d._si = { item: si(src.cols.item), std: si(src.cols.std) };
    return d;
  });
  let after = op.at;
  data.forEach((d, k) => {
    const p = dSh.pages[dI]; const { _si, ...dd } = d; if (!p.cols.std) delete dd.std;
    const np = cb.addItem(p, after, dd); const it = np.items[after + 1];
    if (it) { if (_si.item != null && np.cols.item) b.set(dSh, it.r1, np.cols.item, dd.item, { keepNum: false, siIdx: _si.item }); if (_si.std != null && np.cols.std && dd.std) b.set(dSh, it.r1, np.cols.std, dd.std, { keepNum: false, siIdx: _si.std }); if (op.mode === 'move' && dSh.memoCol) b.set(dSh, it.r1, dSh.memoCol, today + ' 移動', { keepNum: false }); }
    after++;
  });
  if (op.mode === 'move') {
    const same = sSh === dSh && sI === dI; const n = data.length;
    const del = idx.map(i => same && i > op.at ? i + n : i).sort((x, y) => y - x);
    for (const i of del) { const p = sSh.pages[sI]; cb.deleteItem(p, i); }
  }
  cb.analyze();
  return dSh.pages[dI];
}
function applyDels(op) {
  const p = pageByKey(op.key); const sh = p.sheet, pi = sh.pages.indexOf(p);
  for (const i of op.idx.slice().sort((x, y) => y - x)) S.cb.deleteItem(sh.pages[pi], i);
  return sh.pages[pi];
}
const kid1 = (el, n) => { for (let x = el.firstChild; x; x = x.nextSibling) if (x.nodeType === 1 && (x.localName || x.nodeName) === n) return x; return null; };

/* ---- 項目の選択 ---- */
function selBar(p) {
  const n = S.sel ? S.sel.size : 0;
  return `<div class="selbar" id="selBar"><span class="cnt"><b>${n}</b> 件を選択中</span><button class="sm" id="selAll">${n && n === p.items.filter(x => !x.sec).length ? '全部外す' : '全部選ぶ'}</button><button class="sm" id="selMove"${n ? '' : ' disabled'}>移動</button><button class="sm" id="selCopy"${n ? '' : ' disabled'}>コピー</button><button class="sm danger" id="selDel"${n ? '' : ' disabled'}>削除</button><button class="sm" id="selX">終わる</button></div>`;
}
function bindSel(p) {
  if (!$('#selBar')) return;
  $('#selX').onclick = () => { S.sel = null; renderPage(); };
  $('#selAll').onclick = () => { const all = p.items.map((x, i) => x.sec ? -1 : i).filter(i => i >= 0); S.sel = S.sel.size === all.length ? new Set() : new Set(all); renderPage(); };
  $('#selMove').onclick = () => xferDialog(p, 'move');
  $('#selCopy').onclick = () => xferDialog(p, 'copy');
  $('#selDel').onclick = async () => { const n = S.sel.size; if (!(await ask('まとめて削除', `選んだ ${n} 件の項目を削除します。下の項目が詰まります。`, '削除する', 'danger'))) return; const idx = [...S.sel]; S.sel = null; await run({ t: 'dels', key: key(p), idx }, { kind: '削除' }); toast(n + '件を削除しました'); };
}
function pageOptions(sel) {
  const cb = S.cb; let h = ''; let lastG = null;
  const ps = cb.pages.filter(p => p.cols && !p.sheet.hidden && !p.example).sort((a, b) => ((a.toc || '') > (b.toc || '')) - ((a.toc || '') < (b.toc || '')) || (+cb.pageNo(a) || 999) - (+cb.pageNo(b) || 999));
  for (const p of ps) { const g = p.toc ? p.toc.replace(/目次/, '') : 'その他'; if (g !== lastG) { if (lastG !== null) h += '</optgroup>'; h += `<optgroup label="${esc(g)}">`; lastG = g; } h += `<option value="${esc(key(p))}"${key(p) === sel ? ' selected' : ''}>${esc(cb.pageNo(p) || '–')}　${esc(cb.title(p))}</option>`; }
  return h + (lastG !== null ? '</optgroup>' : '');
}
function posOptions(p) {
  const cb = S.cb; let h = '<option value="-1">いちばん上</option>';
  p.items.forEach((it, i) => { if (it.sec) return; const o = cb.readItem(p, it); h += `<option value="${i}"${i === p.items.length - 1 ? ' selected' : ''}>No.${esc(o.no || '-')}「${esc(short(o.item, 22))}」の下</option>`; });
  return h;
}
async function xferDialog(p, mode) {
  const idx = [...S.sel].sort((a, b) => a - b); const n = idx.length; const ml = mode === 'move' ? '移動' : 'コピー';
  const sel = S.lastDst && pageByKey(S.lastDst) ? S.lastDst : key(p);
  const pr = modal({ title: `${n}件を${ml}`, body: `<label class="f" for="xDst">${ml}先のページ</label><select id="xDst" name="dst" class="xsel">${pageOptions(sel)}</select><label class="f" for="xPos">入れる場所</label><select id="xPos" name="pos" class="xsel">${posOptions(pageByKey(sel))}</select><p class="meta">${mode === 'move' ? '元のページからは消えて、Noは両方のページで振り直します。' : '元のページはそのまま残ります。'}赤字などの文字の書式もそのまま${ml}します。</p>`, buttons: ['|', { label: 'やめる', value: null }, { label: ml + 'する', value: 'ok', cls: 'pri' }] });
  $('#xDst').onchange = e => { $('#xPos').innerHTML = posOptions(pageByKey(e.target.value)); };
  const r = await pr; if (r.v !== 'ok') return;
  const dst = pageByKey(r.data.dst); if (!dst) return; const after = +r.data.pos;
  S.lastDst = key(dst); S.sel = null;
  const op = { t: 'xfer', mode, src: key(p), dst: key(dst), idx, at: after };
  await run(op, { kind: mode === 'move' ? '移動' : '追加', srcTitle: S.cb.title(p), srcLabel: label(p), dstTitle: S.cb.title(dst), dstLabel: label(dst), n });
  toast(`${n}件を「${S.cb.title(dst)}」に${ml}しました`);
}

/* ---- ページの並べ替え ---- */
function openOrder(cover) { S.order = { cover, units: groupUnits(cover).map(u => u[0].sheet.name) }; S.view = 'order'; render(); scrollTo(0, 0); }
function renderOrder() {
  setHeader(); $('#ttl').textContent = 'ページの並べ替え';
  const O = S.order; const cb = S.cb; const U = groupUnits(O.cover); const by = new Map(U.map(u => [u[0].sheet.name, u]));
  const orig = U.map(u => u[0].sheet.name); const changed = O.units.join('\n') !== orig.join('\n');
  const nums = U.flat().map(p => +cb.pageNo(p)).sort((a, b) => a - b); let k = 0;
  const cover = cb.pages.find(p => p.cover === O.cover && cb.isCover(p.sheet));
  let h = `<p class="meta">右の <b>≡</b> を押したまま上下に動かすか、▲▼で順番を変えます。最後に「この順番にする」を押すと、ページ番号・目次・シートの並びがそろいます。</p>`;
  if (cover) h += `<div class="ord fixed"><span class="no">${esc(cb.pageNo(cover) || '')}</span><span class="t">${esc(cb.title(cover))}<small>表紙（動かせません）</small></span></div>`;
  h += '<div id="ordList">';
  O.units.forEach((n, i) => {
    const u = by.get(n); if (!u) return; const att = cb.attachedSheets(u[0].sheet);
    const no = u.map(() => nums[k++]); const was = u.map(p => cb.pageNo(p));
    const moved = no.join() !== was.join();
    h += `<div class="ord${moved ? ' mv' : ''}" data-i="${i}"><span class="no">${no.join('<br>')}${moved ? `<small>元 ${was.join(',')}</small>` : ''}</span><span class="t">${u.map(p => esc(cb.title(p))).join('<br>')}<small>シート「${esc(n.trim())}」${u.length > 1 ? `・${u.length}ページ一緒に動きます` : ''}${att.length ? `・別紙 ${att.map(s => esc(s.name.trim())).join('、')} も一緒` : ''}</small></span><span class="ordb"><button class="ghost ic sm" data-up="${i}" aria-label="上へ"${i ? '' : ' disabled'}>▲</button><button class="ghost ic sm" data-dn="${i}" aria-label="下へ"${i < O.units.length - 1 ? '' : ' disabled'}>▼</button></span><span class="hdl" data-h="${i}" aria-label="ドラッグで移動">≡</span></div>`;
  });
  h += `</div><div class="stick"><div class="row2" style="margin:0"><button class="sm" id="ordReset"${changed ? '' : ' disabled'}>元の順番に戻す</button><button class="pri" id="ordGo"${changed ? '' : ' disabled'} style="flex:1 1 auto">この順番にする</button></div></div>`;
  $('#main').innerHTML = h;
  const mv = (i, j) => { const a = O.units; const [x] = a.splice(i, 1); a.splice(j, 0, x); renderOrder(); };
  for (const b of document.querySelectorAll('[data-up]')) b.onclick = () => mv(+b.dataset.up, +b.dataset.up - 1);
  for (const b of document.querySelectorAll('[data-dn]')) b.onclick = () => mv(+b.dataset.dn, +b.dataset.dn + 1);
  $('#ordReset').onclick = () => { O.units = orig.slice(); renderOrder(); };
  $('#ordGo').onclick = async () => {
    await run({ t: 'order', cover: O.cover, order: O.units.slice() }, { kind: 'ページ順番変更', title: 'ページの順番', label: '' });
    S.view = 'home'; render(); toast('ページの順番を変えました');
  };
  bindDrag();
}
function bindDrag() {
  const list = $('#ordList'); if (!list) return;
  for (const hd of list.querySelectorAll('.hdl')) hd.onpointerdown = e => {
    e.preventDefault(); const el = hd.closest('.ord'); const from = +el.dataset.i; const items = [...list.querySelectorAll('.ord')];
    const r0 = el.getBoundingClientRect(); const ph = document.createElement('div'); ph.className = 'ordph'; ph.style.height = r0.height + 'px';
    el.after(ph); el.classList.add('drag'); el.style.width = r0.width + 'px'; el.style.top = r0.top + 'px'; el.style.left = r0.left + 'px';
    const dy = e.clientY - r0.top; let to = from; hd.setPointerCapture(e.pointerId);
    let raf = null, lastY = e.clientY;
    const scroll = () => { const m = 70; if (lastY < m) scrollBy(0, -12); else if (lastY > innerHeight - m - 80) scrollBy(0, 12); raf = requestAnimationFrame(scroll); }; raf = requestAnimationFrame(scroll);
    hd.onpointermove = ev => {
      lastY = ev.clientY; el.style.top = (ev.clientY - dy) + 'px';
      const others = items.filter(x => x !== el); let idx = others.length;
      for (let k = 0; k < others.length; k++) { const r = others[k].getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { idx = k; break; } }
      to = idx; const ref = others[idx]; if (ref) ref.before(ph); else list.appendChild(ph);
    };
    hd.onpointerup = hd.onpointercancel = () => {
      cancelAnimationFrame(raf); hd.onpointermove = hd.onpointerup = hd.onpointercancel = null;
      const a = S.order.units; const [x] = a.splice(from, 1); a.splice(to, 0, x); renderOrder();
    };
  };
}

/* ---- ページの中に簡易表を入れる ---- */
function inlineTablesHtml(p) {
  if (!p.tables || !p.tables.length) return '';
  const b = S.bk, sh = p.sheet;
  return p.tables.map(t => {
    if (t.kind === 'fig') { const { pic, meta } = figThumb(p, t); return `<div class="tblc figc"><div class="h"><span class="badge lo">${meta.kind === 'table' ? '表（絵）' : '図'}</span><b>${esc(meta.title || '（名前なし）')}</b></div>${pic ? `<img class="fthumb" alt="" data-media="${esc(pic.media)}">` : ''}<div class="acts"><button class="sm" data-fe="${t.r1}">✎ 直す</button><button class="sm danger" data-fd="${esc(t.name)}">消す</button></div></div>`; }
    const title = String(b.val(sh, t.r1 + 1, t.c1) || '').replace(/^■\s*/, '');
    const heads = []; for (let c = t.c1; c <= t.c2; c++) { const v = b.val(sh, t.r1 + 2, c); if (v) heads.push(v); }
    const n = t.r2 - t.r1 - 2;
    return `<div class="tblc"><div class="h"><span class="badge lo">簡易表</span><b>${esc(title || '（名前なし）')}</b><small class="meta">${n}行</small></div><div class="meta">${heads.map(esc).join('｜')}</div><div class="acts"><button class="sm" data-tg="${t.r1}">表で入力・編集</button><button class="sm danger" data-td="${esc(t.name)}">表を消す</button></div></div>`;
  }).join('');
}
function bindInlineTables(p) {
  for (const b of document.querySelectorAll('[data-tg]')) b.onclick = () => { S.mode = 'grid'; S.gridRow = +b.dataset.tg; renderPage(); };
  for (const b of document.querySelectorAll('[data-td]')) b.onclick = async () => { if (!(await ask('簡易表を消す', 'この簡易表を、入っている値ごと消します。', '消す', 'danger'))) return; await run({ t: 'delInline', key: key(p), name: b.dataset.td }, { kind: '簡易表削除' }); toast('簡易表を消しました'); };
  if ($('#addTbl')) $('#addTbl').onclick = () => inlineTableDialog(p);
  if ($('#addFig')) $('#addFig').onclick = () => openFig(p);
  for (const b of document.querySelectorAll('[data-fe]')) b.onclick = () => { const t = p.tables.find(x => x.r1 === +b.dataset.fe); if (t) openFig(p, t); };
  for (const b of document.querySelectorAll('[data-fd]')) b.onclick = async () => { if (!(await ask('図・表を消す', 'この図・表をページから消します。', '消す', 'danger'))) return; await run({ t: 'delFig', key: key(p), name: b.dataset.fd }, { kind: '図削除' }); toast('消しました'); };
  fillMedia(document.getElementById('main'));
}
async function inlineTableDialog(p) {
  const C = p.cols; const cs = Object.values(C).filter(Boolean); const m = Math.max(...cs) - Math.min(...cs) + 1;
  const presets = { 測定記録: 'No\n測定箇所\n基準値\n実測値\n確認', IOチェック: 'No\n名称\n機器番号\n入力\n出力\n確認', 部品・製番記録: 'No\n部品名\n品番\n製番・ロット\n確認', トルク記録: 'No\n締付箇所\n規定トルク\n実測\n確認' };
  const body = `<label class="f">ひな形</label><div class="chips" id="tblPre">${Object.keys(presets).map(k => `<button type="button" class="sm" data-pre="${esc(k)}">${esc(k)}</button>`).join('')}</div>
  ${fld('表の名前（表の上に「■ 名前」と入ります）', 'title', '測定記録', false)}
  ${fld(`列の見出し（1行に1つ。このページは${m}列なので${m}個まで）`, 'heads', presets['測定記録'])}
  <label class="f" for="f_rows">行数</label><input type="text" inputmode="numeric" id="f_rows" name="rows" value="5">
  <p class="meta">チェック項目のいちばん下に入ります。列の幅は変えず、見出しの数に合わせてセルをつなげます。「No」列には1から番号が入ります。表を入れたあとも、チェック項目の追加は表の上に入ります。ページが長くなると、印刷が2枚になることがあります（プレビューで確認できます）。</p>`;
  const pr = modal({ title: 'このページに簡易表を入れる', body, buttons: ['|', { label: 'やめる', value: null }, { label: '入れる', value: 'ok', cls: 'pri' }] });
  for (const b of document.querySelectorAll('[data-pre]')) b.onclick = () => { $('#f_heads').value = presets[b.dataset.pre]; $('#f_title').value = b.dataset.pre; };
  const r = await pr; if (r.v !== 'ok') return;
  const heads = (r.data.heads || '').split(/\r?\n|[,、]/).map(x => x.trim()).filter(Boolean); const rows = parseInt((r.data.rows || '').normalize('NFKC'), 10);
  if (!heads.length) { toast('列の見出しを1つ以上入れてください'); return; }
  if (heads.length > m) { toast(`見出しは${m}個までです`); return; }
  if (!(rows > 0)) { toast('行数を数字で入れてください'); return; }
  await run({ t: 'addInline', key: key(p), title: (r.data.title || '').trim() || '記録', headers: heads, rows: Math.min(rows, 100) }, { kind: '簡易表追加' });
  toast('簡易表を入れました');
}
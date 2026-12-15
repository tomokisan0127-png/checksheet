/* ---------- 画面 ---------- */
function setHeader(p) {
  $('#back').hidden = S.view !== 'page' && S.view !== 'ai' && S.view !== 'order' && S.view !== 'tidy' && S.view !== 'fig' && S.view !== 'export' && S.view !== 'find'; $('#back').textContent = S.view === 'page' && S.backTo === 'ai' ? '‹ チェックへ' : S.view === 'page' && S.backTo === 'tidy' ? '‹ そろえるへ' : '‹ 戻る'; $('#menuBtn').hidden = S.view !== 'page'; $('#swBtn').hidden = S.view !== 'home';
  $('#undo').disabled = !S.ops.length; $('#undo').hidden = S.view === 'start';
  const h = $('#ttl');
  if (S.view === 'page' && p) h.innerHTML = `${esc(S.cb.title(p))}<span class="pg">${esc(label(p))}・シート「${esc(p.sheet.name.trim())}」</span>`;
  else h.textContent = S.view === 'start' ? 'チェックシート編集' : S.view === 'ai' || S.view === 'order' || S.view === 'tidy' || S.view === 'fig' || S.view === 'export' || S.view === 'find' ? h.textContent : ((libCur() || {}).name || S.fileName);
  $('#bar').classList.toggle('hide', S.view === 'start');
  const n = S.ops.length; $('#cnt').innerHTML = n ? `変更 <b>${n}</b> 件 <button class="sm" id="chgBtn">変更点を見る</button>` : '変更はまだありません'; $('#saveBtn').disabled = !n; if ($('#chgBtn')) $('#chgBtn').onclick = showChanges;
}
function render() { if (S.view === 'start') return renderStart(); if (S.view === 'order' && S.order) return renderOrder(); if (S.view === 'tidy' && S.tidy) return renderTidy(); if (S.view === 'fig' && S.fig) return renderFig(); if (S.view === 'export' && S.ex) return renderExport(); if (S.view === 'find' && S.find) return renderFind(); if (S.view === 'ai') return renderAi(); if (S.view === 'page' && pageByKey(S.pageKey)) return renderPage(); S.view = 'home'; renderHome(); }
const changedKeys = () => { const s = new Set(); for (const o of S.ops) { if (o.edits) for (const x of o.edits) s.add(x.key.split('#')[0]); if (o.key) s.add(o.key.split('#')[0]); if (o.sheet) s.add(o.sheet); if (o.after) s.add(o.after.split('#')[0]); if (o.src) s.add(o.src.split('#')[0]); if (o.dst) s.add(o.dst.split('#')[0]); if (o.order) for (const n of o.order) s.add(n); } return s; };

function renderHome() {
  S.pvFit = true; S.sel = null; setHeader(); const cb = S.cb; const ch = changedKeys();
  const groups = {}; const order = [];
  const add = (g, p) => { if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(p); };
  const numbered = cb.pages.filter(p => !p.sheet.hidden && !p.example && p.pn && cb.pageNo(p));
  numbered.sort((a, b) => ((a.toc || '') > (b.toc || '')) - ((a.toc || '') < (b.toc || '')) || (+cb.pageNo(a) || 999) - (+cb.pageNo(b) || 999));
  let cur = null, curToc = undefined;
  for (const p of numbered) {
    if (p.toc !== curToc) { curToc = p.toc; cur = (p.toc ? p.toc.replace(/目次/, '') : '') + ' チェックシート'; }
    if (/表紙/.test(p.sheet.name)) { const m = /【(.+?)】/.exec(p.sheet.name + cb.title(p)); cur = (m ? m[1] : cb.title(p)) + ' チェックシート'; }
    add(cur.trim(), p);
  }
  for (const p of cb.pages) if (!p.sheet.hidden && !numbered.includes(p)) add('その他のシート（別紙・目次など）', p);
  const q = S.q.trim().toLowerCase();
  const dc = cb.docCell();
  let html = `<div class="top"><div><span class="meta">文書番号</span><b>${esc(dc ? dc.value : '—')}</b></div><span class="topb"><button id="aiBtn">文章・内容チェック</button><button id="tidyBtn">そろえる</button><button id="exBtn">AIに渡す</button><button id="findBtn">検索・置換</button><button class="pri" id="addPg">＋ ページを追加</button></span></div><input class="search" id="q" type="search" placeholder="工程名・シート名で探す" value="${esc(S.q)}">`;
  const ni = numberIssues();
  if (ni.length) html += `<div class="box" style="padding:10px 12px;margin:8px 0;border-color:var(--hi,#c62828)"><b style="font-size:15px">ページ番号がずれています</b><p class="meta" style="margin:4px 0 6px">${ni.map(g => esc(g.name) + '：' + esc(g.sum)).join('<br>')}</p><button class="pri sm" id="renumBtn">ページ番号を振り直す</button></div>`;
  for (const g of order) {
    const ps = groups[g].filter(p => !q || (cb.title(p) + ' ' + p.sheet.name).toLowerCase().includes(q)); if (!ps.length) continue;
    const gc = ps.find(p => p.cover && isNumbered(p)); const canOrd = !q && gc && groupUnits(gc.cover).length >= 2;
    html += `<div class="grp"><span>${esc(g)}</span><span>${ps.length}ページ${canOrd ? ` <button class="sm ordbtn" data-cover="${esc(gc.cover)}">⇅ 並べ替え</button>` : ''}</span></div><div class="list">` + ps.map(p => { const no = cb.pageNo(p); return `<button class="row" data-k="${esc(key(p))}"><span class="no">${no ? esc(no) : '–'}${no && cb.totalOf(p) ? `<small>/${esc(cb.totalOf(p))}</small>` : ''}</span><span class="t">${esc(cb.title(p))}<small>${p.cols ? p.items.length + '項目' : '表'}・${esc(p.sheet.name.trim())}${p.example ? '（記入例）' : ''}</small></span>${ch.has(p.sheet.name) ? '<span class="dot" aria-label="変更あり"></span>' : ''}</button>`; }).join('') + `</div>`;
  }
  $('#main').innerHTML = html;
  $('#addPg').onclick = () => addPageDialog();
  if ($('#renumBtn')) $('#renumBtn').onclick = () => renumDlg();
  $('#aiBtn').onclick = () => openAi(null);
  $('#q').oninput = e => { S.q = e.target.value; const pos = e.target.selectionStart; renderHome(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  for (const b of document.querySelectorAll('.ordbtn')) b.onclick = () => openOrder(b.dataset.cover);
  $('#tidyBtn').onclick = () => openTidy(); $('#findBtn').onclick = () => openFind(); rememberPlace(); $('#exBtn').onclick = () => openExport();
  for (const b of document.querySelectorAll('.row')) b.onclick = () => { S.backTo = null; S.flash = null; S.pageKey = b.dataset.k; S.view = 'page'; S.mode = pageByKey(S.pageKey).cols ? 'items' : 'grid'; render(); scrollTo(0, 0); };
}

function renderPage() {
  const p = pageByKey(S.pageKey); const cb = S.cb; setHeader(p); rememberPlace();
  if (!p.cols && S.mode === 'items') S.mode = 'grid';
  const tb = (m, l) => `<button aria-pressed="${S.mode === m}" data-m="${m}">${l}</button>`;
  let html = `<div class="tabs">${p.cols ? tb('items', 'チェック項目') : ''}${tb('grid', '表で編集')}${tb('preview', 'プレビュー')}</div>`;
  html += `<div class="ckrow">`; if (p.cols) html += `<button class="ckbtn" id="ckPage"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>文章・内容チェック</button>`; html += `<button class="ckbtn ex" id="exPage"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>AIに渡す</button></div>`;
  if (!p.cols && S.mode === 'grid') html += `<p class="meta">決まった形のないページなので、表のまま編集します。セルをタップで変更、行番号をタップで行の追加・削除。</p>`;
  if (S.mode === 'items') {
    if (S.sel && S.selKey !== key(p)) S.sel = null;
    html += S.sel ? selBar(p) : `<div class="pvbar"><p class="meta" style="margin:0;flex:1">項目をタップすると編集・並べ替え・削除ができます。Noは自動で振り直します。</p><button class="sm" id="selOn">☑ 選んで移動・コピー</button></div>`;
    html += `<div class="items${S.sel ? ' selmode' : ''}">`;
    p.items.forEach((it, i) => {
      if (it.sec === 'hdr') return; // 表の見出し行（No／チェック項目…）は大項目の帯にまとめて見せる
      const o = cb.readItem(p, it); const isToday = (o.memo || '').startsWith(today);
      if (it.sec === 'title') { html += `<button class="secband${isToday ? ' chg' : ''}${S.sel ? ' dis' : ''}" data-sec="${i}"><span class="lb">大項目</span><span class="t">${esc(o.item)}</span><span class="ed">${S.sel ? '' : '✎'}</span>${o.memo ? `<span class="memo${isToday ? ' today' : ''}">${esc(o.memo)}</span>` : ''}</button>`; return; }
      const sec = o.no === '' && p.cols.no;
      html += `<button class="card${isToday ? ' chg' : ''}${S.sel && S.sel.has(i) ? ' sel' : ''}" data-i="${i}"${S.sel ? ` aria-pressed="${S.sel.has(i)}"` : ''}>${S.sel ? `<span class="ck" aria-hidden="true">${S.sel.has(i) ? '✓' : ''}</span>` : ''}<span class="n${sec ? ' sec' : ''}">${sec ? '見' : esc(o.no)}</span>${o.proc && (o.procTop || i === 0) ? `<span class="proc">${esc(o.proc)}</span>` : ''}<span class="it">${esc(o.item) || '<span style="color:var(--sub)">（空欄）</span>'}</span>${o.std ? `<span class="std">${esc(o.std)}</span>` : ''}${o.memo ? `<span class="memo${isToday ? ' today' : ''}">${esc(o.memo)}</span>` : ''}</button>`;
    });
    if (!p.items.length) html += `<p class="meta" style="text-align:center;padding:24px 0">まだ項目がありません。下のボタンから追加してください。</p>`;
    html += `</div><div class="addrow"><button class="add" id="addEnd">＋ 最後に項目を追加</button><button class="add" id="addSec">＋ 大項目を追加<small>例：操作スタンドSA（No.1から）</small></button></div>` + inlineTablesHtml(p) + `<div class="addrow"><button class="add" id="addFig">＋ 図・表を入れる<small>写真・図面に書き込み／自由な表</small></button><button class="add" id="addTbl">＋ 簡易表（セル）<small>列の幅はページに合わせる</small></button></div>`;
  } else if (S.mode === 'preview') html += renderPreview(p); else html += gridHtml(p);
  $('#main').innerHTML = html;
  if ($('#ckPage')) $('#ckPage').onclick = () => openAi(p); if ($('#exPage')) $('#exPage').onclick = () => openExport(p);
  for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => { S.mode = b.dataset.m; renderPage(); };
  if (S.mode === 'items') {
    for (const c of document.querySelectorAll('.secband')) c.onclick = () => { if (!S.sel) editSection(p, +c.dataset.sec); };
    for (const c of document.querySelectorAll('.card')) c.onclick = () => { const i = +c.dataset.i; if (S.sel) { S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i); const y = scrollY; renderPage(); scrollTo(0, y); return; } editItem(p, i); };
    if ($('#selOn')) $('#selOn').onclick = () => { S.sel = new Set(); S.selKey = key(p); renderPage(); };
    bindSel(p);
    if (S.flash != null) { const c = document.querySelector(`.card[data-i="${S.flash}"]`); S.flash = null; if (c) { c.classList.add('flash'); setTimeout(() => c.scrollIntoView({ block: 'center' }), 0); } }
    $('#addEnd').onclick = () => addItem(p, p.items.length - 1); $('#addSec').onclick = () => addSectionDlg(p); bindInlineTables(p);
  } else if (S.mode === 'preview') bindPreview(); else { bindGrid(p); if (S.gridRow) { const th = document.querySelector(`.g th.rh[data-r="${S.gridRow}"]`); S.gridRow = null; if (th) setTimeout(() => { th.scrollIntoView({ block: 'start' }); th.closest('.gridwrap').scrollTop = Math.max(0, th.offsetTop - 40); }, 0); } }
}

/* ---- 項目編集 ---- */
function itemFields(p, o) {
  let h = '';
  if (p.cols.proc) h += fld('工程' + (o && !o.procTop ? '（上の項目と同じ工程のまとまり）' : ''), 'proc', o ? o.proc : '', false);
  h += fld('チェック項目', 'item', o ? o.item : '');
  if (p.cols.std) h += fld('基準値／測定具', 'std', o ? o.std : '');
  if (p.cols.work) h += fld('作業欄', 'work', o ? o.work : '', false);
  return h;
}
async function editItem(p, i) {
  const o = S.cb.readItem(p, p.items[i]);
  const r = await modal({
    title: o.no ? `No.${o.no} を編集` : '項目を編集', body: itemFields(p, o),
    buttons: [{ label: '↑', value: 'up' }, { label: '↓', value: 'down' }, { label: '削除', value: 'del' }, '|', { label: '＋下に追加', value: 'add' }, { label: '保存', value: 'save', cls: 'pri' }]
  });
  if (!r.v) return;
  const d = r.data; const changed = ['item', 'std', 'work', 'proc'].some(k => d[k] !== undefined && d[k] !== (o[k] || ''));
  if (r.v === 'save') { if (changed) run({ t: 'edit', key: key(p), i, d }, { kind: '変更' }); return; }
  if (changed) await run({ t: 'edit', key: key(p), i, d }, { kind: '変更' });
  const p2 = pageByKey(S.pageKey);
  if (r.v === 'del') { if (await ask('項目を削除', `「${(o.item || '').slice(0, 40)}」を削除します。行ごと消えて、下の項目が詰まります。`, '削除する', 'pri')) run({ t: 'del', key: key(p2), i }, { kind: '削除' }); }
  if (r.v === 'up' || r.v === 'down') { const dd = r.v === 'up' ? -1 : 1; if (!S.cb.canMove(p2, i, dd)) { toast(i + dd < 0 || i + dd >= p2.items.length ? 'これ以上動かせません' : p2.items[i + dd].sec ? '大項目の見出しをまたいでは動かせません（「選んで移動」を使ってください）' : '複数行の項目は「表で編集」で動かしてください'); return; } run({ t: 'move', key: key(p2), i, d: dd }, { kind: '変更' }); }
  if (r.v === 'add') addItem(p2, i);
}
async function addItem(p, after) {
  // 大項目の見出しの下に入れるときは、その下の普通の項目を元にする（作業欄の「初 / 繰」など）
  const srcI = after >= 0 && p.items[after].sec ? p.items.findIndex((x, j) => j > after && !x.sec) : after;
  const base = after >= 0 ? (srcI >= 0 ? { ...S.cb.readItem(p, p.items[srcI]), item: '', std: '', procTop: true } : { proc: '', item: '', std: '', procTop: true, work: '' }) : { proc: '', item: '', std: '', procTop: true, work: p.cols.work && p.blank && p.blank[0] ? S.bk.val(p.sheet, p.blank[0], p.cols.work) : '' };
  const r = await modal({ title: '項目を追加', body: itemFields(p, base), buttons: ['|', { label: 'やめる', value: null }, { label: '追加', value: 'ok', cls: 'pri' }] });
  if (r.v !== 'ok') return;
  const d = r.data; if (after >= 0 && !p.items[after].sec) { const o = S.cb.readItem(p, p.items[after]); if (d.proc === o.proc) delete d.proc; }
  if (d.work === '') delete d.work;
  run({ t: 'add', key: key(p), i: after, d }, { kind: '追加' });
}

/* ---- 大項目（同じページの中の見出し付きのまとまり） ---- */
async function addSectionDlg(p) {
  const its = p.items; let opts = '';
  its.forEach((it, i) => { if (it.sec) return; const o = S.cb.readItem(p, it); opts += `<option value="${i}">No.${esc(o.no || '-')}「${esc(short(o.item, 20))}」の下</option>`; });
  const lastNorm = (() => { for (let i = its.length - 1; i >= 0; i--) if (!its[i].sec) return i; return -1; })();
  const body = fld('大項目の名前', 'title', '', false).replace('<input', '<input placeholder="例：操作スタンドＳＡ"')
    + `<label class="f" for="f_pos">入れる場所</label><select id="f_pos">${opts.replace(` value="${lastNorm}"`, ` value="${lastNorm}" selected`) || '<option value="-1">表の先頭</option>'}</select>`
    + `<p class="meta" style="margin:6px 0 10px">ふつうは最初に選ばれている「最後の項目の下」のままでOKです。途中に入れると、その下の項目は新しい大項目に入り、No.1から振り直します。</p>`
    + fld('最初のチェック項目', 'item', '') + (p.cols.std ? fld('基準値／測定具', 'std', '') : '')
    + `<p class="meta">見出しと「No／チェック項目…」の行は、このページの書式をまねて作ります。項目はあとから「＋下に追加」で増やせます。</p>`;
  const r = await modal({ title: '大項目を追加', body, buttons: ['|', { label: 'やめる', value: null }, { label: '追加', value: 'ok', cls: 'pri', check: () => { if (!$('#f_title').value.trim()) { $('#f_title').focus(); toast('大項目の名前を入れてください'); return false; } return true; } }] });
  if (r.v !== 'ok') return;
  const pos = +$('#f_pos').value; const d = r.data;
  await run({ t: 'addSec', key: key(p), i: pos, title: d.title.trim(), items: [{ item: d.item || '', std: d.std || '' }] }, { kind: '大項目追加' });
}
async function editSection(p, i) {
  const o = S.cb.readItem(p, p.items[i]);
  const r = await modal({ title: '大項目', body: fld('大項目の名前', 'title', o.item, false) + '<p class="meta">「見出しを消す」と、見出しと「No／チェック項目…」の行だけを消します。中の項目は残り、上の項目の続きの番号になります。</p>', buttons: [{ label: '見出しを消す', value: 'del', cls: 'danger' }, '|', { label: '＋最初に項目を追加', value: 'add' }, { label: '保存', value: 'save', cls: 'pri' }] });
  if (!r.v) return;
  const t = (r.data.title || '').trim();
  if (t && t !== o.item) await run({ t: 'edit', key: key(p), i, d: { item: t } }, { kind: '大項目名変更' });
  const p2 = pageByKey(S.pageKey);
  if (r.v === 'del') { if (await ask('見出しを消す', `大項目「${short(o.item, 30)}」の見出しを消します。中の項目は残ります。`, '消す', 'danger')) await run({ t: 'delSec', key: key(p2), i }, { kind: '大項目削除' }); }
  if (r.v === 'add') { const h = p2.items[i + 1] && p2.items[i + 1].sec === 'hdr' ? i + 1 : i; addItem(p2, h); }
}

/* ---- 表編集 ---- */
function gridHtml(p) {
  const b = S.bk, sh = p.sheet; const pa = b.printArea(sh);
  let maxC = pa ? pa.c2 : 1; let lastR = p.start;
  for (let r = p.start; r <= p.end; r++) { const row = b.rows(sh).get(r); if (!row) continue; for (const c of row.childNodes) { if (c.nodeType !== 1) continue; const rc = XLS.util.pRef(c.getAttribute('r')); const v = b.val(sh, r, rc.c); if (v !== '') { lastR = r; if (!pa) maxC = Math.max(maxC, rc.c); } } }
  if (sh.memoCol && sh.memoCol > maxC && sh.memoCol <= maxC + 6) maxC = sh.memoCol;
  maxC = Math.min(maxC, 40); const endR = Math.min(p.end, lastR + 2);
  const cover = new Set(), span = {};
  for (const m of b.merges(sh)) { const g = m.g; if (!g || g.r2 < p.start || g.r1 > endR) continue; span[g.r1 + ':' + g.c1] = g; for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) if (r !== g.r1 || c !== g.c1) cover.add(r + ':' + c); }
  let h = `<div class="gridwrap"><table class="g"><thead><tr><th class="rh"></th>${Array.from({ length: maxC }, (_, i) => `<th>${XLS.util.colStr(i + 1)}</th>`).join('')}</tr></thead><tbody>`;
  for (let r = p.start; r <= endR; r++) {
    h += `<tr><th class="rh" data-r="${r}">${r}</th>`;
    for (let c = 1; c <= maxC; c++) {
      if (cover.has(r + ':' + c)) continue; const g = span[r + ':' + c];
      const inf = b.info(sh, r, c); const isMemo = c === sh.memoCol && (inf.v || '').startsWith(today);
      h += `<td data-r="${r}" data-c="${c}"${g ? ` rowspan="${Math.min(g.r2, endR) - g.r1 + 1}" colspan="${Math.min(g.c2, maxC) - g.c1 + 1}"` : ''} class="${inf.f ? 'f' : ''}${isMemo ? ' chg' : ''}">${esc(inf.v)}</td>`;
    }
    h += '</tr>';
  }
  return h + `</tbody></table></div><p class="meta">灰色のセルは数式（自動で計算される欄）です。</p>`;
}
function bindGrid(p) {
  for (const td of document.querySelectorAll('.g td')) td.onclick = () => editCell(p, +td.dataset.r, +td.dataset.c);
  for (const th of document.querySelectorAll('.g th.rh[data-r]')) th.onclick = () => rowMenu(p, +th.dataset.r);
}
async function editCell(p, r, c) {
  const inf = S.bk.info(p.sheet, r, c); const ref = XLS.util.colStr(c) + r;
  if (inf.f) { await modal({ title: `${ref} は数式です`, body: `<p>自動で計算される欄なので、ここでは変更できません。</p><p class="meta">${esc(inf.f)}</p>`, buttons: ['|', { label: '閉じる', cls: 'pri' }] }); return; }
  const memoAsk = p.sheet.memoCol && c !== p.sheet.memoCol;
  const r2 = await modal({ title: `セル ${ref}`, body: fld('内容', 'v', inf.num && S.bk.dateXf[+(inf.s || 0)] ? inf.raw : inf.v) + (memoAsk ? `<label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" name="memo" checked style="width:22px;height:22px"> 右側に「${esc(today)} 変更」メモを入れる</label>` : ''), buttons: ['|', { label: 'やめる', value: null }, { label: '保存', value: 'ok', cls: 'pri' }] });
  if (r2.v !== 'ok' || r2.data.v === (inf.num && S.bk.dateXf[+(inf.s || 0)] ? inf.raw : inf.v)) return;
  run({ t: 'cell', sheet: p.sheet.name, r, c, v: r2.data.v, memo: !!r2.data.memo, key: key(p) }, { kind: '変更' });
}
// 行メニューはボタン群を直接出す
async function rowMenu(p, r) {
  const res = await modal({ title: `${r} 行目`, body: `<p class="meta">書式は${r}行目と同じ行を作ります。</p>`, buttons: [{ label: '上に行を挿入', value: 'up' }, { label: '下に行を挿入', value: 'down' }, { label: 'この行を削除', value: 'del' }, '|', { label: '閉じる', value: null }] });
  if (!res.v) return;
  if (res.v === 'del') { if (!(await ask('行を削除', `${r} 行目を削除して下を詰めます。`, '削除する'))) return; run({ t: 'row', sheet: p.sheet.name, at: r, n: -1, key: key(p) }, { kind: '削除' }); return; }
  run({ t: 'row', sheet: p.sheet.name, at: res.v === 'up' ? r : r + 1, n: 1, tpl: r, key: key(p) }, { kind: '追加' });
};

/* ---- ページ操作 ---- */
async function pageMenu() {
  const p = pageByKey(S.pageKey); const cb = S.cb;
  const r = await modal({ title: 'ページ操作', body: `<p class="meta">${esc(cb.title(p))}（${esc(label(p))}）</p><p class="meta">追加したページは目次・ページ番号・総ページ数を自動で振り直します。${p.sheet.pages.length > 1 ? '新しいページはこのシートの最後のページの次に入ります。' : ''}</p>`, buttons: [...(p.cols ? [{ label: '文章・内容チェック', value: 'ai' }, { label: '項目の番号を振り直す', value: 'renum' }] : []), { label: '＋ ページ追加', value: 'blank' }, ...(p.title ? [{ label: '名前を変更', value: 'title' }] : []), { label: 'ページ削除', value: 'del' }, '|', { label: '閉じる', value: null }] });
  if (!r.v) return;
  if (r.v === 'ai') return openAi(p);
  if (r.v === 'renum') {
    const ok = await ask('項目の番号を振り直す', 'このページの項目の番号を 1, 2, 3… と続けて振り直します。大項目の下は 1 から始めます。ページの最初の番号（前のページからの続き番号）はそのままです。番号の空いた所も詰めます。', '振り直す'); if (!ok) return;
    await run({ t: 'renumItems', key: key(p) }, { kind: '変更' }); toast('番号を振り直しました'); return;
  }
  if (r.v === 'blank' || r.v === 'copy') { return addPageDialog(p); }
  if (false) {
    const base = cb.title(p).replace(/[(（]\d+[)）]$/, '');
    const n = await modal({ title: r.v === 'blank' ? '空白ページを追加' : 'ページを複製', body: fld('新しいページのタイトル（目次にもこの名前で入ります）', 'v', base + '(' + (p.sheet.pages.length + 1) + ')', false), buttons: ['|', { label: 'やめる', value: null }, { label: '追加', value: 'ok', cls: 'pri' }] });
    if (n.v !== 'ok') return; const t = n.data.v.trim(); if (!t) return;
    if (p.toc && cb.tocEntries(p.toc).some(e => e.title === t)) { toast('同じ名前のページが目次にあります。別の名前にしてください'); return; }
    S.view = 'page'; await run({ t: 'addPage', key: key(p), v: t, mode: r.v }, { kind: 'ページ追加' }); toast('ページを追加しました'); return;
  }
  if (r.v === 'title') {
    const n = await modal({ title: 'ページ名を変更', body: fld('タイトル（目次も同じ名前に直します）', 'v', cb.title(p), false), buttons: ['|', { label: 'やめる', value: null }, { label: '変更', value: 'ok', cls: 'pri' }] });
    if (n.v !== 'ok' || !n.data.v.trim() || n.data.v === cb.title(p)) return; run({ t: 'title', key: key(p), v: n.data.v.trim() }, { kind: 'ページ名変更' }); return;
  }
  if (r.v === 'del') { if (await ask('ページを削除', `「${cb.title(p)}」を削除します。${p.sheet.pages.length > 1 ? 'シート内のこのページ部分の行を削除します。' : 'シートごと削除します。'}目次・ページ番号は自動で詰めます。`, '削除する')) run({ t: 'delPage', key: key(p) }, { kind: 'ページ削除' }); }
};

async function addPageDialog(cur) {
  const cb = S.cb;
  const vis = cb.pages.filter(p => !p.sheet.hidden && !p.example && !p.lead && p.pn && cb.pageNo(p));
  vis.sort((a, b) => ((a.toc || '') > (b.toc || '')) - ((a.toc || '') < (b.toc || '')) || (+cb.pageNo(a) || 999) - (+cb.pageNo(b) || 999));
  const posList = vis.filter(p => p === p.sheet.pages[p.sheet.pages.length - 1]);
  if (!posList.length) { await modal({ title: 'ページ番号の付いたページが見つかりません', body: '<p>このファイルでは、各ページのヘッダーにある「ページ番号」と「総ページ数（/47 など）」の欄を見つけられませんでした。ファイルを送ってもらえれば対応します。</p>', buttons: ['|', { label: '閉じる', cls: 'pri' }] }); return; }
  const grp = p => p.toc ? p.toc.replace(/目次/, '') : '';
  const def = cur && posList.includes(cur.sheet.pages[cur.sheet.pages.length - 1]) ? cur.sheet.pages[cur.sheet.pages.length - 1] : posList[0];
  const opt = (list, sel) => list.map(p => `<option value="${esc(key(p))}"${p === sel ? ' selected' : ''}>${esc(grp(p))}${esc(cb.pageNo(p) || '')}　${esc(cb.title(p))}${cb.title(p).trim() !== p.sheet.name.trim() ? '（' + esc(p.sheet.name.trim()) + '）' : ''}</option>`).join('');
  const body = `<label class="f" for="f_pos">入れる場所（このページの後ろ）</label><select id="f_pos" name="pos">${opt(posList, def)}</select>
  <label class="f" for="f_tpl">ひな形にするページ（書式・見出しをここから引き継ぎ）</label><select id="f_tpl" name="tpl"></select>
  <label class="f">中身</label><label style="display:flex;gap:8px;align-items:center;min-height:40px"><input type="radio" name="mode_b" value="blank" checked style="width:20px;height:20px"> 空白（チェック項目を消す）</label><label style="display:flex;gap:8px;align-items:center;min-height:40px"><input type="radio" name="mode_c" value="copy" style="width:20px;height:20px"> 複製（チェック項目もそのまま）</label><label style="display:flex;gap:8px;align-items:center;min-height:40px"><input type="radio" name="mode_t" value="table" style="width:20px;height:20px"> 簡易表を新しく作る（IOチェック表など）</label>
  <div id="tblOpt" hidden>${fld('列の見出し（1行に1つ。例：No／名称／機器番号／入力／確認）', 'heads', 'No\n名称\n機器番号\n入力\n確認\n担当者')}<label class="f" for="f_rows">行数</label><input type="text" inputmode="numeric" id="f_rows" name="rows" value="20"><p class="meta">見出し・ページ番号・文書番号はひな形ページと同じものが入ります。「No」列には1から番号が入ります。列が多いときは印刷幅に収まるよう列幅を自動で割り振ります。</p></div>
  ${fld('新しいページのタイトル（目次にもこの名前で入ります）', 'v', '', false)}
  <p class="meta">目次・ページ番号・表紙の総ページ数は自動で振り直します。</p>`;
  const pr = modal({ title: 'ページを追加', body, buttons: ['|', { label: 'やめる', value: null }, { label: '追加', value: 'ok', cls: 'pri' }] });
  const posSel = $('#f_pos'), tplSel = $('#f_tpl'), rb = $('#dlgB').querySelectorAll('input[type=radio]');
  rb.forEach(r => r.onchange = () => { rb.forEach(x => x.checked = x === r); $('#tblOpt').hidden = !$('#dlgB').querySelector('input[name=mode_t]').checked; });
  const fill = () => { const pos = pageByKey(posSel.value); const list = vis.filter(p => p.cover === pos.cover); const sel = cur && cur.cover === pos.cover ? cur : pos; tplSel.innerHTML = opt(list, sel); };
  posSel.onchange = fill; fill();
  const r = await pr; if (r.v !== 'ok') return;
  const t = (r.data.v || '').trim(); if (!t) { toast('タイトルを入れてください'); return; }
  const pos = pageByKey(r.data.pos), tpl = pageByKey(r.data.tpl);
  const toc = pos.toc || tpl.toc; if (toc && cb.tocEntries(toc).some(e => e.title === t)) { toast('同じ名前のページが目次にあります。別の名前にしてください'); return; }
  if (r.data.mode_t) {
    const heads = (r.data.heads || '').split(/\r?\n|[,、]/).map(x => x.trim()).filter(Boolean); const rows = parseInt((r.data.rows || '').normalize('NFKC'), 10);
    if (!heads.length) { toast('列の見出しを1つ以上入れてください'); return; } if (!(rows > 0)) { toast('行数を数字で入れてください'); return; }
    S.view = 'page'; S.mode = 'grid'; await run({ t: 'addTable', key: key(tpl), pos: key(pos), v: t, headers: heads, rows: Math.min(rows, 300) }, { kind: 'ページ追加' }); toast('表ページを作りました'); return;
  }
  const mode = r.data.mode_c ? 'copy' : 'blank';
  S.view = 'page'; await run({ t: 'addPage', key: key(tpl), pos: key(pos), v: t, mode }, { kind: 'ページ追加' }); toast('ページを追加しました');
}

function diffHtml(a, b) {
  a = a || ''; b = b || ''; if (a === b) return esc(a);
  if (a.length * b.length > 250000) return `<del>${esc(a)}</del><ins>${esc(b)}</ins>`;
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = '', mode = '', buf = '';
  const push = (md, ch) => { if (md !== mode) { if (buf) out += mode === 'd' ? `<del>${esc(buf)}</del>` : mode === 'i' ? `<ins>${esc(buf)}</ins>` : esc(buf); buf = ''; mode = md; } buf += ch; };
  while (i < n && j < m) { if (a[i] === b[j]) { push('', a[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) { push('d', a[i]); i++; } else { push('i', b[j]); j++; } }
  while (i < n) push('d', a[i++]); while (j < m) push('i', b[j++]); push('x', '');
  return out;
}
// 数字とその単位（本・個・mm など）をまとめて取り出す。漢数字（四本など）も数字にそろえて比べる
const KANJI_N = { '〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const kanNum = k => { let n = 0, cur = 0; for (const ch of k) { if (ch in KANJI_N) cur = KANJI_N[ch]; else { const u = { '十': 10, '百': 100, '千': 1000 }[ch]; n += (cur || 1) * u; cur = 0; } } return String(n + cur); };
const UNIT_EQ = [[/^(ミリ|ﾐﾘ)$/, 'mm'], [/^(センチ)$/, 'cm'], [/^(ヶ所|ケ所|か所|カ所|ヵ所|箇所)$/, '箇所'], [/^度$/, '°'], [/^(キロ)$/, 'kg']];
const toks = s => { const t = String(s || '').normalize('NFKC').replace(/[〇一二三四五六七八九十百千]+(?=\s*(?:本|個|枚|箇所|ヶ所|ケ所|か所|カ所|ヵ所|回|点|周|山|穴|箇|段|列|組|式|対|台|セット))/g, kanNum);
  return (t.match(/[A-Za-z0-9.\-\/φ×°~～]*\d[A-Za-z0-9.\-\/φ×°~～]*(?:\s*(?:本|個|枚|箇所|ヶ所|ケ所|か所|カ所|ヵ所|回|点|周|山|穴|段|列|組|式|対|台|セット|ミリ|センチ|キロ|度|秒|分|時間))?/g) || [])
    .map(x => { const m = /^(.*?\d[A-Za-z0-9.\-\/φ×°~～]*)\s*(\D*)$/.exec(x); if (!m || !m[2]) return x; let u = m[2]; for (const [re, v] of UNIT_EQ) if (re.test(u)) u = v; return m[1] + u; }).sort().join('|'); };
/* ---- ページ番号の振り直し ---- */
const groupName = cover => { const p = S.cb.pages.find(x => x.cover === cover && x.toc); const t = p ? p.toc.replace(/目次/, '').trim() : ''; return (t || cover.split('!')[0].replace(/表紙|【|】/g, '').trim() || 'チェックシート') + ' チェックシート'; };
function numberIssues() {
  const cb = S.cb; const out = [];
  for (const c of cb.numberGroups()) {
    const P = cb.numberPlan(c, new Set(cb.numberPlan(c).orphan.map(e => e.r))); if (!P.changes.length) continue;
    const n = k => P.changes.filter(x => x.kind === k).length; const sum = [];
    const na = P.seq.filter(x => x.p && !/^\d+$/.test(String(cb.pageNo(x.p) || ''))).length;
    if (na) sum.push(`番号が出ないページ ${na}`); if (n('tocDel')) sum.push(`抜けている番号 ${n('tocDel')}`); if (n('no') - na > 0) sum.push(`番号が変わるページ ${n('no') - na}`); if (n('total')) sum.push('総ページ数');
    out.push({ cover: c, name: groupName(c), sum: (sum.length ? sum : ['目次の名前']).join('・'), P });
  }
  return out;
}
async function renumDlg() {
  const cb = S.cb; const gs = numberIssues(); if (!gs.length) { toast('ページ番号はそろっています'); return; }
  let body = '<p class="meta">シートのタブの順番どおりに、1 から番号を振り直します。目次・各ページの番号・総ページ数（「/22」）もそろえます。</p>';
  gs.forEach((g, gi) => {
    const P = g.P; body += `<h4 style="margin:12px 0 4px">${esc(g.name)}（${P.n}ページになります）</h4>`;
    if (P.orphan.length) body += `<p class="meta" style="margin:4px 0">どのページにも無い目次の行です。番号が抜ける原因なので、ふつうは消します（残すと、その番号は空いたままです）。</p>` + P.orphan.map(e => `<label class="opt"><input type="checkbox" name="d${gi}_${e.r}" checked> <span>目次 ${e.no}番「${esc(short(e.title, 30))}」を消す</span></label>`).join('');
    const rows = P.changes.filter(x => x.kind === 'no' || x.kind === 'tocName' || x.kind === 'tocAdd');
    if (rows.length) body += '<div class="box" style="padding:6px 12px">' + rows.map(x => x.kind === 'no' ? `<p style="margin:3px 0">${esc(short(cb.title(x.p), 26))}　<small class="meta">${esc(String(x.from == null ? '–' : x.from))} → </small><b>${x.to}</b></p>` : x.kind === 'tocName' ? `<p style="margin:3px 0"><small class="meta">目次の名前「${esc(short(x.from, 18))}」→「${esc(short(x.to, 18))}」</small></p>` : `<p style="margin:3px 0"><small class="meta">目次に「${esc(short(cb.title(x.p), 24))}」を足す</small></p>`).join('') + '</div>';
  });
  body += '<p class="meta">順番を変えたいときは、先に「⇅ 並べ替え」で並べてから振り直してください。</p>';
  const r = await modal({ title: 'ページ番号を振り直す', body, buttons: ['|', { label: 'やめる', value: null }, { label: '振り直す', value: 'ok', cls: 'pri' }] });
  if (r.v !== 'ok') return;
  busy(true); await tick();
  try {
    gs.forEach((g, gi) => { const drop = g.P.orphan.filter(e => r.data[`d${gi}_${e.r}`]).map(e => e.r); const op = { t: 'renum', cover: g.cover, drop, info: { kind: 'ページ番号修正', title: 'ページ番号', label: '' } }; apply(op, false); S.ops.push(op); });
    toast('ページ番号を振り直しました');
  } catch (e) { console.error(e); toast('うまくできませんでした：' + e.message); try { await rebuild(); } catch (e2) { console.error(e2); } }
  persistOps(); busy(false); render();
}

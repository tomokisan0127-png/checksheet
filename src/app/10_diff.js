/* ---------- 変更前と変更後（ビフォーアフター） ---------- */
async function ensureOrig() {
  if (S._ob && S._ob.orig === S.orig) return S._ob;
  if (S._obP && S._obP.orig === S.orig) return S._obP.p;
  const orig = S.orig;
  const p = (async () => { const bk = await XLS.Book.open(orig.slice(0), JSZip); const cb = new XLS.CheckBook(bk); S._ob = { orig, bk, cb }; return S._ob; })();
  S._obP = { orig, p }; return p;
}
const origReady = () => S._ob && S._ob.orig === S.orig ? S._ob : null;
// 今のページに当たる、変更前のページ（なければ null＝今回追加したページ）
function origPageOf(p) {
  const O = origReady(); if (!O) return undefined;
  const t = S.cb.title(p).trim(); const ok = x => x && !x.example;
  const sh = O.bk.sheets.find(s => s.name === p.sheet.name);
  if (sh && sh.pages) { const i = p.sheet.pages.indexOf(p); const x = sh.pages[i]; if (ok(x) && O.cb.title(x).trim() === t) return x; const y = sh.pages.find(z => ok(z) && O.cb.title(z).trim() === t); if (y) return y; if (ok(x) && sh.pages.length === p.sheet.pages.length) return x; }
  // 同じ名前のページが複数あるときは、何番目かで合わせる（違うページの差分を出さないように）
  const cands = O.cb.pages.filter(x => ok(x) && !x.sheet.hidden && O.cb.title(x).trim() === t); if (cands.length <= 1) return cands[0] || null;
  const mine = S.cb.pages.filter(x => ok(x) && !x.sheet.hidden && S.cb.title(x).trim() === t); const k = mine.indexOf(p);
  return k >= 0 && k < cands.length && mine.length === cands.length ? cands[k] : null;
}
function itemsOf(cb, p) {
  if (!p || !p.cols) return [];
  return p.items.filter(it => it.sec !== 'hdr').map(it => { const o = cb.readItem(p, it); return { no: o.no, item: o.item || '', std: o.std || '', proc: o.procTop ? (o.proc || '') : '', work: o.work || '', rr: { r1: it.r1, r2: it.r2 } }; }).filter(o => (o.item + o.std).trim());
}
// 項目の並びを比べて、同じ／変更／追加／削除 に分ける
function diffItems(A, B) {
  const a = A.map(x => key2(x.item)), b = B.map(x => key2(x.item)); const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const seq = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { seq.push({ t: 'same', a: A[i++], b: B[j++] }); } else if (L[i + 1][j] >= L[i][j + 1]) seq.push({ t: 'del', a: A[i++] }); else seq.push({ t: 'add', b: B[j++] }); }
  while (i < n) seq.push({ t: 'del', a: A[i++] }); while (j < m) seq.push({ t: 'add', b: B[j++] });
  // 続けて消えた／増えた項目のうち、似ているものは「変更」にまとめる
  const out = []; let k = 0;
  while (k < seq.length) {
    if (seq[k].t === 'same') { const x = seq[k++]; const chg = x.a.std !== x.b.std || x.a.item !== x.b.item || x.a.proc !== x.b.proc || x.a.work !== x.b.work; out.push({ ...x, t: chg ? 'chg' : 'same' }); continue; }
    const dels = [], adds = []; while (k < seq.length && seq[k].t !== 'same') (seq[k].t === 'del' ? dels : adds).push(seq[k++]);
    const used = new Set();
    for (const d of dels) { let bi = -1, bs = 0; adds.forEach((x, q) => { if (used.has(q)) return; const s = dice(key2(d.a.item), key2(x.b.item)); if (s > bs) { bs = s; bi = q; } }); if (bs >= 0.5) { used.add(bi); d.pair = adds[bi]; } }
    for (const d of dels) out.push(d.pair ? { t: 'chg', a: d.a, b: d.pair.b } : d);
    adds.forEach((x, q) => { if (!used.has(q)) out.push(x); });
  }
  return out.map(x => ({ ...x, ar: x.a ? x.a.rr : null, br: x.b ? x.b.rr : null }));
}
function pageRows(p, op) { const O = origReady(); return diffItems(op && O ? itemsOf(O.cb, op) : [], itemsOf(S.cb, p)); }
function rowsHtml(rows, opt = {}) {
  const ch = rows.filter(x => x.t !== 'same'); if (!ch.length) return '<p class="meta">チェック項目の文言・基準値の違いはありません（ページ番号・書式・簡易表などの変更のみ）。</p>';
  const lim = opt.limit || 999; let h = '';
  ch.slice(0, lim).forEach(x => {
    if (x.t === 'add') h += `<div class="bf add"><span class="badge ed">追加</span> No.${esc(x.b.no || '-')}<div class="df2"><ins>${esc(x.b.item)}</ins>${x.b.std ? `<br><small>基準：<ins>${esc(x.b.std)}</ins></small>` : ''}</div></div>`;
    else if (x.t === 'del') h += `<div class="bf del"><span class="badge hi">削除</span> 元のNo.${esc(x.a.no || '-')}<div class="df2"><del>${esc(x.a.item)}</del>${x.a.std ? `<br><small>基準：<del>${esc(x.a.std)}</del></small>` : ''}</div></div>`;
    else {
      const parts = [];
      if (x.a.item !== x.b.item) parts.push(`<div class="lbl">チェック項目</div><div class="df2">${diffHtml(x.a.item, x.b.item)}</div>`);
      if (x.a.std !== x.b.std) parts.push(`<div class="lbl">基準値／測定具</div><div class="df2">${diffHtml(x.a.std, x.b.std)}</div>`);
      if (x.a.proc !== x.b.proc) parts.push(`<div class="lbl">工程</div><div class="df2">${diffHtml(x.a.proc, x.b.proc)}</div>`);
      if (x.a.work !== x.b.work) parts.push(`<div class="lbl">作業欄</div><div class="df2">${diffHtml(x.a.work, x.b.work)}</div>`);
      h += `<div class="bf chg"><span class="badge md">変更</span> No.${esc(x.a.no || '-')}${x.a.no !== x.b.no ? ` → No.${esc(x.b.no || '-')}` : ''}${parts.join('') || `<div class="meta">${esc(short(x.b.item, 40))}（並び・番号のみ）</div>`}</div>`;
    }
  });
  if (ch.length > lim) h += `<p class="meta">ほか ${ch.length - lim} 件</p>`;
  return h;
}
// 改訂履歴の「変更内容」に入れる短いまとめ
function rowsSummary(rows) {
  const ch = rows.filter(x => x.t !== 'same'); const s = [];
  for (const x of ch) {
    if (x.t === 'add') s.push(`No.${x.b.no || '-'}追加「${short(x.b.item, 18)}」`);
    else if (x.t === 'del') s.push(`No.${x.a.no || '-'}削除「${short(x.a.item, 18)}」`);
    else { const w = []; if (x.a.item !== x.b.item) w.push('文言'); if (x.a.std !== x.b.std) w.push(`基準値「${short(x.a.std, 10) || '空欄'}」→「${short(x.b.std, 14) || '空欄'}」`); if (x.a.proc !== x.b.proc) w.push('工程名'); s.push(`No.${x.b.no || '-'}${w.length ? w.join('・') : '番号'}変更`); }
  }
  const t = s.join('、'); return t.length > 160 ? s.slice(0, 4).join('、') + ` ほか${s.length - 4}件` : t;
}
// 変更のあったページの一覧（今のページ＋消したページ）
function changedPages() {
  const O = origReady(); if (!O) return [];
  const sheets = changedKeys(); const out = []; const seen = new Set();
  for (const p of S.cb.pages) {
    if (p.example || p.sheet.hidden || !sheets.has(p.sheet.name)) continue;
    const op = origPageOf(p); if (op) seen.add(op);
    const rows = p.cols ? pageRows(p, op) : []; const n = rows.filter(x => x.t !== 'same').length;
    const no0 = op ? O.cb.pageNo(op) : null, no1 = S.cb.pageNo(p);
    out.push({ p, op, rows, n, added: !op, renum: op && no0 && no1 && String(no0) !== String(no1) ? `${no0}→${no1}` : '' });
  }
  for (const x of O.cb.pages) if (!x.example && !x.sheet.hidden && x.pn && O.cb.pageNo(x) && sheets.has(x.sheet.name) && !seen.has(x) && !S.cb.pages.some(p => !p.example && S.cb.title(p).trim() === O.cb.title(x).trim())) out.push({ p: null, op: x, rows: [], n: 0, deleted: true });
  const rt = new Set(revEntries().map(e => e.proc)); return out.filter(x => x.n || x.added || x.deleted || x.renum || (x.p && rt.has(S.cb.title(x.p))));
}
function pageChangeHtml(c, opt = {}) {
  const O = origReady();
  if (c.deleted) return `<p class="meta">このページ（元の${esc(O.cb.pageNo(c.op) || '')}ページ）を削除しました。</p>`;
  if (c.added) return `<p class="meta">今回追加したページです${c.rows.length ? `（項目 ${c.rows.length}件）` : ''}。</p>`;
  return (c.renum ? `<p class="meta">ページ番号：${esc(c.renum)}</p>` : '') + (c.p.cols ? rowsHtml(c.rows, opt) : '<p class="meta">表のページです（セルの変更はプレビューの「前後を並べる」で確認できます）。</p>');
}
async function showChanges() {
  busy(true); await tick(); await ensureOrig(); busy(false);
  const list = changedPages();
  let body = list.length ? '' : '<p class="meta">変更はありません。</p>';
  for (const c of list) {
    const t = c.p ? S.cb.title(c.p) : O_title(c.op); const lb = c.p ? label(c.p) : '';
    const badge = c.deleted ? '<span class="badge hi">ページ削除</span>' : c.added ? '<span class="badge ed">ページ追加</span>' : c.n ? `<span class="badge md">${c.n}件</span>` : '';
    body += `<details class="bfp"${list.length <= 3 ? ' open' : ''}><summary><b>${esc(t)}</b> <small class="meta">${esc(lb)}</small> ${badge}</summary>${pageChangeHtml(c)}${c.p ? `<div class="acts"><button class="sm" data-pv="${esc(key(c.p))}">前後をプレビューで見る</button></div>` : ''}</details>`;
  }
  let pick = null;
  const pr = modal({ title: '変更点（変更前 → 変更後）', body: `<p class="meta">最後にExcelへ保存してからの変更です。赤の取り消し線が変更前、緑が変更後です。</p>` + body, buttons: ['|', { label: '閉じる', value: null, cls: 'pri' }] });
  for (const b of document.querySelectorAll('#dlgB [data-pv]')) b.onclick = () => { pick = b.dataset.pv; $('#dlg').close(); };
  await pr;
  if (pick) { S.pageKey = pick; S.view = 'page'; S.mode = 'preview'; S.pvMode = 'both'; S.backTo = null; render(); scrollTo(0, 0); }
}
const O_title = op => { const O = origReady(); return O ? O.cb.title(op) : ''; };

// 保存画面：改訂履歴の項目ごとに、何を変えたかを出す
function revDiffHtml(e, i, list) {
  if (e.proc === 'ページの順番') { const rn = list.filter(c => c.renum); return rn.length ? `<details class="bfd"><summary>何を変えたか見る（${rn.length}ページ）</summary>${rn.map(c => `<div class="bf chg">${esc(S.cb.title(c.p))}　<b>${esc(c.renum)}</b></div>`).join('')}<div class="acts"><button type="button" class="sm" data-rs="${i}" data-sum="${esc('ページ順番変更：' + rn.slice(0, 6).map(c => S.cb.title(c.p) + ' ' + c.renum).join('、') + (rn.length > 6 ? ` ほか${rn.length - 6}ページ` : ''))}">変更内容に書き込む</button></div></details>` : ''; }
  // 改訂履歴は工程名ごとにまとめるので、同じ名前のページが複数あれば全部の変更を並べる（取り違えないように）
  const cs = list.filter(x => (x.p ? S.cb.title(x.p) : O_title(x.op)) === e.proc); if (!cs.length) return '';
  const n = cs.reduce((a, c) => a + (c.n || 0), 0); const rows = cs.flatMap(c => c.rows); const sum = rows.length ? rowsSummary(rows) : '';
  const body = cs.map(c => (cs.length > 1 ? `<div class="meta" style="margin-top:6px">${esc(c.p ? label(c.p) : '削除したページ')}</div>` : '') + pageChangeHtml(c, { limit: 30 })).join('');
  return `<details class="bfd"><summary>何を変えたか見る${n ? `（${n}件）` : ''}</summary>${body}${sum ? `<div class="acts"><button type="button" class="sm" data-rs="${i}" data-sum="${esc(e.content + '：' + sum)}">この内容を「変更内容」に書き込む</button></div>` : ''}</details>`;
}
function bindRevDiff() { for (const b of document.querySelectorAll('#dlgB [data-rs]')) b.onclick = () => { const t = document.getElementById('f_content' + b.dataset.rs); if (t) { t.value = b.dataset.sum; t.dispatchEvent(new Event('input')); toast('変更内容に書き込みました。必要なら短く直してください'); } }; }
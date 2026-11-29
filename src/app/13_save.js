/* ---------- 保存 ---------- */
const KIND = { '図追加': '図追加', '図変更': '図変更', '図削除': '図削除', '簡易表追加': '簡易表追加', '簡易表削除': '簡易表削除', '移動': 'チェック項目移動', 'ページ順番変更': 'ページ順番変更', '文言修正': '文言修正', '追加': 'チェック項目追加', '変更': 'チェック項目変更', '削除': 'チェック項目削除', 'ページ追加': 'ページ追加', 'ページ削除': 'ページ削除', 'ページ名変更': 'ページ名変更' };
function revEntries() {
  const m = new Map();
  for (const o of S.ops) {
    if (o.t === 'ai') { for (const x of o.edits) { const t = x.title; if (!m.has(t)) m.set(t, { proc: t, page: x.label || '', kinds: new Set() }); m.get(t).kinds.add(KIND[x.kind || '文言修正'] || '文言修正'); } continue; }
    if (o.t === 'xfer') { const i = o.info || {}; const put = (t, pg, k) => { if (!t) return; if (!m.has(t)) m.set(t, { proc: t, page: pg || '', kinds: new Set() }); m.get(t).kinds.add(k); }; if (o.mode === 'move') { put(i.srcTitle, i.srcLabel, 'チェック項目移動'); put(i.dstTitle, i.dstLabel, 'チェック項目移動'); } else put(i.dstTitle, i.dstLabel, 'チェック項目追加'); continue; }
    if (o.t === 'order') { const t = 'ページの順番'; if (!m.has(t)) m.set(t, { proc: t, page: '', kinds: new Set(), fixed: true }); m.get(t).kinds.add('ページ順番変更'); continue; }
    const i = o.info || {}; if (i.example) continue;
    const t = i.title || o.sheet || '';
    if (!m.has(t)) m.set(t, { proc: t, page: i.label || '', kinds: new Set() });
    const e = m.get(t); e.kinds.add(KIND[i.kind] || 'チェック項目変更');
    if (o.after) { const p = pageByKey(o.after); if (p) e.page = label(p); }
  }
  for (const e of m.values()) { if (e.fixed) { e.content = [...e.kinds].join('、'); continue; } const p = S.cb.pages.find(x => !x.example && !x.sheet.hidden && S.cb.title(x) === e.proc) || S.cb.pages.find(x => S.cb.title(x) === e.proc); if (p && !e.kinds.has('ページ削除')) e.page = label(p); e.content = [...e.kinds].join('、'); }
  return [...m.values()];
}
async function save() {
  busy(true); await tick(); try { await ensureOrig(); } catch (e) { console.error(e); } busy(false);
  const chList = origReady() ? changedPages() : [];
  const ents = revEntries(); const R = S.cb.revisionInfo(); const dc = S.cb.docCell();
  const body = (dc ? `<div class="rev"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="doc" checked style="width:22px;height:22px"> 文書番号を更新する（今：${esc(dc.value)}）</label>${fld('新しい文書番号（全ページのヘッダーに反映）', 'docno', XLS.CheckBook.nextDocNo(dc.value), false)}</div>` : '') + (R ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="rev" checked style="width:22px;height:22px"> 改訂履歴に追記する（サブNo. ${esc(R.nextSub)}）</label>` + fld('作成者', 'author', store.get('author'), false) + ents.map((e, i) => `<div class="rev"><b>${esc(e.proc)}</b>　<span class="meta">${esc(e.page)}</span>${fld('変更理由', 'reason' + i, '', false)}${fld('変更内容', 'content' + i, e.content)}${revDiffHtml(e, i, chList)}</div>`).join('') : '<p class="meta">「改訂履歴」シートが見つからないため、履歴の追記はしません。</p>') + `<label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" name="commit" checked style="width:22px;height:22px"> 保存したExcelを、この端末の最新版にする<br><small class="meta">（「元に戻す」の履歴はリセットされます）</small></label>` + fld('ファイル名', 'fname', `${S.fileName}_${today.replace(/\./g, '')}.xlsx`.replace(/_(\d{8})_(\d{8})\.xlsx$/, '_$2.xlsx'), false);
  const prS = modal({ title: 'Excelに保存', body, buttons: ['|', { label: 'やめる', value: null }, { label: '保存する', value: 'ok', cls: 'pri' }] }); bindRevDiff();
  const r = await prS;
  if (r.v !== 'ok') return;
  const d = r.data; if (d.author != null) store.set('author', d.author);
  busy(true); await tick();
  try {
    await rebuild(); // 保存のたびに元ファイルから作り直す（改訂履歴が二重にならないように）
    if (dc && d.doc && d.docno && d.docno.trim()) S.cb.setDocNo(d.docno.trim());
    S.cb.recountTotals();
    if (R && d.rev) S.cb.addRevision(ents.map((e, i) => ({ proc: e.proc, page: e.page, reason: d['reason' + i] || '', content: d['content' + i] || e.content })), d.author);
    S.cb.refreshCache();
    const bytes = await S.bk.save();
    let name = (d.fname || 'チェックシート.xlsx').trim(); if (!/\.xlsx$/i.test(name)) name += '.xlsx';
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await rebuild();
    busy(false);
    const okd = await deliver(blob, name);
    if (okd && d.commit && LIB.id) { busy(true); await tick(); try { await libCommit(bytes); toast('保存しました。この版をこの端末の最新にしました'); } catch (e) { console.error(e); toast('Excelは保存しましたが、この端末の最新版にはできませんでした（今までの変更はそのまま残っています）'); } busy(false); render(); }
  } catch (e) { busy(false); console.error(e); toast('保存できませんでした：' + e.message); }
}
let DL = null;
async function deliver(blob, name) {
  if (DL) {
    try { await DL.save({ filename: name, data: blob }); toast('保存しました'); return true; }
    catch (e) { if (e && e.code === 'declined') { toast('保存をやめました'); return false; } if (e && e.code === 'host_unavailable') { toast('このアプリでは保存できません。ブラウザかPCで開いてください'); return false; } }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000); toast('保存しました（ダウンロード）'); return true;
}

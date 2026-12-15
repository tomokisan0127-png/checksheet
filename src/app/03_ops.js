/* ---------- 操作（記録して元に戻せるように） ---------- */
const key = p => p.sheet.name + '#' + p.start;
function pageByKey(k) { if (!k) return null; const i = k.lastIndexOf('#'); const sh = S.bk.sheet(k.slice(0, i)); if (!sh || !sh.pages) return null; const st = +k.slice(i + 1); return sh.pages.find(p => p.start === st) || (sh.pages.length === 1 ? sh.pages[0] : null); }
function label(p) { const cb = S.cb; const no = cb.pageNo(p), t = cb.totalOf(p); const pre = p.toc ? p.toc.replace(/目次/, '') : ''; return no ? `${pre}${no}/${t || '?'}` : p.sheet.name.trim(); }
// 操作した日付を操作ログに残し、やり直し（再生）でも同じ日付のメモになるようにする
function apply(op, replay) {
  if (!op.day) op.day = nowDay(); // 操作したその日の日付（開いたまま日をまたいでもずれない）
  if (op.key && !pageByKey(op.key)) throw new Error('対象のページが見つかりません');
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(op.day); const keep = S.cb.today;
  today = op.day; if (m) S.cb.today = new Date(+m[1], +m[2] - 1, +m[3]);
  try { return apply0(op, replay); } finally { today = nowDay(); S.cb.today = new Date(); }
}
function apply0(op, replay) {
  const cb = S.cb, b = S.bk; let p = op.key ? pageByKey(op.key) : null; let res = null;
  switch (op.t) {
    case 'edit': cb.writeItem(p, p.items[op.i], op.d, '変更'); break;
    case 'ai': for (const x of op.edits) { const q = pageByKey(x.key); if (q && q.items[x.i]) cb.writeItem(q, q.items[x.i], x.d, x.kind || '文言修正'); } break;
    case 'add': res = cb.addItem(p, op.i, op.d); break;
    case 'del': res = cb.deleteItem(p, op.i); break;
    case 'addSec': res = cb.addSection(p, op.i, op.title, op.items); break;
    case 'delSec': res = cb.deleteSection(p, op.i); break;
    case 'move': cb.moveItem(p, op.i, op.d); break;
    case 'title': cb.setTitle(p, op.v); break;
    case 'renumItems': cb.renumber(p, true); break;
    case 'tocFix': cb.fixToc(p, op.r); break;
    case 'addPage': res = cb.addPage(p, op.v, op.mode, op.pos ? pageByKey(op.pos) : null); break;
    case 'addTable': res = cb.createTablePage(p, pageByKey(op.pos), op.v, op.headers, op.rows); break;
    case 'delPage': cb.deletePage(p); break;
    case 'order': applyOrder(op); break;
    case 'xfer': res = applyXfer(op); break;
    case 'dels': res = applyDels(op); break;
    case 'addInline': res = cb.addInlineTable(p, op.title, op.headers, op.rows); break;
    case 'delInline': res = cb.deleteInlineTable(p, op.name); break;
    case 'addFig': case 'repFig': res = applyFig(op, p); break;
    case 'delFig': res = cb.deleteFigure(p, op.name); break;
    case 'cell': { const sh = b.sheet(op.sheet); b.set(sh, op.r, op.c, op.v, { keepNum: true }); if (sh.memoCol && op.memo) b.set(sh, op.r, sh.memoCol, today + ' 変更', { keepNum: false }); cb.analyze(); break; }
    case 'row': { const sh = b.sheet(op.sheet); if (op.n > 0) b.shiftRows(sh, op.at, 1, op.tpl); else b.shiftRows(sh, op.at, -1); cb.analyze(); break; }
  }
  // ページの増減・並べ替え・名前変更のあとは、タブの順番どおりにページ番号・目次・総ページ数をそろえる（目次から行は消さない）
  if (['addPage', 'addTable', 'delPage', 'order', 'title', 'tocFix'].includes(op.t)) { const k = res ? key(res) : null; cb.syncAllNumbers(); if (k) res = pageByKey(k) || res; }
  if (op.t === 'renum') cb.syncNumbers(op.cover, new Set(op.drop || []));
  if (!replay) { op.after = res ? key(res) : null; }
  return res;
}
async function run(op, info) {
  busy(true); await tick();
  try {
    const p = op.key ? pageByKey(op.key) : null;
    op.info = info || {};
    if (p) { op.info.title = op.info.title || S.cb.title(p); op.info.label = label(p); op.info.toc = p.toc; op.info.example = p.example; }
    const res = apply(op, false);
    S.ops.push(op); persistOps();
    if (res) S.pageKey = key(res);
    if (op.t === 'delPage') { S.view = 'home'; S.pageKey = null; }
    if (op.t === 'addPage' && res) op.info.label = label(res), op.info.title = op.v;
    const DELMSG = { del: '項目を削除しました', dels: (op.idx || []).length + '件を削除しました', delPage: 'ページを削除しました', delInline: '簡易表を削除しました', delFig: '図・表を削除しました' };
    if (DELMSG[op.t]) toast(DELMSG[op.t], { label: '元に戻す', fn: undo });
  } catch (e) { console.error(e); toast('うまくできませんでした：' + e.message); try { await rebuild(); } catch (e2) { console.error(e2); } }
  busy(false); render();
}
async function undo() {
  if (!S.ops.length) return;
  busy(true); await tick();
  const op = S.ops.pop(); persistOps();
  try {
    await rebuild();
    if (S.pageKey && !pageByKey(S.pageKey)) { S.view = 'home'; S.pageKey = null; }
    if (op.t === 'delPage' && op.key) { S.pageKey = op.key; S.view = 'page'; }
    toast('ひとつ前に戻しました');
  } catch (e) { console.error(e); toast('戻せませんでした：' + e.message); }
  finally { busy(false); render(); }
}

/* ---------- 操作（記録して元に戻せるように） ---------- */
const key = p => p.sheet.name + '#' + p.start;
function pageByKey(k) { if (!k) return null; const i = k.lastIndexOf('#'); const sh = S.bk.sheet(k.slice(0, i)); if (!sh || !sh.pages) return null; const st = +k.slice(i + 1); return sh.pages.find(p => p.start === st) || sh.pages[0]; }
function label(p) { const cb = S.cb; const no = cb.pageNo(p), t = cb.totalOf(p); const pre = p.toc ? p.toc.replace(/目次/, '') : ''; return no ? `${pre}${no}/${t || '?'}` : p.sheet.name.trim(); }
function apply(op, replay) {
  const cb = S.cb, b = S.bk; let p = op.key ? pageByKey(op.key) : null; let res = null;
  switch (op.t) {
    case 'edit': cb.writeItem(p, p.items[op.i], op.d, '変更'); break;
    case 'ai': for (const x of op.edits) { const q = pageByKey(x.key); if (q && q.items[x.i]) cb.writeItem(q, q.items[x.i], x.d, x.kind || '文言修正'); } break;
    case 'add': res = cb.addItem(p, op.i, op.d); break;
    case 'del': res = cb.deleteItem(p, op.i); break;
    case 'move': cb.moveItem(p, op.i, op.d); break;
    case 'title': cb.setTitle(p, op.v); break;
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
  } catch (e) { console.error(e); toast('うまくできませんでした：' + e.message); }
  busy(false); render();
}
async function undo() {
  if (!S.ops.length) return;
  busy(true); await tick();
  const op = S.ops.pop(); persistOps();
  await rebuild();
  if (S.pageKey && !pageByKey(S.pageKey)) { S.view = 'home'; S.pageKey = null; }
  if (op.t === 'delPage' && op.key) { S.pageKey = op.key; S.view = 'page'; }
  busy(false); render(); toast('ひとつ前に戻しました');
}

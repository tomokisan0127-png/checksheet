/* ---------- ファイル読込 ---------- */
function renderStart() {
  S.view = 'start'; setHeader();
  const saved = LIB.list.length ? `<h2 class="libh">この端末に保存してあるチェックシート</h2><div class="list">${libRowsHtml(null)}</div><h2 class="libh">新しいExcelを開く</h2>` : '';
  $('#main').innerHTML = saved + `<div class="drop" id="drop">
  <svg class="sheetpic" viewBox="0 0 320 150" aria-hidden="true"><rect x="40" y="8" width="240" height="138" rx="6" fill="var(--paper)" stroke="var(--ink)" stroke-width="2"/><rect x="40" y="8" width="240" height="26" rx="6" fill="var(--tint)" stroke="var(--ink)" stroke-width="2"/><g stroke="var(--line)" stroke-width="1.5">${[56, 78, 100, 122].map(y => `<line x1="40" y1="${y}" x2="280" y2="${y}"/>`).join('')}<line x1="66" y1="34" x2="66" y2="146"/><line x1="200" y1="34" x2="200" y2="146"/><line x1="240" y1="34" x2="240" y2="146"/></g><g fill="var(--ink)">${[45, 67, 89, 111, 133].map((y, i) => `<text x="53" y="${y + 4}" font-size="11" text-anchor="middle">${i + 1}</text><rect x="74" y="${y - 2}" width="${[110, 92, 118, 70, 100][i]}" height="5" rx="2" opacity=".75"/>`).join('')}</g><rect x="72" y="85" width="122" height="13" fill="var(--mark)"/><rect x="74" y="89" width="118" height="5" rx="2" fill="var(--ink)"/><circle cx="258" cy="92" r="17" fill="none" stroke="var(--red)" stroke-width="2.5"/><text x="258" y="97" text-anchor="middle" font-size="13" font-weight="700" fill="var(--red)">変更</text></svg>
  <h2>チェックシートを開く</h2>
  <p>最新のチェックシート（.xlsx）を選んでください</p>
  <p style="margin-top:16px"><button class="pri" id="pick">ファイルを選ぶ</button></p>
  <input type="file" id="file" accept=".xlsx,.xlsm,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
  <div class="note">元が .xls の場合は、先にExcelで「名前を付けて保存」→「Excel ブック (*.xlsx)」で保存し直してから選んでください。書式・図・数式はそのまま残ります。</div></div>`;
  $('#pick').onclick = () => $('#file').click();
  for (const x of document.querySelectorAll('.libo')) x.onclick = () => libOpen(x.dataset.id);
  for (const x of document.querySelectorAll('.libm')) x.onclick = async () => { await libMenu(x.dataset.id); render(); };
  $('#file').onchange = e => e.target.files[0] && openFile(e.target.files[0]);
  const dp = $('#drop');
  dp.ondragover = e => { e.preventDefault(); dp.classList.add('on'); }; dp.ondragleave = () => dp.classList.remove('on');
  dp.ondrop = e => { e.preventDefault(); dp.classList.remove('on'); const f = e.dataTransfer.files[0]; if (f) openFile(f); };
}
async function openFile(f) {
  if (/\.xls$/i.test(f.name)) { await modal({ title: '.xls 形式は開けません', body: '<p>Excelで開き「名前を付けて保存」→ ファイルの種類「Excel ブック (*.xlsx)」で保存してから、そのファイルを選んでください。</p>', buttons: ['|', { label: 'わかった', cls: 'pri' }] }); return; }
  busy(true); await tick();
  try {
    const buf = await f.arrayBuffer(); const h = new Uint8Array(buf.slice(0, 4));
    if (h[0] === 0xD0 && h[1] === 0xCF && h[2] === 0x11 && h[3] === 0xE0) { busy(false); await modal({ title: '中身が .xls のままです', body: '<p>ファイル名の末尾だけ「.xlsx」に変えたもののようです。中身は古い .xls 形式のままなので開けません。</p><p>Excelで開いて <b>ファイル → 名前を付けて保存 →「ファイルの種類」で「Excel ブック (*.xlsx)」</b> を選んで保存したファイルを選んでください。</p>', buttons: ['|', { label: 'わかった', cls: 'pri' }] }); return; }
    if (!(h[0] === 0x50 && h[1] === 0x4B)) { busy(false); await modal({ title: 'Excelファイルとして読めません', body: '<p>.xlsx 形式のExcelファイルを選んでください。</p>', buttons: ['|', { label: 'わかった', cls: 'pri' }] }); return; }
    const prev = { orig: S.orig, fileName: S.fileName, ops: S.ops, view: S.view };
    S.orig = buf; S.fileName = f.name.replace(/\.[^.]+$/, ''); S.ops = [];
    await rebuild();
    busy(false);
    let ok = false; try { ok = await libAdopt(buf); } catch (e) { console.error(e); toast('この端末に保存できませんでした（このまま編集はできます）'); LIB.id = null; ok = true; }
    if (!ok) { S.orig = prev.orig; S.fileName = prev.fileName; S.ops = prev.ops; if (S.orig) { await rebuild(); S.view = 'home'; } else S.view = 'start'; render(); return; }
    S.ai = null; S.pageKey = null; S.view = 'home'; render(); scrollTo(0, 0);
  } catch (e) { console.error(e); toast('読み込めませんでした：' + e.message); }
  busy(false);
}
async function rebuild() {
  S.bk = await XLS.Book.open(S.orig.slice(0), JSZip);
  S.cb = new XLS.CheckBook(S.bk);
  // 途中の操作が再現できなかったときは、そこまでで止めて知らせる（間違ったページに書き込まないように）
  for (let i = 0; i < S.ops.length; i++) {
    try { apply(S.ops[i], true); }
    catch (e) { console.error(e); const n = S.ops.length - i; S.ops = S.ops.slice(0, i); if (typeof persistOps === 'function') persistOps(); setTimeout(() => toast(`変更のうち最後の${n}件を再現できなかったため、取り消しました`), 0); S.bk = await XLS.Book.open(S.orig.slice(0), JSZip); S.cb = new XLS.CheckBook(S.bk); for (const op of S.ops) apply(op, true); break; }
  }
}

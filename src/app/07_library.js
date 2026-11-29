/* ---------- この端末に保存（IndexedDB）と切り替え ---------- */
const DB = {
  db: null, _op: null,
  open() {
    if (this.db) return Promise.resolve(); if (this._op) return this._op;
    this._op = new Promise((ok, ng) => {
      const q = indexedDB.open('checksheet-app', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('kv');
      q.onsuccess = () => { const db = q.result; db.onclose = () => { if (this.db === db) this.db = null; }; db.onversionchange = () => { try { db.close(); } catch (e) { } if (this.db === db) this.db = null; }; this.db = db; ok(); };
      q.onerror = () => ng(q.error); q.onblocked = () => ng(new Error('blocked'));
    }).finally(() => { this._op = null; });
    return this._op;
  },
  // iPhoneのSafariは裏に回すと接続が切れることがある → 失敗したら一度だけつなぎ直す
  async tx(mode, fn) {
    for (let k = 0; k < 2; k++) {
      try {
        await this.open();
        return await new Promise((ok, ng) => {
          const t = this.db.transaction('kv', mode); const r = fn(t.objectStore('kv')); let out;
          if (r) r.onsuccess = () => { out = r.result; };
          t.oncomplete = () => ok(out); t.onerror = () => ng(t.error); t.onabort = () => ng(t.error || new Error('abort'));
          setTimeout(() => ng(new Error('保存先の応答がありません')), 10000);
        });
      } catch (e) { try { this.db && this.db.close(); } catch (x) { } this.db = null; if (k) throw e; }
    }
  },
  get(k) { return this.tx('readonly', s => s.get(k)); },
  put(k, v) { return this.tx('readwrite', s => s.put(v, k)); },
  del(k) { return this.tx('readwrite', s => s.delete(k)); },
  // いくつかの書き込みを1回でまとめて行う（途中で失敗したら全部取り消される）
  putMany(list) { return this.tx('readwrite', s => { let r = null; for (const [k, v] of list) r = v === undefined ? s.delete(k) : s.put(v, k); return r; }); },
};
const LIB = { list: [], id: null };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const curDoc = () => { const d = S.cb && S.cb.docCell(); return d ? String(d.value || '').trim() : ''; };
const docBase = s => String(s || '').normalize('NFKC').trim().replace(/[-－]\s*\d+\s*$/, '');
const libCur = () => LIB.list.find(x => x.id === LIB.id) || null;
const toBuf = b => b instanceof ArrayBuffer ? b : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const fmtTime = t => { if (!t) return ''; const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
async function libIndex() { try { LIB.list = (await DB.get('index')) || []; } catch (e) { console.error(e); LIB.list = []; } return LIB.list; }
async function libSaveIndex() { await DB.put('index', LIB.list); }

// 操作のたびに、その時点の操作ログを（少し待ってから）保存する。切り替えの前には flushPersist で必ず書き終える
let persistH = null, persistJob = null;
function persistOps() {
  if (!LIB.id) return; clearTimeout(persistH);
  const id = LIB.id, ops = JSON.parse(JSON.stringify(S.ops)), doc = curDoc();
  persistJob = async () => {
    persistJob = null;
    try {
      const e = LIB.list.find(x => x.id === id); if (e) { e.opsN = ops.length; e.updatedAt = Date.now(); e.doc = doc || e.doc; }
      await DB.putMany([['ops:' + id, ops], ['index', LIB.list]]);
      S.unsaved = false;
    } catch (err) { console.error(err); if (!S.unsaved) toast('この端末への保存に失敗しました。Excelに保存しておいてください'); S.unsaved = true; }
  };
  persistH = setTimeout(() => persistJob && persistJob(), 250);
}
async function flushPersist() { clearTimeout(persistH); if (persistJob) await persistJob(); }
// 新しく開いたExcelを保存（同じ文書番号のものがあれば置き換えるか聞く）
async function libAdopt(buf) {
  const doc = curDoc(); const base = docBase(doc);
  const same = base ? LIB.list.find(x => docBase(x.doc) === base) : LIB.list.find(x => x.fileName === S.fileName);
  let id = newId(), name = S.fileName;
  if (same) {
    const r = await modal({ title: '同じチェックシートが保存されています', body: `<p>「<b>${esc(same.name)}</b>」（${esc(same.doc || same.fileName)}）がこの端末に保存されています。</p><p>今開いたExcel（${esc(doc || S.fileName)}）をどうしますか？</p>${same.opsN ? `<p class="err">置き換えると、保存してある変更 ${same.opsN} 件は消えます（Excelに保存していない分）。</p>` : ''}`, buttons: [{ label: '別に追加する', value: 'add' }, '|', { label: 'やめる', value: null }, { label: '置き換える（最新にする）', value: 'rep', cls: 'pri' }] });
    if (!r.v) return false;
    if (r.v === 'rep') { id = same.id; name = same.name; }
  }
  const e = { id, name, fileName: S.fileName, doc, opsN: 0, updatedAt: Date.now(), openedAt: Date.now() };
  const list = LIB.list.slice(); const i = list.findIndex(x => x.id === id); if (i >= 0) list[i] = { ...list[i], ...e }; else list.unshift(e);
  await DB.putMany([['file:' + id, { orig: buf, fileName: S.fileName }], ['ops:' + id, []], ['index', list], ['active', id]]);
  LIB.list = list; LIB.id = id;
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (x) { }
  return true;
}
async function libOpen(id) {
  await flushPersist(); busy(true); await tick();
  try {
    const f = await DB.get('file:' + id); if (!f || !f.orig) throw new Error('保存データが見つかりません');
    const ops = (await DB.get('ops:' + id)) || [];
    S.orig = f.orig; S.fileName = f.fileName || ''; S.ops = ops; S.ai = null; S.pageKey = null; S.backTo = null;
    const prev = LIB.id; LIB.id = id; try { await rebuild(); } catch (e) { LIB.id = prev; throw e; } await DB.put('active', id);
    const e = libCur(); if (e) { e.openedAt = Date.now(); e.doc = curDoc() || e.doc; await libSaveIndex(); }
    S.view = 'home'; busy(false); if (!restorePlace()) { render(); scrollTo(0, 0); } return true;
  } catch (err) { console.error(err); busy(false); toast('開けませんでした：' + err.message); return false; }
}
// Excelに保存したら、その版をこの端末の最新にする
async function libCommit(bytes) {
  if (!LIB.id) return;
  await flushPersist(); const buf = toBuf(bytes);
  const bk = await XLS.Book.open(buf.slice(0), JSZip); const doc = (() => { const d = new XLS.CheckBook(bk).docCell(); return d ? String(d.value || '').trim() : ''; })();
  const list = LIB.list.map(x => x.id === LIB.id ? { ...x, opsN: 0, doc: doc || x.doc, updatedAt: Date.now(), savedAt: Date.now(), prevAt: Date.now() } : x);
  // 1つ前の版（この保存の直前の状態：元のExcel＋変更）を1世代だけ残しておく
  const prev = { orig: S.orig, fileName: S.fileName, ops: JSON.parse(JSON.stringify(S.ops)), doc: curDoc() || '', at: Date.now() };
  await DB.putMany([['prev:' + LIB.id, prev], ['file:' + LIB.id, { orig: buf, fileName: S.fileName }], ['ops:' + LIB.id, []], ['index', list]]);
  LIB.list = list; S.orig = buf; S.ops = []; await rebuild();
}
function libRowsHtml(sel) {
  return LIB.list.map(x => `<div class="lib${x.id === sel ? ' cur' : ''}"><button class="row libo" data-id="${esc(x.id)}"><span class="t"><b>${esc(x.name)}</b>${x.id === sel ? ' <span class="badge lo">表示中</span>' : ''}<small>${esc(x.doc || x.fileName || '')}　${x.opsN ? `<span style="color:var(--red);font-weight:700">未保存の変更 ${x.opsN}件</span>` : '変更なし'}${x.savedAt ? `　Excel保存 ${esc(fmtTime(x.savedAt))}` : ''}</small></span></button><button class="ghost ic libm" data-id="${esc(x.id)}" aria-label="名前の変更・削除"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button></div>`).join('');
}
async function libMenu(id) {
  const e = LIB.list.find(x => x.id === id); if (!e) return;
  const pd = e.prevAt ? new Date(e.prevAt) : null; const pds = pd ? `${pd.getMonth() + 1}/${pd.getDate()} ${pd.getHours()}:${String(pd.getMinutes()).padStart(2, '0')}` : '';
  const r = await modal({ title: e.name, body: fld('表示する名前', 'name', e.name, false) + `<p class="meta">${esc(e.doc || '')}　元のファイル：${esc(e.fileName || '')}</p>` + (pd ? `<p class="meta">前の版：${esc(pds)} にExcelへ保存する前の状態を1つ残しています。</p>` : ''), buttons: [{ label: 'この端末から削除', value: 'del', cls: 'danger' }, ...(pd ? [{ label: '前の版に戻す', value: 'prev' }] : []), '|', { label: 'やめる', value: null }, { label: '名前を保存', value: 'ok', cls: 'pri' }] });
  if (r.v === 'ok' && r.data.name.trim()) { e.name = r.data.name.trim(); await libSaveIndex(); toast('名前を変えました'); }
  if (r.v === 'del') {
    if (!(await ask('削除', `「${e.name}」をこの端末から削除します。${e.opsN ? `Excelに保存していない変更 ${e.opsN} 件も消えます。` : ''}元のExcelファイルは消えません。`, '削除する', 'danger'))) return;
    const list = LIB.list.filter(x => x.id !== id);
    await DB.putMany([['file:' + id, undefined], ['ops:' + id, undefined], ['prev:' + id, undefined], ['index', list], ...(LIB.id === id ? [['active', undefined]] : [])]);
    LIB.list = list; if (LIB.id === id) { LIB.id = null; S.orig = null; S.ops = []; S.view = 'start'; }
    toast('削除しました');
  }
  if (r.v === 'prev') await libRestorePrev(id, pds);
}
// 前の版に戻す。今の状態は「前の版」と入れ替えて残すので、もう一度押せば今の状態に戻れる
async function libRestorePrev(id, when) {
  const e = LIB.list.find(x => x.id === id); if (!e) return;
  if (!(await ask('前の版に戻す', `${when} にExcelへ保存する前の状態（そのときの変更も含む）に戻します。今の状態は「前の版」として残るので、もう一度この操作をすれば今の状態に戻せます。`, '戻す'))) return;
  if (LIB.id === id) await flushPersist();
  busy(true); await tick();
  try {
    const pv = await DB.get('prev:' + id); if (!pv || !pv.orig) throw new Error('前の版が見つかりません');
    const f = await DB.get('file:' + id); const ops = (await DB.get('ops:' + id)) || [];
    const cur = { orig: f.orig, fileName: f.fileName, ops, doc: e.doc || '', at: Date.now() };
    const list = LIB.list.map(x => x.id === id ? { ...x, opsN: (pv.ops || []).length, doc: pv.doc || x.doc, updatedAt: Date.now(), prevAt: Date.now() } : x);
    await DB.putMany([['file:' + id, { orig: pv.orig, fileName: pv.fileName || f.fileName }], ['ops:' + id, pv.ops || []], ['prev:' + id, cur], ['index', list]]);
    LIB.list = list; busy(false);
    if (LIB.id === id) { LIB.id = null; await libOpen(id); }
    toast('前の版に戻しました');
  } catch (err) { console.error(err); busy(false); toast('戻せませんでした：' + err.message); }
}
async function libDialog() {
  await libIndex();
  let pick = null;
  const bind = () => {
    const b = $('#dlgB');
    for (const x of b.querySelectorAll('.libo')) x.onclick = () => { pick = { open: x.dataset.id }; $('#dlg').close(); };
    for (const x of b.querySelectorAll('.libm')) x.onclick = () => { pick = { menu: x.dataset.id }; $('#dlg').close(); };
    $('#libNew').onclick = () => { pick = { neu: 1 }; $('#dlg').close(); };
  };
  const pr = modal({ title: 'チェックシートを切り替える', body: `<div class="list">${libRowsHtml(LIB.id) || '<p class="meta" style="padding:12px">保存してあるチェックシートはありません</p>'}</div><button class="add" id="libNew">＋ 新しいExcelを開く</button><p class="meta">開いたExcelと変更は、この端末（このブラウザ）に自動で保存されます。</p>`, buttons: ['|', { label: '閉じる', value: null }] });
  bind(); await pr;
  if (!pick) return;
  if (pick.open) { if (pick.open !== LIB.id) await libOpen(pick.open); else { S.view = 'home'; render(); } return; }
  if (pick.menu) { await libMenu(pick.menu); render(); return libDialog(); }
  if (pick.neu) { await flushPersist(); S.view = 'start'; render(); $('#file').click(); }
}
async function libBoot() {
  try {
    await libIndex(); const a = await DB.get('active');
    if (a && LIB.list.some(x => x.id === a) && await libOpen(a)) return;
  } catch (e) { console.error(e); }
  renderStart();
}
/* ---------- 検索・置換／保存前チェック／再開 ---------- */
// どの画面からでも、ページの項目へ飛ぶ
function jumpTo(k, i, back) { const p = pageByKey(k); if (!p) { toast('ページが見つかりません'); return; } S.backTo = back || null; S.pageKey = k; S.view = 'page'; S.mode = p.cols ? 'items' : 'grid'; S.flash = i == null ? null : i; S.sel = null; render(); if (i == null) scrollTo(0, 0); }
const itemIndexAt = (p, rr) => rr ? p.items.findIndex(it => it.r1 === rr.r1) : -1;
const FIELD_L = { item: 'チェック項目', std: '基準値／測定具', proc: '工程', work: '作業欄' };

/* ---- 全ページの検索・置換 ---- */
function openFind() { const f = S.find || {}; S.find = { q: f.q || '', rep: f.rep || '', erase: false, fields: f.fields || { item: true, std: true, proc: false, work: false }, on: new Set(), off: new Set() }; S.view = 'find'; render(); scrollTo(0, 0); }
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function findHits() {
  const F = S.find; const q = F.q; if (!q.trim()) return [];
  const re = new RegExp(reEsc(q), 'gi'); const doRep = F.rep !== '' || F.erase; const out = [];
  for (const p of S.cb.pages.filter(okPage)) p.items.forEach((it, i) => {
    if (it.sec === 'hdr') return; const o = S.cb.readItem(p, it);
    for (const f of ['item', 'std', 'proc', 'work']) {
      if (!F.fields[f] || !p.cols[f]) continue; if (f === 'proc' && !o.procTop) continue; // 工程はまとまりの先頭だけ（同じ工程名を何度も直さない）
      const v = String(o[f] || ''); re.lastIndex = 0; if (!re.test(v)) continue;
      const after = doRep ? v.replace(re, () => F.rep) : v;
      const id = key(p) + '|' + i + '|' + f;
      const warn = doRep && (toks(after) !== toks(v) || !after.trim());
      out.push({ id, p, k: key(p), i, f, no: o.no, before: v, after, warn });
    }
  });
  return out;
}
const hitOn = h => !S.find.off.has(h.id) && (!h.warn || S.find.on.has(h.id));
const markQ = (s, q, cls) => { if (!q) return esc(s); const re = new RegExp(reEsc(q), 'gi'); let h = '', last = 0; for (const m of s.matchAll(re)) { h += esc(s.slice(last, m.index)) + `<mark class="${cls}">${esc(m[0])}</mark>`; last = m.index + m[0].length; } return h + esc(s.slice(last)); };
function renderFind() {
  setHeader(); $('#ttl').textContent = '検索・置換';
  const F = S.find; const cb = (n, l) => `<label class="opt"><input type="checkbox" data-fd="${n}"${F.fields[n] ? ' checked' : ''}> ${l}</label>`;
  $('#main').innerHTML = `<div class="ck"><div class="box"><label class="f" for="fdQ">探す言葉</label><input type="search" id="fdQ" value="${esc(F.q)}" placeholder="例：確実に">
  <label class="f" for="fdR">置き換える言葉（空欄なら探すだけ）</label><input type="text" id="fdR" value="${esc(F.rep)}" placeholder="例：しっかり">
  <label class="opt" style="margin-top:6px"><input type="checkbox" id="fdE"${F.erase ? ' checked' : ''}> 空欄で置き換える（言葉を消す）</label>
  <p class="meta" style="margin:8px 0 2px">探す場所</p><div style="display:flex;flex-wrap:wrap;column-gap:18px">${cb('item', 'チェック項目')}${cb('std', '基準値／測定具')}${cb('proc', '工程')}${cb('work', '作業欄')}</div>
  <p class="meta" style="margin-top:6px">記入例・隠しシートは対象外です。英字の大文字・小文字は区別しません。</p></div><div id="fdOut"></div></div>`;
  const re = () => renderFindOut();
  $('#fdQ').oninput = e => { F.q = e.target.value; F.on.clear(); F.off.clear(); re(); };
  $('#fdR').oninput = e => { F.rep = e.target.value; if (F.rep) { F.erase = false; $('#fdE').checked = false; } F.on.clear(); F.off.clear(); re(); };
  $('#fdE').onchange = e => { F.erase = e.target.checked; if (F.erase) { F.rep = ''; $('#fdR').value = ''; } F.on.clear(); F.off.clear(); re(); };
  for (const x of document.querySelectorAll('[data-fd]')) x.onchange = () => { F.fields[x.dataset.fd] = x.checked; re(); };
  re(); if (!F.q) $('#fdQ').focus();
}
function renderFindOut() {
  const F = S.find; const hits = findHits(); const doRep = F.rep !== '' || F.erase; const LIM = 300;
  if (!F.q.trim()) { $('#fdOut').innerHTML = ''; return; }
  if (!hits.length) { $('#fdOut').innerHTML = '<p class="meta" style="text-align:center;padding:20px 0">見つかりませんでした。</p>'; return; }
  const pages = new Set(hits.map(h => h.k)).size; const nOn = hits.filter(hitOn).length; const nW = hits.filter(h => h.warn).length;
  const bl = doRep && F.rep.includes(BL);
  let h = `<p class="meta" style="margin:10px 2px">${pages}ページ・${hits.length}件 見つかりました${doRep && nW ? `。<b style="color:var(--md-tx)">数字・単位が変わる／空になる ${nW}件</b>は最初は外してあります（内容を見て必要なものだけ選んでください）` : ''}</p>`;
  if (bl) h += '<p class="err">置き換える言葉に「□□」が入っています。値を入れてから置き換えてください。</p>';
  let cur = null;
  for (const x of hits.slice(0, LIM)) {
    if (x.k !== cur) { if (cur) h += '</div>'; cur = x.k; h += `<div class="grp"><span>${esc(S.cb.title(x.p))}</span><span>${esc(label(x.p))}</span></div><div class="list fdl">`; }
    h += `<div class="fdh${x.warn ? ' warn' : ''}">${doRep ? `<label class="fdc"><input type="checkbox" data-hit="${esc(x.id)}"${hitOn(x) ? ' checked' : ''}${bl ? ' disabled' : ''}></label>` : ''}<div class="fdt"><small class="meta">No.${esc(x.no || '-')}・${FIELD_L[x.f]}${x.warn ? ' <span class="badge md">数字・単位が変わる</span>' : ''}</small>`
      + (doRep ? `<div class="fb0">${markQ(x.before, F.q, 'q')}</div><div class="fb1">${esc(x.after) || '<span class="meta">（空欄）</span>'}</div>` : `<div>${markQ(x.before, F.q, 'q')}</div>`)
      + `</div><button class="sm" data-go="${esc(x.k)}" data-i="${x.i}">開く</button></div>`;
  }
  if (cur) h += '</div>'; if (hits.length > LIM) h += `<p class="meta">ほか ${hits.length - LIM} 件（言葉を長くして絞ってください）</p>`;
  if (doRep) h += `<div class="stick"><button class="pri" id="fdGo"${nOn && !bl ? '' : ' disabled'}>選んだ ${nOn} 件を置き換える</button></div>`;
  $('#fdOut').innerHTML = h;
  for (const c of document.querySelectorAll('[data-hit]')) c.onchange = () => { const id = c.dataset.hit; const x = hits.find(y => y.id === id); if (c.checked) { F.off.delete(id); if (x.warn) F.on.add(id); } else { F.off.add(id); F.on.delete(id); } const n = hits.filter(hitOn).length; const g = $('#fdGo'); g.textContent = `選んだ ${n} 件を置き換える`; g.disabled = !n; };
  for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => jumpTo(b.dataset.go, +b.dataset.i, 'find');
  if ($('#fdGo')) $('#fdGo').onclick = () => findApply(hits.filter(hitOn));
}
async function findApply(list) {
  if (!list.length) return; const F = S.find;
  if (!(await ask('置き換える', `「${F.q}」を${F.erase ? '消します' : `「${F.rep}」に置き換えます`}（${new Set(list.map(x => x.k)).size}ページ・${list.length}件）。「元に戻す」で取り消せます。`, '置き換える'))) return;
  const m = new Map(); for (const x of list) { const k = x.k + '#' + x.i; if (!m.has(k)) m.set(k, { key: x.k, i: x.i, d: {}, kind: '文言修正', title: S.cb.title(x.p), label: label(x.p) }); m.get(k).d[x.f] = x.after; }
  busy(true); await tick();
  try { const op = { t: 'ai', edits: [...m.values()], info: { kind: '文言修正' } }; apply(op, false); S.ops.push(op); persistOps(); F.on.clear(); F.off.clear(); toast(`${list.length}件を置き換えました`, { label: '元に戻す', fn: undo }); }
  catch (e) { console.error(e); toast('うまくできませんでした：' + e.message); try { await rebuild(); } catch (e2) { console.error(e2); } }
  busy(false); render();
}

/* ---- 保存前チェック（最後の関所） ---- */
function preSaveIssues() {
  const out = [];
  for (const p of S.cb.pages.filter(okPage)) p.items.forEach((it, i) => { if (it.sec) return; const o = S.cb.readItem(p, it); for (const f of ['item', 'std']) if (String(o[f] || '').includes(BL)) out.push({ lv: 'hi', kind: '□□ が残っている', p, i, no: o.no, f, text: o[f] }); });
  if (origReady()) for (const c of changedPages()) if (c.p && c.p.cols) for (const x of c.rows) {
    if (x.t !== 'chg') continue; const fs = ['item', 'std'].filter(f => toks(x.a[f]) !== toks(x.b[f])); if (!fs.length) continue;
    out.push({ lv: 'md', kind: '数字・単位が変わった', p: c.p, i: itemIndexAt(c.p, x.br), no: x.b.no, f: fs[0], a: x.a[fs[0]], b: x.b[fs[0]] });
  }
  for (const m of S.cb.tocMisses()) out.push({ lv: 'hi', kind: 'ページ番号が #N/A（目次に名前がない）', p: m.p, i: null, no: '', text: `目次「${m.toc}」に「${S.cb.title(m.p)}」がありません。一覧画面の「直す」で目次を合わせられます` });
  // 同じ目次の中でページ番号が重なっていないか
  const seen = new Map();
  for (const p of S.cb.pages) { if (p.sheet.hidden || p.example || !p.pn) continue; const no = S.cb.pageNo(p); if (!no) continue; const lb = label(p); if (seen.has(lb)) out.push({ lv: 'md', kind: 'ページ番号が重なっている', p, i: null, no: '', text: `${lb}（「${S.cb.title(seen.get(lb))}」と同じ番号）` }); else seen.set(lb, p); }
  return out;
}
// 保存ボタン → 気になる点があればここで止めて一覧を出す。true なら保存の画面へ進む
async function preSaveCheck() {
  const list = preSaveIssues(); S.preSave = { n: list.length };
  if (!list.length) return true;
  let body = `<p class="meta">保存する前に確認してください。「開く」でその項目へ飛べます（あとで保存ボタンから続きができます）。</p>`;
  const groups = [...new Set(list.map(x => x.kind))];
  for (const g of groups) {
    const xs = list.filter(x => x.kind === g); const lv = xs[0].lv;
    body += `<h4 style="margin:12px 0 4px"><span class="badge ${lv}">${esc(g)}</span> ${xs.length}件</h4>`;
    body += xs.slice(0, 40).map(x => `<div class="psi"><div><b>${esc(S.cb.title(x.p))}</b> <small class="meta">${esc(label(x.p))}${x.no ? '・No.' + esc(x.no) : ''}${x.f ? '・' + FIELD_L[x.f] : ''}</small>${x.a != null ? `<div class="fb0">${esc(x.a)}</div><div class="fb1">${esc(x.b)}</div>` : `<div class="meta">${esc(short(x.text, 60))}</div>`}</div><button type="button" class="sm" data-ps="${esc(key(x.p))}" data-i="${x.i == null ? '' : x.i}">開く</button></div>`).join('') + (xs.length > 40 ? `<p class="meta">ほか ${xs.length - 40} 件</p>` : '');
  }
  const hasHi = list.some(x => x.lv === 'hi');
  let go = null;
  const pr = modal({ title: `保存前チェック（${list.length}件）`, body: body + (hasHi ? '<p class="err" style="margin-top:10px">「□□」は未記入のしるしです。このまま保存すると、□□ のままExcelに残ります。</p>' : ''), buttons: ['|', { label: 'やめる', value: null }, { label: 'このまま保存へ進む', value: 'ok', cls: hasHi ? '' : 'pri' }] });
  for (const b of document.querySelectorAll('#dlgB [data-ps]')) b.onclick = () => { go = { k: b.dataset.ps, i: b.dataset.i === '' ? null : +b.dataset.i }; $('#dlg').close(); };
  const r = await pr;
  if (go) { jumpTo(go.k, go.i); return false; }
  return r.v === 'ok';
}

/* ---- 前回の続きから再開 ---- */
function rememberPlace() { if (!LIB.id) return; store.set('last:' + LIB.id, S.view === 'page' && S.pageKey ? JSON.stringify({ k: S.pageKey, m: S.mode, y: Math.round(scrollY) }) : ''); }
function restorePlace() {
  if (!LIB.id) return false; let o = null; try { o = JSON.parse(store.get('last:' + LIB.id) || 'null'); } catch (e) { }
  if (!o || !o.k || !pageByKey(o.k)) return false;
  S.pageKey = o.k; S.view = 'page'; S.mode = o.m === 'grid' || o.m === 'preview' || o.m === 'items' ? o.m : 'items'; render(); setTimeout(() => scrollTo(0, o.y || 0), 0); return true;
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') rememberPlace(); });
window.addEventListener('pagehide', rememberPlace);

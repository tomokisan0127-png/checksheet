/* ---------- AIに渡す（ほかのAI・アプリへ送る） ---------- */
const EX_ASKS = [
  ['', '（何も付けない・データだけ）'],
  ['次のチェックシートを読んで、内容を短くまとめてください。', '内容を要約して'],
  ['次のチェックシートをもとに、新人向けに作業の流れと注意点を分かりやすく説明してください。', '新人向けの説明を作って'],
  ['次のチェックシートを見て、確認が抜けていそうな所・基準があいまいな所を指摘してください。', '抜け・あいまいな所を探して'],
  ['次のチェックシートをもとに、作業手順書（手順・ポイント・注意）の下書きを作ってください。', '作業手順書の下書きにして'],
  ['次のチェックシートを、意味を変えずに英語に翻訳してください。数字・品番・記号はそのまま残してください。', '英語に翻訳して'],
];
function exDefaults() { return { scope: 'all', fmt: 'md', std: true, proc: true, work: false, memo: false, tbl: true, fig: true, ask: '', askFree: '' }; }
function openExport(p) { const prev = S.ex || exDefaults(); S.ex = { ...prev, back: S.view, from: p ? key(p) : null, scope: p ? 'page' : (changedKeys().size ? prev.scope === 'page' ? 'changed' : prev.scope : 'all') }; S.view = 'export'; render(); scrollTo(0, 0); }
function exPages() {
  const X = S.ex; const cb = S.cb; const ch = changedKeys();
  if (X.scope === 'page') { const p = pageByKey(X.from); return p ? [p] : []; }
  return cb.pages.filter(p => !p.sheet.hidden && !p.example && (p.cols ? p.items.length : true) && (X.scope === 'all' || ch.has(p.sheet.name))).filter(p => p.cols || isNumbered(p)).sort((a, b) => ((a.toc || '') > (b.toc || '')) - ((a.toc || '') < (b.toc || '')) || (+cb.pageNo(a) || 999) - (+cb.pageNo(b) || 999));
}
function exTable(p, t) {
  const b = S.bk, sh = p.sheet; const title = String(b.val(sh, t.r1 + 1, t.c1) || '').replace(/^■\s*/, '');
  const hr = t.r1 + 2; const pos = []; for (let c = t.c1; c <= t.c2; c++) { const v = b.val(sh, hr, c); if (v !== '') pos.push({ c, h: String(v) }); }
  const rows = []; for (let r = hr + 1; r <= t.r2; r++) rows.push(pos.map(x => String(b.val(sh, r, x.c) || '')));
  return { title, headers: pos.map(x => x.h), rows };
}
function exData() {
  const X = S.ex, cb = S.cb; const dc = cb.docCell(); const pages = []; const files = []; let fn = 0;
  for (const p of exPages()) {
    const pg = { no: cb.pageNo(p) || '', label: label(p), title: cb.title(p).trim(), group: (p.toc || '').replace(/目次/, ''), items: [], tables: [], figures: [] };
    if (p.cols) for (const it of p.items) { if (it.sec === 'hdr') continue; const o = cb.readItem(p, it); if (!((o.item || '') + (o.std || '')).trim() || /^no\.?$/i.test(String(o.no).trim())) continue; const x = { no: o.no || '', item: (it.sec === 'title' ? '【大項目】' : '') + (o.item || '') }; if (X.proc && p.cols.proc) x.proc = o.proc || ''; if (X.std) x.std = o.std || ''; if (X.work && p.cols.work) x.work = o.work || ''; if (X.memo) x.memo = o.memo || ''; pg.items.push(x); }
    for (const t of p.tables || []) {
      if (t.kind === 'tbl' && X.tbl) pg.tables.push(exTable(p, t));
      if (t.kind === 'fig' && X.fig) { const { pic, meta } = figThumb(p, t); if (!pic) continue; fn++; const ext = /\.png$/i.test(pic.media) ? 'png' : 'jpg'; const name = `図${fn}_${(meta.title || pg.title).replace(/[\\/:*?"<>|\s]/g, '_').slice(0, 24)}.${ext}`; pg.figures.push({ title: meta.title || '', kind: meta.kind === 'table' ? '表' : '図', file: name }); if (meta.kind === 'table' && meta.table) pg.tables.push({ title: meta.title || '表', headers: meta.table.rows[0].map(c => c.v || ''), rows: meta.table.rows.slice(1).map(r => r.map(c => c.hide ? '' : c.v || '')), fromFigure: true }); files.push({ name, media: pic.media }); }
    }
    pages.push(pg);
  }
  return { doc: dc ? String(dc.value || '') : '', name: (libCur() || {}).name || S.fileName || '', pages, files };
}
const mdCell = s => String(s == null ? '' : s).replace(/\|/g, '｜').replace(/\r?\n/g, ' / ').trim();
function exText() {
  const X = S.ex; const d = exData(); const ask = (X.ask === '_free' ? X.askFree : X.ask).trim();
  let body = '';
  if (X.fmt === 'json') body = JSON.stringify({ チェックシート: d.name, 文書番号: d.doc, ページ: d.pages.map(p => ({ ページ: p.label, 工程名: p.title, 区分: p.group, 項目: p.items.map(i => ({ No: i.no, ...(i.proc != null ? { 工程: i.proc } : {}), チェック項目: i.item, ...(i.std != null ? { '基準値／測定具': i.std } : {}), ...(i.work != null ? { 作業: i.work } : {}), ...(i.memo != null ? { メモ: i.memo } : {}) })), ...(p.tables.length ? { 表: p.tables.map(t => ({ 名前: t.title, 見出し: t.headers, 行: t.rows })) } : {}), ...(p.figures.length ? { 図: p.figures.map(f => ({ 名前: f.title, 種類: f.kind, ファイル: f.file })) } : {}) })) }, null, 1);
  else if (X.fmt === 'csv') { const q = v => { let x = String(v == null ? '' : v); if (/^[=+@\t\r]|^-(?!\d)/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; }; const head = ['ページ', '工程名', 'No']; if (X.proc) head.push('工程'); head.push('チェック項目'); if (X.std) head.push('基準値／測定具'); if (X.work) head.push('作業'); if (X.memo) head.push('メモ'); const L = [head.map(q).join(',')]; for (const p of d.pages) for (const i of p.items) { const r = [p.label, p.title, i.no]; if (X.proc) r.push(i.proc || ''); r.push(i.item); if (X.std) r.push(i.std || ''); if (X.work) r.push(i.work || ''); if (X.memo) r.push(i.memo || ''); L.push(r.map(q).join(',')); } body = L.join('\r\n'); }
  else {
    const L = [`# ${d.name}${d.doc ? `（文書番号 ${d.doc}）` : ''}`, ''];
    for (const p of d.pages) {
      L.push(`## ${p.label ? p.label + '　' : ''}${p.title}`, '');
      if (p.items.length) { const hp = p.items.some(i => i.proc); const cols = ['No', ...(hp ? ['工程'] : []), 'チェック項目', ...(X.std ? ['基準値／測定具'] : []), ...(X.work ? ['作業'] : []), ...(X.memo ? ['メモ'] : [])]; L.push('| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|'); for (const i of p.items) L.push('| ' + [i.no, ...(hp ? [i.proc] : []), i.item, ...(X.std ? [i.std] : []), ...(X.work ? [i.work] : []), ...(X.memo ? [i.memo] : [])].map(mdCell).join(' | ') + ' |'); L.push(''); }
      for (const t of p.tables) { L.push(`### 表：${t.title || ''}`, '', '| ' + t.headers.map(mdCell).join(' | ') + ' |', '|' + t.headers.map(() => '---').join('|') + '|', ...t.rows.map(r => '| ' + r.map(mdCell).join(' | ') + ' |'), ''); }
      for (const f of p.figures) L.push(`（${f.kind}：${f.title || '名前なし'} → 画像ファイル「${f.file}」）`, '');
    }
    body = L.join('\n');
  }
  const text = ask ? `${ask}\n\n${X.fmt === 'json' ? '【データ（JSON）】' : X.fmt === 'csv' ? '【データ（CSV）】' : '【チェックシート】'}\n${body}` : body;
  return { text, d };
}
function renderExport() {
  setHeader(); $('#ttl').textContent = 'AIに渡す';
  const X = S.ex; const { text, d } = exText(); const n = text.length;
  const rad = (nm, v, l, cur, dis) => `<label class="opt${dis ? ' dis' : ''}"><input type="radio" name="${nm}" value="${v}"${cur === v ? ' checked' : ''}${dis ? ' disabled' : ''}> ${l}</label>`;
  const chk = (k, l) => `<label class="opt"><input type="checkbox" data-xk="${k}"${X[k] ? ' checked' : ''}> ${l}</label>`;
  const nf = d.files.length; const canShareFiles = !!(navigator.canShare && (() => { try { return navigator.canShare({ files: [new File(['a'], 'a.txt', { type: 'text/plain' })] }); } catch (e) { return false; } })());
  let h = `<p class="meta">チェックシートの中身を、ChatGPT・Gemini・Copilot など、ほかのAIやアプリに渡せる形にします。社外のAIに送るときは、会社のルールの範囲で使ってください。</p>
  <div class="ck"><h3><span class="stp">1</span>渡す範囲</h3><div class="box">${rad('xs', 'page', 'このページだけ' + (X.from && pageByKey(X.from) ? `（${esc(S.cb.title(pageByKey(X.from)))}）` : ''), X.scope, !X.from)}${rad('xs', 'changed', '今回変更したページ', X.scope, !changedKeys().size)}${rad('xs', 'all', '全ページ', X.scope)}</div>
  <h3><span class="stp">2</span>形</h3><div class="box">${rad('xf', 'md', '読みやすい文章と表（おすすめ）', X.fmt)}${rad('xf', 'json', 'データ（JSON）：プログラムや別のツールで使うとき', X.fmt)}${rad('xf', 'csv', '表（CSV）：Excelでも開ける。チェック項目だけ', X.fmt)}</div>
  <h3><span class="stp">3</span>入れるもの</h3><div class="box">${chk('std', '基準値／測定具')}${chk('proc', '工程名')}${chk('work', '作業欄')}${chk('memo', 'メモ欄（変更日など）')}${X.fmt !== 'csv' ? chk('tbl', '簡易表の中身') + chk('fig', '図・表（絵）を画像ファイルで付ける') : ''}</div>
  <h3><span class="stp">4</span>AIに頼みたいこと（先頭に付きます）</h3><select id="xAsk" class="xsel">${EX_ASKS.map(([v, l]) => `<option value="${esc(v)}"${X.ask === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}<option value="_free"${X.ask === '_free' ? ' selected' : ''}>自分で書く</option></select>${X.ask === '_free' ? `<textarea id="xFree" style="margin-top:8px;min-height:70px" placeholder="例：このチェックシートのトルク値を一覧にして">${esc(X.askFree || '')}</textarea>` : ''}
  <h3><span class="stp">5</span>送る</h3>
  <p class="meta">${d.pages.length}ページ・約${n.toLocaleString()}字${nf ? `・画像 ${nf}枚` : ''}${n > 40000 ? '　<b style="color:var(--hi-tx)">長いので、AIによっては途中までしか読みません。範囲を絞るか、「ほかのアプリに送る」（長いときはファイルにして送ります）か「ファイルで保存」を使ってください。</b>' : ''}</p>
  <div class="row2"><button class="pri" id="xShare">ほかのアプリに送る（共有）</button><button id="xCopy">コピー</button><button id="xSave">ファイルで保存</button></div>
  ${nf ? `<p class="meta">${canShareFiles ? '「ほかのアプリに送る」では、文章と画像を一緒に送ります（送り先のアプリが対応していれば）。' : 'この端末では画像を一緒に共有できません。画像は下のボタンで保存して、AIの画面で添付してください。'}</p><div class="row2"><button class="sm" id="xImgs">画像を保存（${nf}枚）</button></div>` : ''}
  <details><summary class="meta">送る中身を見る</summary><textarea id="xText" readonly style="min-height:240px;font-size:13px">${esc(text.slice(0, 60000))}${n > 60000 ? '\n…（表示はここまで。送るときは全部入ります）' : ''}</textarea></details></div>`;
  $('#main').innerHTML = h;
  for (const r of document.querySelectorAll('[name=xs]')) r.onchange = () => { X.scope = r.value; renderExport(); };
  for (const r of document.querySelectorAll('[name=xf]')) r.onchange = () => { X.fmt = r.value; renderExport(); };
  for (const c of document.querySelectorAll('[data-xk]')) c.onchange = () => { X[c.dataset.xk] = c.checked; renderExport(); };
  $('#xAsk').onchange = e => { X.ask = e.target.value; renderExport(); };
  if ($('#xFree')) $('#xFree').onchange = e => { X.askFree = e.target.value; renderExport(); };
  const ext = { md: 'md', json: 'json', csv: 'csv' }[X.fmt]; const mime = { md: 'text/markdown', json: 'application/json', csv: 'text/csv' }[X.fmt];
  const base = `${(d.name || 'チェックシート').replace(/[\\/:*?"<>|]/g, '_')}_${X.scope === 'page' ? S.cb.title(pageByKey(X.from)).trim().replace(/[\\/:*?"<>|\s]/g, '_') : X.scope === 'changed' ? '変更ページ' : '全ページ'}`;
  const textFile = () => new File([(X.fmt === 'csv' ? '﻿' : '') + text], `${base}.${ext === 'md' ? 'txt' : ext}`, { type: ext === 'md' ? 'text/plain' : mime });
  const imgFiles = async () => { const out = []; for (const f of d.files) { const b = await S.bk.mediaBytes(f.media); if (b) out.push(new File([b], f.name, { type: /png$/.test(f.name) ? 'image/png' : 'image/jpeg' })); } return out; };
  $('#xCopy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('コピーしました。AIの入力欄に貼り付けてください'); } catch (e) { const t = $('#xText'); t.closest('details').open = true; t.select(); try { document.execCommand('copy'); toast('コピーしました'); } catch (e2) { toast('自動でコピーできません。下の欄を選んでコピーしてください'); } } };
  $('#xSave').onclick = async () => { await deliver(textFile(), textFile().name); };
  if ($('#xImgs')) $('#xImgs').onclick = async () => { for (const f of await imgFiles()) { await deliver(f, f.name); await new Promise(r => setTimeout(r, 400)); } };
  $('#xShare').onclick = async () => {
    if (!navigator.share) { toast('この端末は共有に対応していません。コピーかファイルで保存を使ってください'); return; }
    try {
      const files = [];
      if (canShareFiles) { if (n > 20000 || X.fmt !== 'md') files.push(textFile()); if (nf) files.push(...await imgFiles()); }
      if (files.length && navigator.canShare({ files })) await navigator.share({ title: d.name, text: files.some(f => /\.(txt|json|csv)$/.test(f.name)) ? (X.ask === '_free' ? X.askFree : X.ask) || '' : text, files });
      else await navigator.share({ title: d.name, text });
      toast('送りました');
    } catch (e) { if (e && e.name === 'AbortError') return; console.error(e); toast('共有できませんでした。コピーかファイルで保存を使ってください'); }
  };
}

/* ---------- 文章・内容チェック ---------- */
const LV = { '要確認': 'hi', '注意': 'md', '提案': 'lo' };
const LV_ORDER = { hi: 0, md: 1, lo: 2, ed: 3 };
const CATS = ['安全', '重要工程', '品質', '記録'];
const NORM_DEF = { alnum: true, kana: true, space: true, q: false, neji: '', repl: 'スキマ→隙間\nベット→ベッド' };
const okPage = p => p && p.cols && p.items.length && !p.sheet.hidden && !p.example;
const key2 = s => String(s || '').normalize('NFKC').replace(/[\s　？?。、,，．.・「」（）()【】［］\[\]]/g, '').toLowerCase();
function dice(a, b) {
  if (a === b) return 1; if (a.length < 2 || b.length < 2) return 0;
  const m = new Map(); for (let i = 0; i < a.length - 1; i++) { const g = a.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); }
  let hit = 0; for (let i = 0; i < b.length - 1; i++) { const g = b.slice(i, i + 2); const c = m.get(g); if (c) { hit++; m.set(g, c - 1); } }
  return 2 * hit / (a.length + b.length - 2);
}
const short = (s, n = 40) => { s = String(s || '').replace(/\s*\n\s*/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };

function aiPages(scope) {
  const cb = S.cb; const ch = changedKeys();
  if (scope === 'page') { const p = pageByKey(S.ai.from); return okPage(p) ? [p] : []; }
  const list = cb.pages.filter(okPage).filter(p => scope === 'all' || ch.has(p.sheet.name));
  return list.sort((a, b) => (+cb.pageNo(a) || 999) - (+cb.pageNo(b) || 999));
}
function aiTargets(scope) {
  const cb = S.cb; const t = [];
  aiPages(scope).forEach(p => p.items.forEach((it, i) => { if (it.sec) return; const o = cb.readItem(p, it); if (!(o.item || '').trim() || /^no\.?$/i.test(String(o.no).trim()) || /^チェック項目$/.test(o.item.trim())) return; t.push({ id: t.length + 1 + '', key: key(p), i, page: cb.title(p), label: label(p), no: o.no, item: o.item || '', std: o.std || '' }); }));
  return t;
}
const sigOf = tg => tg.map(t => t.key + '|' + t.i + '|' + t.item + '|' + t.std).join('\n');
const byKey = tg => { const m = new Map(); for (const t of tg) { if (!m.has(t.key)) m.set(t.key, []); m.get(t.key).push(t); } return m; };
const tLabel = t => `${t.page}　No.${t.no || '-'}`;

/* ---- 表記の統一（ツールで自動） ---- */
function normOpt() { let o = {}; try { o = JSON.parse(store.get('normOpt') || '{}'); } catch (e) { } return { ...NORM_DEF, ...o }; }
function parseRepl(t) { return String(t || '').split(/\r?\n/).map(l => l.split(/\s*(?:→|=>|->|\t)\s*/)).filter(a => a.length === 2 && a[0] && a[0] !== a[1]); }
function normText(s, o) {
  let t = String(s || '');
  if (o.alnum) t = t.replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  if (o.kana) t = t.replace(/[｡-ﾟ]+/g, m => m.normalize('NFKC'));
  if (o.neji) t = t.replace(/(ねじ|ネジ)(?![れるりろら])/g, o.neji);
  for (const [a, b] of parseRepl(o.repl)) t = t.split(a).join(b);
  if (o.q) t = t.replace(/か[？?](?=[ \t　]*(\n|$))/g, 'か');
  if (o.space) t = t.split('\n').map(l => l.replace(/[ \t　]+$/, '')).join('\n').replace(/^\n+|\n+$/g, '');
  return t;
}
function normResults(tg, o) {
  return tg.map(t => { const item = normText(t.item, o), std = normText(t.std, o); const changed = item !== t.item || std !== t.std; if (!changed) return null; const warn = toks(item) !== toks(t.item) || toks(std) !== toks(t.std); return { kind: 'edit', lv: 'ed', src: 'tool', t, item, std, note: '', changed, warn, on: !warn }; }).filter(Boolean);
}

/* ---- 比べるチェックシート（他機種） ---- */
const refKey = p => p.sheet.name + '#' + p.start;
function refPage(k) { const R = S.ref; if (!R || !k) return null; return R.cb.pages.find(p => refKey(p) === k) || null; }
function refPages() { return S.ref ? S.ref.cb.pages.filter(okPage) : []; }
function autoPair(p) {
  const R = S.ref; if (!R) return null; const cb = S.cb; const rp = refPages(); const tn = key2(cb.title(p));
  const same = cb.pages.filter(okPage).filter(x => key2(cb.title(x)) === tn); const occ = same.indexOf(p);
  const ex = rp.filter(x => key2(R.cb.title(x)) === tn); if (ex.length) return ex[Math.min(occ, ex.length - 1)];
  let best = null, bs = 0; for (const x of rp) { const s = dice(tn, key2(R.cb.title(x))); if (s > bs) { bs = s; best = x; } }
  return bs >= 0.6 ? best : null;
}
function pairOf(p) {
  const pick = S.refPick ? S.refPick[key(p)] : undefined;
  if (pick !== undefined) return pick ? refPage(pick) : null;
  return autoPair(p);
}
function refItems(rp) { return rp.items.map(it => S.ref.cb.readItem(rp, it)).filter(o => (o.item || '').trim()).map(o => ({ no: o.no, item: o.item || '', std: o.std || '', k: key2(o.item) })); }

/* ---- ツールで見つける点 ---- */
/* 直し案（fixes）: { t, item, std, del, adds:[{item,std}], warn, guess, on } */
const BL = '□□';
const mkFix = (t, item, std, extra = {}) => ({ t, item: item == null ? t.item : item, std: std == null ? t.std : std, del: false, adds: [], warn: false, guess: false, on: false, ...extra });
function stdGuess(item) {
  const s = item.normalize('NFKC');
  if (/トルク/.test(s)) return 'トルクレンチ\nトルク値：' + BL + 'N·m';
  if (/締め?忘れ|増し締め/.test(s)) return 'ペイントマーク確認';
  if (/レベル|垂直|水平|直角/.test(s)) return '水準器\n許容値：' + BL;
  if (/寸法|幅|距離|高さ|出代|間隔/.test(s)) return 'スケール\n' + BL + 'mm';
  if (/動き|動作|スムーズ|ガタ/.test(s)) return '手感';
  if (/配線|配管|接続|線番|コネクタ|差し間違/.test(s)) return '図面確認';
  if (/記入|記載/.test(s)) return '記入確認';
  if (/取り?付け|取付|巻き?ましたか|巻いて|塗布|塗り|貼り?|刻印|差し込|切断|固定|結束|外し|干渉|ズレ|段差|隙間|スキマ|傾|バリ|打痕|キズ|向き|忘れ/.test(s)) return '目視';
  return BL;
}
function splitQs(item) {
  const segs = []; let cur = ''; const re = /か[？?]|か(?=[ \t　]*(\n|$))/g; let last = 0, m;
  while ((m = re.exec(item))) { cur = item.slice(last, m.index + m[0].length); segs.push(cur); last = m.index + m[0].length; }
  const rest = item.slice(last); if (segs.length) segs[segs.length - 1] += rest; else segs.push(rest);
  return segs.map(x => x.replace(/^[\s　]+|[\s　]+$/g, '')).filter(Boolean);
}
function autoFindings(tg) {
  const F = []; const tmap = {}; for (const t of tg) tmap[t.id] = t;
  const add = (level, type, ids, msg, fixes = [], extra = {}) => F.push({ kind: 'find', src: 'tool', level, lv: LV[level], type, ts: ids.map(id => tmap[id]), msg, fixes, ...extra });
  for (const [k, ts] of byKey(tg)) {
    const p = pageByKey(k);
    const pageTxt = ts.map(t => t.item + '\n' + t.std).join('\n'); const mmU = (pageTxt.match(/㎜/g) || []).length > (pageTxt.match(/mm/g) || []).length ? '㎜' : 'mm';
    const seen = new Map(); for (const t of ts) { const s = key2(t.item); if (s.length < 4) continue; if (seen.has(s)) seen.get(s).push(t.id); else seen.set(s, [t.id]); }
    for (const ids of seen.values()) if (ids.length > 1) add('要確認', '重複', ids, `同じ文面の項目が${ids.length}つあります。あとの項目を消す案です（意図して2回確認しているなら消さないでください）`, ids.slice(1).map(id => mkFix(tmap[id], null, null, { del: true })));
    for (const t of ts) {
      const it = t.item.normalize('NFKC'), sd = t.std.normalize('NFKC'), both = it + '\n' + sd;
      const nm = x => x.replace(/(\d)\s*[NＮ]\s*[\/／]\s*[mｍ](?![a-zA-Zａ-ｚ])/g, '$1N·m');
      if (/\d\s*N\s*\/\s*m(?![a-z])/i.test(both)) add('要確認', '単位', [t.id], 'トルクの単位が「N/m」になっています（N·m の誤記の可能性）', [mkFix(t, nm(t.item), nm(t.std))]);
      if (/Mpa/.test(both)) add('注意', '単位', [t.id], '「Mpa」は「MPa」の誤記の可能性があります', [mkFix(t, t.item.replace(/Mpa/g, 'MPa'), t.std.replace(/Mpa/g, 'MPa'))]);
      const nu = /(?:^|[^\d.])(\d+(?:\.\d+)?)(以[内下上])/.exec(sd);
      if (nu) add('注意', '単位', [t.id], `数値に単位がありません（「${nu[1]}${nu[2]}」）。単位は同じページの書き方に合わせた推測です`, [mkFix(t, null, t.std.replace(new RegExp('(^|[^\\d.０-９．])(' + nu[1].replace('.', '[.．]') + ')(以[内下上])'), `$1$2${mmU}$3`), { guess: true })]);
      if (/トルク/.test(it) && !/\d/.test(sd) && !/重要工程/.test(sd)) add('要確認', '基準なし', [t.id], 'トルクの確認ですが、トルク値の記載がありません。□□に値を入れてください', [mkFix(t, null, (t.std.trim() ? t.std.replace(/\s+$/, '') + '\n' : 'トルクレンチ\n') + 'トルク値：' + BL + 'N·m')]);
      const am = /適正|適当|大体|だいたい|多少|しっかり|問題な[いく]/.exec(it);
      if (am && !/\d/.test(sd)) {
        let ni = t.item.replace(/は適正ですか/, 'は基準値内になっていますか').replace(/適正に/, '基準値どおりに').replace(/適正な/, '基準値内の').replace(/(大体|だいたい)/, '').replace(/多少の?/, '');
        add('注意', 'あいまい', [t.id], `「${am[0]}」の判断基準が書かれていません。基準を□□に入れてください`, [mkFix(t, ni, (t.std.trim() ? t.std.replace(/\s+$/, '') + '\n' : '') + '判定基準：' + BL)]);
      }
      const qs = splitQs(t.item); if (qs.length >= 2) add('提案', '分割', [t.id], `1つの項目に問いが${qs.length}つ入っています。分けると記入しやすくなります`, [mkFix(t, qs[0], null, { adds: qs.slice(1).map(q => ({ item: q, std: '' })) })]);
    }
    if (p && p.cols.std) { const em = ts.filter(t => !t.std.trim()); if (em.length) add('注意', '基準なし', em.map(t => t.id), `基準値／測定具が空欄の項目が${em.length}件あります。確認方法の案です。現場のやり方に合わせて直してから使ってください`, em.map(t => mkFix(t, null, stdGuess(t.item), { guess: true }))); }
  }
  return F;
}
function compareFindings(tg) {
  const F = []; if (!S.ref) return F; const name = S.ref.label;
  for (const [k, ts] of byKey(tg)) {
    const p = pageByKey(k); const rp = p && pairOf(p); if (!rp) continue;
    const rs = refItems(rp); const used = new Set(); const page = S.cb.title(p);
    for (const t of ts) {
      const tk = key2(t.item); let bi = -1, bs = 0; rs.forEach((r, j) => { const s = dice(tk, r.k); if (s > bs) { bs = s; bi = j; } });
      if (bs < 0.75) continue; used.add(bi); const r = rs[bi];
      if (key2(t.std) === key2(r.std) || !r.std.trim()) continue;
      if (!t.std.trim()) F.push({ kind: 'find', src: 'tool', level: '提案', lv: 'lo', type: '他機種差', ts: [t], msg: `${name}（No.${r.no || '-'}）では基準値が書かれています`, ref: r, fixes: [mkFix(t, null, r.std, { warn: true })] });
      else F.push({ kind: 'find', src: 'tool', level: '注意', lv: 'md', type: '他機種差', ts: [t], msg: `${name}（No.${r.no || '-'}）と基準値が違います。相手の書き方に合わせる案です`, ref: r, fixes: [mkFix(t, null, r.std, { warn: true })] });
    }
    const only = rs.filter((r, j) => { if (used.has(j)) return false; let bs = 0; for (const t of ts) bs = Math.max(bs, dice(key2(t.item), r.k)); return bs < 0.55; });
    if (only.length) F.push({ kind: 'find', src: 'tool', level: '提案', lv: 'lo', type: '他機種にある項目', ts: [], page, pkey: k, msg: `${name}の「${S.ref.cb.title(rp)}」にあって、こちらにない項目が${only.length}件あります`, fixes: [], adds: only.map(r => ({ key: k, no: r.no, item: r.item, std: r.std, done: false })) });
  }
  return F;
}

/* ---- AIへの依頼文 ---- */
const RULES_TEXT = `1. 数字・品番・図面番号・型番・ねじサイズ・単位・記号（例：AB-12345-10、M8、0.05mm、NO.0、2ヶ所）は一字も変えない。
2. 書かれていない作業・基準・数値を足さない。意味を変えない。
3. チェック項目は「〜しましたか」「〜はありませんか」「〜になっていますか」など、作業者に確認する問いかけの形にそろえる。
4. 誤字脱字・表記ゆれ（全角半角の混在、「ネジ／ねじ」など）を直す。現場の略語（SA、BRG、LM、ATC、HS、HSC など）はそのまま残す。
5. 文の途中の改行は、読みやすさのために残してよい。直す必要がなければ元のまま返す。
6. 気になる点（基準値が書かれていない、表現があいまい、危険につながる確認が抜けていそう等）は note に短く書く。項目そのものは足さない。`;
function contentRules(withRef) {
  return `【内容の点検で見る点】
A. 矛盾：同じ内容の確認なのに基準値が違う。対になる項目（原点側／排出側、上端／下端、X／X1 など）の書き方が食い違う
B. 重複：同じ確認が2回ある
C. 単位：単位の誤り（例：トルクが N/m）や、数値に単位がない
D. 基準なし：基準値・測定具・確認方法がない。トルク値など判断に必要な数値がない
E. あいまい：「適正」「大体」「正しく」など、作業者によって判断が分かれる表現
F. 抜け：対になる確認の片方がない。ケガや機械破損につながる確認が抜けていそう
G. 順序：作業の順番として前後が逆になっていそう（例：締め付けより前にトルク確認がある）
H. 分割・統合：1項目に2つ以上の問いが入っている。ほぼ同じ項目がまとめられる${withRef ? '\nI. 他機種差：【他機種（参考）】の同じページと比べて、基準値や確認内容が違う。他機種にあってこちらにない確認' : ''}

【内容の点検で守ること】
- 推測で断定しない。根拠はページ内（${withRef ? '他機種の参考も含む' : '同じシート内'}）の記述に限る。
- msg は60字以内で、根拠（例：「No.10 は シム0.01」）を入れる。
- level は「要確認」（間違いの可能性が高い）／「注意」（不足・あいまい）／「提案」（改善案）のどれか。
- 指摘には、できるだけ fix を付けて「こちらの文言はいかがですか」という直し案を出す（id・item・std。item と std は直したあとの全文）。
- fix に入れる数値は、ページ内${withRef ? 'や他機種' : ''}に根拠があるものだけ。根拠がない数値・測定具は勝手に作らず「□□」と書いて、作業者が埋められるようにする（例：「トルク値：□□N·m」）。
- 1項目に問いが2つ以上ある場合は、fix.item に1つ目の問い、fix.add に残りの項目を [{"item":"…","std":"…"}] で入れる。
- 重複していて消すのがよい項目は、その項目の fix に "delete":true を入れる。
- 1つの指摘で複数の項目を直すときは、fix を配列にしてよい。
- 問題がない項目は findings に入れない。
- tags は、対象の各項目を「安全」（ケガ・機械破損につながる）／「重要工程」（重要工程シートが関係する）／「品質」（精度・機能）／「記録」（シート記入・刻印など）のどれか1つに分け、id の一覧で返す。`;
}
function aiPrompt(tg, mode, refs) {
  const data = JSON.stringify(tg.map(x => ({ id: x.id, page: x.page, no: x.no, item: x.item, std: x.std })), null, 0).replace(/},{/g, '},\n{');
  const refBlock = refs && refs.length ? `\n\n【他機種（参考）】${S.ref.label} の同じページです。直す対象ではありません。\n` + refs.map(r => `■${r.page}（こちらの「${r.mine}」に対応）\n` + JSON.stringify(r.items.map(x => ({ no: x.no, item: x.item, std: x.std })), null, 0).replace(/},{/g, '},\n{')).join('\n') : '';
  const withRef = !!refBlock;
  if (mode === 'propose') return proposePrompt(tg);
  if (mode === 'drawing') return `あなたは工作機械の組立職場で、「組立チェックシート」を図面と照らし合わせて確認（照査）する担当です。
この依頼文と一緒に添付した図面（組立図・部品図・配管図・電気図など）と、下の【対象】のチェック項目を照査してください。

【照査する点】
A. 番号：チェックシートに書かれた図面番号・品番・風船番号が、図面にあるか・合っているか
B. 数値：寸法・公差・トルク・隙間・本数・ヶ所数が、図面の指示と合っているか
C. 部品・ねじ：ねじサイズ（M8 など）・ボルトの種類（HC／HS など）・長さが、図面と合っているか
D. 向き・位置：取付の向き・基準側・取付位置の指示が合っているか
E. 確認の抜け：図面の注記（締付トルク、接着剤・グリス塗布、向きの指定、重要マークなど）のうち、チェック項目にないもの
F. 図面で確認できない記述：チェックシートにあるが、添付の図面では確認できないもの（図面の版が違う可能性）

【守ること】
- 図面から読み取れたことだけを根拠にする。読み取れない・添付の図面に載っていないものは、推測せず「図面で確認できない」とする。
- msg は80字以内で、図面上の根拠（図面番号・注記番号・風船番号・寸法など）を入れる。
- 指摘には、できるだけ fix を付けて「こちらの文言はいかがですか」という直し案を出す（id・item・std。item と std は直したあとの全文）。図面から読めない数値は「□□」と書く。
- 確認の抜け（E）は、ids に関係の深い項目の id を1つ入れ、fix に {"id":その id,"add":[{"item":"〜しましたか","std":"〜"}]} として、その項目の下に追加する項目案を入れる。
- 問題がない項目は findings に入れない。
- 図面が添付されていない・読めない場合は、findings を空にして "error" に理由を書く。
- level は「要確認」（図面と食い違う）／「注意」（図面で確認できない・あいまい）／「提案」（追加した方がよい確認）のどれか。
- type は 図面と不一致／図面で確認できない／確認の抜け／その他 のどれか。

【出力】JSONだけを返してください（説明文やコードブロックは不要）。
{"drawings":["読み取った図面番号と図面名"],"findings":[{"ids":["3"],"level":"要確認","type":"図面と不一致","msg":"図面 注記2 は M8×25、シートは HC8×20","fix":{"id":"3","item":"補材はHC8×25を使用して取り付けましたか","std":"図面確認"}},{"ids":["5"],"level":"提案","type":"確認の抜け","msg":"図面 注記4 のグリス塗布の確認がない","fix":{"id":"5","add":[{"item":"ブッシュ内面にグリスを塗布しましたか","std":"手で塗布\\nグリス:□□"}]}}]}
${S.ai && S.ai.drawInfo && S.ai.drawInfo.trim() ? `\n【図面について（作業者からのメモ）】\n${S.ai.drawInfo.trim()}\n` : ''}
【対象】
${data}`;
  if (mode === 'text') return `あなたは工作機械の組立職場で使う「組立チェックシート」の文章を見直す担当です。
次のルールで、各項目の「チェック項目(item)」と「基準値／測定具(std)」を直してください。

【ルール】
${RULES_TEXT}

【出力】JSONだけを返してください（説明文やコードブロックは不要）。全項目を id 付きで返すこと。
{"items":[{"id":"1","item":"直したチェック項目","std":"直した基準値","note":"指摘（なければ空）"}]}

【対象】
${data}`;
  if (mode === 'content') return `あなたは工作機械の組立職場で使う「組立チェックシート」の中身を点検する担当です。文章の言い回しではなく、内容の問題を探してください。

${contentRules(withRef)}

【出力】JSONだけを返してください（説明文やコードブロックは不要）。
{"findings":[{"ids":["3","7"],"level":"要確認","type":"矛盾","msg":"No.3 はシム0.01、No.7 は0.02mm以内で基準が違う","fix":{"id":"7","item":"LMガイドと取付面肩に隙間はありませんか","std":"シム0.01"}},{"ids":["12"],"level":"要確認","type":"基準なし","msg":"規定トルクの値がない","fix":{"id":"12","item":"カップリングは規定トルクで締めましたか","std":"トルクレンチ\\nトルク値：□□N·m"}}],"tags":{"安全":["1"],"重要工程":["5"],"品質":["2"],"記録":["9"]}}
type は 矛盾／重複／単位／基準なし／あいまい／抜け／順序／分割／統合${withRef ? '／他機種差' : ''} のどれか。

【対象】
${data}${refBlock}`;
  return `あなたは工作機械の組立職場で使う「組立チェックシート」を見直す担当です。文章の直しと、内容の点検の両方をしてください。

【文章の直しのルール】（items に入れる）
${RULES_TEXT}

${contentRules(withRef)}

【出力】JSONだけを返してください（説明文やコードブロックは不要）。items は全項目を id 付きで返すこと。
{"items":[{"id":"1","item":"直したチェック項目","std":"直した基準値","note":"文章の気になる点（なければ空）"}],
"findings":[{"ids":["3","7"],"level":"要確認","type":"矛盾","msg":"No.3 はシム0.01、No.7 は0.02mm以内で基準が違う","fix":{"id":"7","item":"LMガイドと取付面肩に隙間はありませんか","std":"シム0.01"}},{"ids":["12"],"level":"要確認","type":"基準なし","msg":"規定トルクの値がない","fix":{"id":"12","item":"カップリングは規定トルクで締めましたか","std":"トルクレンチ\\nトルク値：□□N·m"}}],
"tags":{"安全":["1"],"重要工程":["5"],"品質":["2"],"記録":["9"]}}
type は 矛盾／重複／単位／基準なし／あいまい／抜け／順序／分割／統合${withRef ? '／他機種差' : ''} のどれか。

【対象】
${data}${refBlock}`;
}
function promptRefs(tg) {
  const A = S.ai; if (!S.ref || !A.useRef || A.mode === 'text' || isDrawMode(A.mode)) return [];
  const out = []; for (const k of byKey(tg).keys()) { const p = pageByKey(k); const rp = p && pairOf(p); if (rp) out.push({ page: S.ref.cb.title(rp), mine: S.cb.title(p), items: refItems(rp) }); }
  return out;
}
function curPrompt(tg) { return aiPrompt(tg, S.ai.mode, promptRefs(tg)); }

/* ---- AIの返事を読む ---- */
function fixJsonText(t) { // 文字列の中の生の改行・タブをエスケープ
  let out = '', inS = false, esc2 = false;
  for (const ch of t) {
    if (inS) { if (esc2) { esc2 = false; out += ch; continue; } if (ch === '\\') { esc2 = true; out += ch; continue; } if (ch === '"') inS = false; out += ch === '\n' ? '\\n' : ch === '\r' ? '' : ch === '\t' ? '\\t' : ch; }
    else { if (ch === '"') inS = true; out += ch; }
  }
  return out;
}
function parseAi(txt) {
  let t = String(txt || '').replace(/```(json)?/gi, '').trim();
  const a = t.search(/[{[]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); if (a < 0 || b < a) throw new Error('JSONが見つかりません');
  t = t.slice(a, b + 1).replace(/[“”]/g, '"');
  let j; try { j = JSON.parse(t); } catch (e) { try { j = JSON.parse(fixJsonText(t).replace(/,\s*([}\]])/g, '$1')); } catch (e2) { throw new Error('JSONの形が崩れています（途中で切れている可能性があります）'); } }
  if (Array.isArray(j)) j = { items: j };
  const o = { items: Array.isArray(j.items) ? j.items : [], findings: Array.isArray(j.findings) ? j.findings : [], tags: j.tags && typeof j.tags === 'object' && !Array.isArray(j.tags) ? j.tags : {}, drawings: Array.isArray(j.drawings) ? j.drawings.map(String) : [], proposals: Array.isArray(j.proposals) ? j.proposals : null };
  if (j.error && !o.findings.length && !o.items.length && !(o.proposals && o.proposals.length)) throw new Error('AIからの返事：' + String(j.error));
  if (!o.items.length && !o.findings.length && !Object.keys(o.tags).length && !o.drawings.length && !o.proposals) throw new Error('items・findings が見つかりません');
  return o;
}
function buildRes(arr, tg) {
  const by = {}; for (const x of arr) if (x && x.id != null) by[String(x.id)] = x;
  return tg.map(t => { const x = by[t.id]; if (!x) return null; const item = x.item != null ? String(x.item) : t.item, std = x.std != null ? String(x.std) : t.std; const changed = item !== t.item || std !== t.std; const warn = changed && (toks(item) !== toks(t.item) || toks(std) !== toks(t.std)); return { kind: 'edit', lv: 'ed', src: 'ai', t, item, std, note: String(x.note || '').trim(), changed, warn, on: changed && !warn }; }).filter(r => r && (r.changed || r.note));
}
function buildAll(o, tg) {
  const tm = {}; for (const t of tg) tm[t.id] = t;
  const R = buildRes(o.items, tg);
  for (const f of o.findings) {
    if (!f) continue; const ids = (Array.isArray(f.ids) ? f.ids : f.id != null ? [f.id] : []).map(String).filter(id => tm[id]);
    const level = LV[f.level] ? f.level : '注意'; const fixes = [];
    for (const x of (Array.isArray(f.fix) ? f.fix : f.fix ? [f.fix] : [])) {
      const t = tm[String(x && x.id)]; if (!t) continue;
      const item = x.item != null ? String(x.item) : t.item, std = x.std != null ? String(x.std) : t.std;
      const adds = (Array.isArray(x.add) ? x.add : []).filter(a => a && String(a.item || '').trim()).map(a => ({ item: String(a.item), std: String(a.std || '') }));
      const del = x.delete === true || x.del === true;
      if (item === t.item && std === t.std && !adds.length && !del) continue;
      fixes.push(mkFix(t, item, std, { del, adds, warn: toks(item) !== toks(t.item) || toks(std) !== toks(t.std) }));
      if (!ids.includes(t.id)) ids.push(t.id);
    }
    const msg = String(f.msg || f.message || '').trim(); if (!msg && !fixes.length) continue;
    R.push({ kind: 'find', src: 'ai', level, lv: LV[level], type: String(f.type || '').trim(), ts: ids.map(id => tm[id]), msg, fixes });
  }
  const tags = {}; for (const c of CATS) { const v = o.tags[c]; tags[c] = (Array.isArray(v) ? v : []).map(String).filter(id => tm[id]).map(id => tm[id]); }
  return { R, tags, drawings: o.drawings };
}

/* ---- 画面 ---- */
function openAi(p) {
  const prev = S.ai || {};
  S.ai = { from: p ? key(p) : null, scope: p ? 'page' : (changedKeys().size ? 'changed' : 'all'), tab: prev.tab || 'auto', mode: prev.mode || 'content', useRef: prev.useRef !== false, refPick: prev.refPick || {}, filter: 'all', res: null, raw: '', sig: prev.sig || null };
  S.view = 'ai'; render(); scrollTo(0, 0);
}
function cachedR(A, name, sig, make) { if (A[name + 'Sig'] !== sig) { A[name] = make(); A[name + 'Sig'] = sig; A.filter = 'all'; } return A[name]; }
function renderAi() {
  setHeader(); $('#ttl').textContent = '文章・内容チェック';
  const A = S.ai; const tg = aiTargets(A.scope); A.targets = tg; const npg = aiPages(A.scope).length;
  const sc = (v, l, dis) => `<label class="opt${dis ? ' dis' : ''}"><input type="radio" name="sc" value="${v}"${A.scope === v ? ' checked' : ''}${dis ? ' disabled' : ''}> ${l}</label>`;
  const tab = (v, l) => `<button data-tab="${v}" aria-pressed="${A.tab === v}">${l}</button>`;
  let h = `<div class="ck"><h3><span class="stp">1</span>チェックする範囲</h3><div class="box">${sc('page', 'このページだけ' + (A.from && pageByKey(A.from) ? '（' + esc(S.cb.title(pageByKey(A.from))) + '）' : ''), !A.from)}${sc('changed', '今回変更したページ', !changedKeys().size)}${sc('all', '全ページ')}</div>
  <p class="meta" style="margin-top:8px">対象 ${npg}ページ・${tg.length}項目</p>
  <h3><span class="stp">2</span>チェックの方法</h3><div class="tabs" role="group">${tab('auto', '自動チェック')}${tab('norm', '表記の統一')}${tab('ai', 'AIチェック')}</div><div id="ckBody"></div></div>`;
  $('#main').innerHTML = h;
  for (const r of document.querySelectorAll('input[name=sc]')) r.onchange = () => { A.scope = r.value; A.res = null; renderAi(); };
  for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => { A.tab = b.dataset.tab; A.filter = 'all'; renderAi(); };
  if (A.tab === 'norm') renderNorm(tg); else if (A.tab === 'ai') renderAiTab(tg); else renderAuto(tg);
}

function renderNorm(tg) {
  const A = S.ai; const o = normOpt();
  const cbx = (k, l, d) => `<label class="opt"><input type="checkbox" data-o="${k}"${o[k] ? ' checked' : ''}> <span>${l}${d ? `<br><small class="meta">${d}</small>` : ''}</span></label>`;
  let h = `<p class="meta">AIを使わず、決まったルールで機械的に直します。数字・品番の中身は変えません。</p><div class="box">
  ${cbx('alnum', '全角の英数字を半角にする', '例：ＳＡ→SA、ＬＭ→LM、６→6')}
  ${cbx('kana', '半角カナを全角にする', '例：ｼﾑ→シム、ﾍﾟｲﾝﾄﾏｰｸ→ペイントマーク')}
  ${cbx('space', '行末の余分な空白と、前後の空行を消す')}
  ${cbx('q', '問いかけの最後の「？」を取る', '例：締めましたか？→締めましたか')}
  <label class="opt"><span style="flex:none">「ネジ／ねじ」を</span><select data-o="neji" style="min-height:44px;border:1.5px solid var(--line);border-radius:10px;padding:0 8px;background:var(--paper)"><option value=""${!o.neji ? ' selected' : ''}>そろえない</option><option value="ネジ"${o.neji === 'ネジ' ? ' selected' : ''}>「ネジ」にそろえる</option><option value="ねじ"${o.neji === 'ねじ' ? ' selected' : ''}>「ねじ」にそろえる</option></select></label>
  <label class="f" for="replTx" style="font-size:14px;color:var(--sub);font-weight:700;display:block;margin:6px 0 4px">言葉の置き換え（1行に1つ「前→後」）</label><textarea id="replTx" style="min-height:84px" placeholder="例：スキマ→隙間">${esc(o.repl)}</textarea><div class="row2"><button class="sm" id="replGo">置き換えを反映して見直す</button></div></div>`;
  h += `<div id="ckOut"></div>`;
  $('#ckBody').innerHTML = h;
  const save = n => { store.set('normOpt', JSON.stringify(n)); A.normSig = null; renderAi(); };
  for (const e of document.querySelectorAll('[data-o]')) e.onchange = () => { const n = normOpt(); n[e.dataset.o] = e.type === 'checkbox' ? e.checked : e.value; save(n); };
  $('#replGo').onclick = () => { const n = normOpt(); n.repl = $('#replTx').value; save(n); };
  const R = cachedR(A, 'normR', sigOf(tg) + JSON.stringify(o) + S.ops.length, () => normResults(tg, o));
  showResults(R, { empty: '直すところはありませんでした。', stay: true });
}

function renderAuto(tg) {
  const A = S.ai; const R0 = S.ref;
  let h = `<p class="meta">AIを使わず、すぐに見つけられる点を洗い出します（重複・単位の誤り・トルク値なし・空欄・あいまいな表現・1項目に2つの問い）。</p>
  <div class="box" style="padding:10px 12px"><b style="font-size:15px">他機種のチェックシートと比べる</b>
  ${R0 ? `<p class="meta" style="margin:4px 0 6px">比べる相手：<b style="color:var(--ink)">${esc(R0.label)}</b>（${esc(R0.name)}）</p>` : '<p class="meta" style="margin:4px 0 6px">L72・L73 など、別の機種のチェックシート（.xlsx）を選ぶと、同じページ同士で基準値の違いや、相手にしかない項目を探します。</p>'}
  <div class="row2"><button class="sm" id="refPick">${R0 ? '別のファイルにする' : '比べるファイルを選ぶ'}</button>${R0 ? '<button class="sm danger" id="refOff">比べるのをやめる</button>' : ''}</div><input type="file" id="refFile" accept=".xlsx,.xlsm" hidden>`;
  if (R0 && A.scope === 'page' && A.from && pageByKey(A.from)) {
    const p = pageByKey(A.from); const cur = pairOf(p);
    h += `<label class="f" for="refSel" style="font-size:14px;color:var(--sub);font-weight:700;display:block;margin:8px 0 4px">このページと比べる相手のページ</label><select id="refSel"><option value="">（比べない）</option>${refPages().map(x => `<option value="${esc(refKey(x))}"${x === cur ? ' selected' : ''}>${esc(R0.cb.pageNo(x) || '')}　${esc(R0.cb.title(x))}</option>`).join('')}</select>`;
  } else if (R0) {
    const ps = aiPages(A.scope); const n = ps.filter(p => pairOf(p)).length;
    h += `<p class="meta" style="margin:6px 0 0">ページ名で自動で組み合わせます：${n}/${ps.length}ページが見つかりました。組み合わせを変えるときは、ページを開いて「このページだけ」で選び直してください。</p>`;
  }
  h += `</div><div id="ckOut"></div>`;
  $('#ckBody').innerHTML = h;
  $('#refPick').onclick = () => $('#refFile').click();
  $('#refFile').onchange = e => e.target.files[0] && loadRef(e.target.files[0]);
  if ($('#refOff')) $('#refOff').onclick = () => { S.ref = null; S.refPick = {}; A.autoSig = null; renderAi(); };
  if ($('#refSel')) $('#refSel').onchange = e => { S.refPick = S.refPick || {}; S.refPick[A.from] = e.target.value; A.autoSig = null; renderAi(); };
  const sig = sigOf(tg) + '|' + (R0 ? R0.name : '') + JSON.stringify(S.refPick || {}) + S.ops.length;
  const R = cachedR(A, 'autoR', sig, () => [...autoFindings(tg), ...compareFindings(tg)].sort((a, b) => LV_ORDER[a.lv] - LV_ORDER[b.lv]));
  showResults(R, { empty: '自動チェックで見つかった点はありませんでした。', stay: true });
}
async function loadRef(f) {
  busy(true); await tick();
  try {
    const buf = await f.arrayBuffer(); const h = new Uint8Array(buf.slice(0, 2));
    if (!(h[0] === 0x50 && h[1] === 0x4B)) throw new Error('.xlsx 形式のファイルを選んでください');
    const bk = await XLS.Book.open(buf, JSZip); const cb = new XLS.CheckBook(bk);
    const dc = cb.docCell(); const nm = f.name.replace(/\.[^.]+$/, '');
    const lb = (/L\d{2,3}/i.exec(nm) || /L\d{2,3}/i.exec(dc ? dc.value : '') || [nm.slice(0, 12)])[0].toUpperCase();
    if (!cb.pages.filter(okPage).length) throw new Error('チェック項目のページが見つかりません');
    S.ref = { name: f.name, label: lb, cb }; S.refPick = {}; if (S.ai) S.ai.autoSig = null; toast(lb + ' と比べます');
  } catch (e) { console.error(e); toast('読み込めませんでした：' + e.message); }
  busy(false); if (S.view === 'tidy') renderTidy(); else renderAi();
}

function renderAiTab(tg) {
  const A = S.ai;
  const md = (v, t, s) => `<label><input type="radio" name="md" value="${v}"${A.mode === v ? ' checked' : ''}><b>${t}</b><small>${s}</small></label>`;
  const prm = curPrompt(tg); const long = prm.length > 45000;
  let h = `<p class="meta">社内で使っているAI（Claudeなど）に、コピーと貼り付けでチェックしてもらいます。ツール自体はネットにつながりません。会社のAI利用ルールの範囲で使ってください。</p>
  <div class="seg">${md('content', '内容チェック', '矛盾・重複・単位・基準なし・抜け・順序・分類')}${md('drawing', '図面と照査', '図面を添付して、番号・数値・ねじ・注記の抜けを照合')}${md('propose', '図面から項目を提案', '図面を添付して、シートにない確認項目を提案。入れる場所も選べる')}${md('text', '文章の見直し', '誤字・表記ゆれ・問いかけの形')}${md('both', '両方', '文章の直しと内容チェックを一度に')}</div>
  ${isDrawMode(A.mode) ? drawBox(tg) : ''}
  ${S.ref && A.mode !== 'text' && !isDrawMode(A.mode) ? `<label class="opt"><input type="checkbox" id="useRef"${A.useRef ? ' checked' : ''}> ${esc(S.ref.label)} の同じページも参考として送る（${byKeyCount(tg)}ページ）</label>` : ''}
  ${!S.ref && A.mode !== 'text' && !isDrawMode(A.mode) ? '<p class="meta">他機種と比べたいときは「自動チェック」で比べるファイルを選ぶと、AIにも参考として送れます。</p>' : ''}
  <h3><span class="stp">3</span>依頼文をコピーしてAIに送る${isDrawMode(A.mode) ? '（図面も添付）' : ''}</h3>
  ${long ? `<p class="err">依頼文が長いので（約${Math.round(prm.length / 1000)}千字）、AIの返事が途中で切れることがあります。範囲を「このページだけ」や「今回変更したページ」に絞るのがおすすめです。</p>` : ''}
  <div class="row2"><button class="pri" id="aiCopy"${tg.length ? '' : ' disabled'}>AIへの依頼文をコピー</button>${navigator.share ? `<button id="aiShare"${tg.length ? '' : ' disabled'}>ほかのアプリに送る</button>` : ''}</div>
  <details><summary class="meta">依頼文の中身を見る</summary><textarea id="aiPrompt" readonly>${esc(prm)}</textarea></details>
  <h3><span class="stp">4</span>AIの返事を全部コピーして貼り付け</h3><textarea id="aiRes" placeholder="ここにAIの返事を貼り付け">${esc(A.raw || '')}</textarea><div class="row2"><button id="aiLoad" class="pri">結果を読み込む</button></div><div id="aiMsg"></div><div id="ckOut"></div>`;
  $('#ckBody').innerHTML = h;
  for (const r of document.querySelectorAll('input[name=md]')) r.onchange = () => { A.mode = r.value; A.res = null; A.props = null; renderAi(); };
  if ($('#useRef')) $('#useRef').onchange = e => { A.useRef = e.target.checked; renderAi(); };
  if ($('#drawInfo')) $('#drawInfo').onchange = e => { A.drawInfo = e.target.value; renderAi(); };
  $('#aiCopy').onclick = async () => { const t = curPrompt(tg); A.sig = sigOf(tg); try { await navigator.clipboard.writeText(t); toast('コピーしました。AIに貼り付けて送ってください'); } catch (e) { const ta = $('#aiPrompt'); ta.closest('details').open = true; ta.select(); try { document.execCommand('copy'); toast('コピーしました'); } catch (e2) { toast('自動でコピーできません。下の欄を選んでコピーしてください'); } } };
  if ($('#aiShare')) $('#aiShare').onclick = async () => { const t = curPrompt(tg); A.sig = sigOf(tg); try { if (t.length > 20000 && navigator.canShare && navigator.canShare({ files: [new File([t], 'a.txt', { type: 'text/plain' })] })) await navigator.share({ title: 'チェックシートの確認依頼', text: 'このファイルの依頼文のとおりに確認して、JSONだけで返してください。', files: [new File([t], '確認依頼.txt', { type: 'text/plain' })] }); else await navigator.share({ title: 'チェックシートの確認依頼', text: t }); toast('送りました。AIの返事は下に貼り付けてください'); } catch (e) { if (e && e.name !== 'AbortError') toast('共有できませんでした。コピーを使ってください'); } };
  $('#aiLoad').onclick = () => {
    A.raw = $('#aiRes').value;
    if (A.sig && A.sig !== sigOf(tg)) { $('#aiMsg').innerHTML = '<p class="err">依頼文をコピーしたあとに、範囲かシートの中身が変わっています。もう一度「AIへの依頼文をコピー」からやり直してください。</p>'; return; }
    try { const o = parseAi(A.raw);
      if (A.mode === 'propose') { if (!o.proposals) throw new Error('proposals が見つかりません（「図面から項目を提案」の依頼文で頼んだ返事か確認してください）'); A.props = buildProps(o.proposals, tg); A.drawings = o.drawings; A.res = null; A.miss = []; A.resSig = sigOf(tg); renderAi(); return; }
      A.props = null; const b = buildAll(o, tg); const got = new Set(o.items.filter(x => x && x.id != null).map(x => String(x.id))); A.miss = A.mode === 'text' || A.mode === 'both' ? tg.filter(t => !got.has(t.id)) : []; A.res = b.R.sort((x, y) => LV_ORDER[x.lv] - LV_ORDER[y.lv]); A.tags = b.tags; A.drawings = b.drawings; A.resSig = sigOf(tg); A.filter = 'all'; renderAi(); }
    catch (e) { $('#aiMsg').innerHTML = /^AIからの返事/.test(e.message) ? `<p class="err">${esc(e.message)}。図面を添付してから、もう一度依頼してください。</p>` : `<p class="err">読み込めませんでした：${esc(e.message)}。AIの返事を最初から最後まで全部貼り付けてください。</p>`; }
  };
  if ((A.res || A.props) && A.resSig !== sigOf(tg)) { A.res = null; A.props = null; $('#aiMsg').innerHTML = '<p class="err">シートが変わったため、前の結果は消しました。必要ならもう一度依頼してください。</p>'; }
  // 「全項目を返して」と頼んでいるのに返ってこなかった項目は、黙って捨てずに知らせる
  if (A.res && A.miss && A.miss.length) { const by = byKey(A.miss); $('#aiMsg').innerHTML = `<p class="err"><b>AIの返事に ${A.miss.length}件の項目がありませんでした</b>（対象 ${tg.length}件中）。返事が途中で切れた可能性があります。この項目はチェックされていません。<br>${[...by.values()].slice(0, 8).map(ts => `${esc(ts[0].page)} No.${ts.map(t => esc(t.no || '-')).join(',')}`).join('<br>')}${by.size > 8 ? `<br>ほか${by.size - 8}ページ` : ''}<br>${A.scope === 'page' ? 'もう一度依頼してください。' : '範囲を「このページだけ」などに絞って、もう一度依頼してください。'}</p>`; }
  if (A.props && A.mode === 'propose') showProps(A.props, tg);
  if (A.res) showResults(A.res, { empty: A.mode === 'drawing' ? '図面と食い違う点・抜けは見つかりませんでした。' : '直すところ・気になる点はありませんでした。', tags: A.tags, drawings: A.drawings });
}
function drawNos(tg) {
  const set = new Map();
  for (const t of tg) for (const m of (t.item + '\n' + t.std).normalize('NFKC').matchAll(/\b([A-Z]{1,3}\d{1,3}-[0-9A-Z]{3,6}-\d{1,3}|PL\s*:?\s*\d{4,6}|GTI-\d{4,7})\b/g)) { const k = m[1].replace(/\s+/g, ''); if (!set.has(k)) set.set(k, []); set.get(k).push(t.no || '-'); }
  return [...set];
}
function drawBox(tg) {
  const A = S.ai; const ns = drawNos(tg);
  return `<div class="box" style="padding:10px 12px;margin-top:10px"><b style="font-size:15px">図面の用意</b>
  <ol class="meta" style="margin:6px 0;padding-left:20px"><li>このページに関係する図面（PDF・写真）を用意します。写真は図面全体と、細かい注記の拡大を撮ると読み取りやすくなります。</li><li>下の「依頼文をコピー」を押し、AIの画面に<b>図面を添付してから</b>依頼文を貼り付けて送ります。</li><li>範囲は「このページだけ」がおすすめです（図面1〜3枚に対して1ページ）。</li></ol>
  ${ns.length ? `<p class="meta" style="margin:6px 0 2px"><b>このページに出てくる図面番号</b>（この図面を添付すると確実です）</p><p style="margin:0 0 6px;font-size:15px">${ns.map(([k, v]) => `<span class="badge ty" style="margin:2px 4px 2px 0">${esc(k)}</span><small class="meta">No.${esc([...new Set(v)].join(','))}</small>`).join('　')}</p>` : ''}
  <label for="drawInfo" style="font-size:14px;color:var(--sub);font-weight:700;display:block;margin:8px 0 4px">図面についてのメモ（任意）</label><textarea id="drawInfo" style="min-height:64px" placeholder="例：組立図 L00-00000-00 Rev.C と配管図を添付。風船番号は組立図のもの">${esc(A.drawInfo || '')}</textarea></div>`;
}
const byKeyCount = tg => { let n = 0; for (const k of byKey(tg).keys()) { const p = pageByKey(k); if (p && pairOf(p)) n++; } return n; };

/* ---- 結果の表示と反映（3つのタブ共通） ---- */
function tgtHtml(ts) {
  if (!ts.length) return '';
  if (ts.length > 4) return `<div class="tgt"><b>${esc(ts[0].page)}</b>　No.${ts.map(t => esc(t.no || '-')).join(', ')}</div>`;
  return ts.map(t => `<div class="tgt"><small>${esc(tLabel(t))}</small><br>${esc(t.item)}${t.std ? `<br><small>基準：${esc(short(t.std, 80))}</small>` : ''}</div>`).join('');
}
function diffBlock(t, item, std) {
  let h = '';
  if (item !== t.item) h += `<div class="lbl">チェック項目</div><div class="df2">${diffHtml(t.item, item)}</div>`;
  if (std !== t.std) h += `<div class="lbl">基準値／測定具</div><div class="df2">${diffHtml(t.std, std)}</div>`;
  return h;
}
const hasBl = x => String(x || '').includes(BL) || String(x || '').includes('□');
function fixHtml(r, k, fi) {
  const f = r.fixes[fi]; const t = f.t; const id = `${k}:${fi}`;
  const blank = hasBl(f.item) || hasBl(f.std) || f.adds.some(a => hasBl(a.item) || hasBl(a.std));
  let h = `<div class="fixc${f.on ? ' on' : ''}"><label class="fl"><input type="checkbox" data-fx="${id}"${f.on ? ' checked' : ''}><span>この案を使う<small>${esc(tLabel(t))}</small></span></label>`;
  if (f.del) h += `<div class="df2 delx">この項目を削除する<br><del>${esc(t.item)}</del></div>`;
  else {
    h += diffBlock(t, f.item, f.std) || '<div class="meta" style="margin:6px 0 0">（文言はそのまま）</div>';
    for (const a of f.adds) h += `<div class="lbl">下に項目を追加</div><div class="df2"><ins>${esc(a.item)}</ins>${a.std ? `<br><small>基準：<ins>${esc(a.std)}</ins></small>` : ''}</div>`;
  }
  const tags = [];
  if (blank) tags.push('<span class="wtag">□□ を埋めてから使ってください</span>');
  if (f.guess) tags.push('<span class="gtag">推測の案です</span>');
  if (f.warn) tags.push('<span class="wtag">数字が変わります・根拠を確認</span>');
  if (tags.length) h += `<div class="ftags">${tags.join('')}</div>`;
  if (!f.del) h += `<div class="acts"><button class="sm" data-ed="${id}">✎ 文言を直す</button></div>`;
  return h + '</div>';
}
async function editFix(f) {
  let body = fld('チェック項目', 'item', f.item) + fld('基準値／測定具', 'std', f.std);
  f.adds.forEach((a, i) => { body += `<div class="rev">${fld(`追加する項目 ${i + 1}`, 'ai' + i, a.item)}${fld('その基準値／測定具', 'as' + i, a.std)}</div>`; });
  body += `<p class="meta">「□□」は値や測定具を入れる所です。元：${esc(short(f.t.item, 60))}</p>`;
  const r = await modal({ title: '案の文言を直す', body, buttons: [{ label: '元の文に戻す', value: 'reset' }, '|', { label: 'やめる', value: null }, { label: 'この文言で使う', value: 'ok', cls: 'pri' }] });
  if (r.v === 'reset') { f.item = f.t.item; f.std = f.t.std; f.adds = []; f.on = false; return true; }
  if (r.v !== 'ok') return false;
  f.item = r.data.item; f.std = r.data.std; f.adds = f.adds.map((a, i) => ({ item: r.data['ai' + i] || '', std: r.data['as' + i] || '' })).filter(a => a.item.trim());
  f.warn = toks(f.item) !== toks(f.t.item) || toks(f.std) !== toks(f.t.std); f.on = true; return true;
}
function selCount(R) { let n = 0; for (const r of R) { if (r.kind === 'edit' && r.on) n++; if (r.fixes) n += r.fixes.filter(f => f.on).length; } return n; }
function showResults(R, opt) {
  const A = S.ai; const out = $('#ckOut'); if (!out) return;
  const cnt = { hi: 0, md: 0, lo: 0, ed: 0, ref: 0 }; for (const r of R) { cnt[r.lv]++; if (/他機種/.test(r.type || '')) cnt.ref++; }
  const f = A.filter || 'all';
  const show = r => f === 'all' || (f === 'ref' ? /他機種/.test(r.type || '') : r.lv === f);
  let h = `<h3><span class="stp">✓</span>結果</h3>`;
  if (opt.drawings && opt.drawings.length) h += `<div class="box" style="padding:8px 12px;margin-bottom:8px"><b style="font-size:14px">AIが読み取った図面</b><br><span class="meta">${opt.drawings.map(esc).join('／')}</span></div>`;
  if (!R.length) { out.innerHTML = h + `<p class="meta">${opt.empty}</p>` + (opt.tags ? tagsHtml(opt.tags) : ''); return; }
  h += `<div class="sum">${cnt.hi ? `<div class="hi">要確認<b>${cnt.hi}</b></div>` : ''}${cnt.md ? `<div class="md">注意<b>${cnt.md}</b></div>` : ''}${cnt.lo ? `<div class="lo">提案<b>${cnt.lo}</b></div>` : ''}${cnt.ed ? `<div class="ed">文言の修正<b>${cnt.ed}</b></div>` : ''}</div>`;
  const chip = (v, l, n) => n || v === 'all' ? `<button data-fl="${v}" aria-pressed="${f === v}">${l}${v === 'all' ? '' : ` ${n}`}</button>` : '';
  h += `<div class="chips" role="group" aria-label="絞り込み">${chip('all', 'すべて', R.length)}${chip('hi', '要確認', cnt.hi)}${chip('md', '注意', cnt.md)}${chip('lo', '提案', cnt.lo)}${chip('ed', '文言の修正', cnt.ed)}${chip('ref', '他機種', cnt.ref)}</div>`;
  if (opt.tags) h += tagsHtml(opt.tags);
  R.forEach((r, k) => {
    if (!show(r)) return;
    if (r.kind === 'edit') {
      h += `<div class="res ed${r.warn ? ' hi' : ''}"><label class="h">${r.changed ? `<input type="checkbox" data-k="${k}"${r.on ? ' checked' : ''}>` : ''}<span class="badge ed">文言</span><span>${esc(tLabel(r.t))}</span>${r.warn ? '<span class="wtag">⚠ 数字・品番が変わっています 要確認</span>' : ''}</label>`;
      h += r.changed ? diffBlock(r.t, r.item, r.std) : `<div class="df2">${esc(r.t.item)}</div>`;
      if (r.note) h += `<div class="note">AIの指摘：${esc(r.note)}</div>`;
      h += `<div class="acts">${r.changed ? `<button class="sm" data-ede="${k}">✎ 文言を直す</button>` : ''}<button class="sm" data-open="${k}">ページを開く</button></div></div>`;
      return;
    }
    h += `<div class="res ${r.lv}"><div class="h"><span class="badge ${r.lv}">${esc(r.level)}</span>${r.type ? `<span class="badge ty">${esc(r.type)}</span>` : ''}<span>${esc(r.ts[0] ? r.ts[0].page : r.page || '')}</span><span class="badge src">${r.src === 'ai' ? 'AI' : 'ツール'}</span></div>`;
    h += `<div class="msg">${esc(r.msg)}</div>`;
    const fixedIds = new Set(r.fixes.map(x => x.t.id));
    const others = r.ts.filter(t => !fixedIds.has(t.id));
    if (r.fixes.length < 2 || r.fixes.length !== r.ts.length) h += tgtHtml(r.fixes.length ? others : r.ts);
    if (r.ref) h += `<div class="tgt" style="background:var(--lo-bg)"><small>${esc(S.ref ? S.ref.label : '他機種')} No.${esc(r.ref.no || '-')}</small><br>${esc(r.ref.item)}${r.ref.std ? `<br><small>基準：${esc(r.ref.std)}</small>` : ''}</div>`;
    if (r.fixes.length) {
      const many = r.fixes.length > 3;
      h += `<div class="sug"><div class="sugh">💡 こちらの文言はいかがですか？${many ? `<small>（${r.fixes.length}件）</small>` : ''}</div>`;
      const body = r.fixes.map((_, fi) => fixHtml(r, k, fi)).join('');
      h += many ? `<details${A.openSug === k ? ' open' : ''} data-sug="${k}"><summary class="meta">案を見る（${r.fixes.length}件）・まとめて選べます</summary><div class="row2"><button class="sm" data-fall="${k}">この${r.fixes.length}件をすべて選ぶ</button></div>${body}</details>` : body;
      h += '</div>';
    }
    if (r.adds) h += `<details class="addl"${A.openAdd === r.pkey ? ' open' : ''}><summary class="meta">項目を見る・追加する（${r.adds.length}件）</summary>${r.adds.map((x, j) => `<div class="tgt" style="background:var(--lo-bg)"><small>${esc(S.ref ? S.ref.label : '他機種')} No.${esc(x.no || '-')}</small><br>${esc(x.item)}${x.std ? `<br><small>基準：${esc(short(x.std, 80))}</small>` : ''}<div class="acts">${x.done ? '<span class="badge ed">追加しました</span>' : `<button class="sm" data-add="${k}:${j}">このページの最後に追加</button>`}</div></div>`).join('')}</details>`;
    h += `<div class="acts">${r.ts[0] || r.pkey ? `<button class="sm" data-open="${k}">ページを開く</button>` : ''}</div></div>`;
  });
  const sel = selCount(R); const can = R.some(r => r.kind === 'edit' ? r.changed : r.fixes && r.fixes.length);
  const hasEd = R.some(r => r.kind === 'edit' && r.changed);
  if (can) h += `<div class="stick"><div class="row2" style="margin:0;flex-wrap:nowrap">${hasEd ? '<button class="sm" id="ckAll">全部選ぶ</button>' : ''}<button class="sm" id="ckNone">外す</button><button class="pri" id="ckApply" style="flex:1 1 auto;min-height:44px">選んだ ${sel} 件を反映</button></div></div>`;
  out.innerHTML = h;
  const upd = () => { const b = $('#ckApply'); if (b) b.textContent = `選んだ ${selCount(R)} 件を反映`; };
  const fxOf = id => { const [a, b] = id.split(':').map(Number); return R[a].fixes[b]; };
  for (const b of out.querySelectorAll('[data-fl]')) b.onclick = () => { A.filter = b.dataset.fl; renderAi(); };
  for (const c of out.querySelectorAll('input[data-k]')) c.onchange = () => { R[+c.dataset.k].on = c.checked; upd(); };
  for (const c of out.querySelectorAll('input[data-fx]')) c.onchange = () => { const x = fxOf(c.dataset.fx); x.on = c.checked; c.closest('.fixc').classList.toggle('on', c.checked); upd(); };
  for (const d of out.querySelectorAll('details[data-sug]')) d.ontoggle = () => { if (d.open) A.openSug = +d.dataset.sug; };
  for (const b of out.querySelectorAll('[data-fall]')) b.onclick = () => { const r = R[+b.dataset.fall]; const on = !r.fixes.every(x => x.on); r.fixes.forEach(x => x.on = on); A.openSug = +b.dataset.fall; showResults(R, opt); };
  for (const b of out.querySelectorAll('[data-ed]')) b.onclick = async () => { const x = fxOf(b.dataset.ed); A.openSug = +b.dataset.ed.split(':')[0]; if (await editFix(x)) showResults(R, opt); };
  for (const b of out.querySelectorAll('[data-ede]')) b.onclick = async () => { const r = R[+b.dataset.ede]; const fx = { t: r.t, item: r.item, std: r.std, adds: [] }; if (await editFix(fx)) { r.item = fx.item; r.std = fx.std; r.on = fx.on; r.changed = r.item !== r.t.item || r.std !== r.t.std; r.warn = fx.warn; showResults(R, opt); } };
  for (const b of out.querySelectorAll('[data-open]')) b.onclick = () => { const r = R[+b.dataset.open]; const t = r.kind === 'edit' ? r.t : (r.fixes && r.fixes[0] ? r.fixes[0].t : r.ts[0]); S.backTo = 'ai'; S.pageKey = t ? t.key : r.pkey; S.flash = t ? t.i : null; S.view = 'page'; S.mode = 'items'; render(); };
  for (const b of out.querySelectorAll('[data-add]')) b.onclick = async () => {
    const [ri, j] = b.dataset.add.split(':').map(Number); const x = R[ri].adds[j]; const p = pageByKey(x.key); if (!p) return;
    if (!(await ask('項目を追加', `「${S.cb.title(p)}」の最後に「${short(x.item, 50)}」を追加します。追加した項目は一覧画面でも直せます。`, '追加する'))) return;
    const d = { item: x.item }; if (p.cols.std) d.std = x.std;
    A.openAdd = x.key; await run({ t: 'add', key: key(p), i: p.items.length - 1, d }, { kind: '追加' }); toast('追加しました');
  };
  if (!can) return;
  if ($('#ckAll')) $('#ckAll').onclick = () => { R.forEach(r => { if (r.kind === 'edit') r.on = r.changed && !r.warn; }); showResults(R, opt); };
  $('#ckNone').onclick = () => { R.forEach(r => { r.on = false; (r.fixes || []).forEach(x => x.on = false); }); showResults(R, opt); };
  $('#ckApply').onclick = async () => {
    const m = new Map(); const struct = []; let bad = null;
    for (const r of R) if (r.on && r.kind === 'edit' && r.changed && (hasBl(r.item) || hasBl(r.std))) { await modal({ title: '□□ が残っています', body: `<p>${esc(tLabel(r.t))} の文言に「□□」が残っています。「✎ 文言を直す」で埋めてから反映してください。</p>`, buttons: ['|', { label: 'わかった', cls: 'pri' }] }); return; }
    for (const r of R) if (r.on && r.kind === 'edit' && r.changed) m.set(r.t.key + '#' + r.t.i, { t: r.t, d: { item: r.item, std: r.std }, kind: '文言修正' });
    for (const r of R) for (const x of r.fixes || []) {
      if (!x.on) continue; const k = x.t.key + '#' + x.t.i;
      if (!x.del && (hasBl(x.item) || hasBl(x.std) || x.adds.some(a => hasBl(a.item) || hasBl(a.std)))) { bad = bad || x; continue; }
      if (x.del) { struct.push({ t: x.t, del: true }); m.delete(k); continue; }
      if (x.item !== x.t.item || x.std !== x.t.std) m.set(k, { t: x.t, d: { item: x.item, std: x.std }, kind: '変更' });
      if (x.adds.length) struct.push({ t: x.t, adds: x.adds });
    }
    if (bad) { await modal({ title: '□□ が残っています', body: `<p>${esc(tLabel(bad.t))} の案に「□□」が残っています。「✎ 文言を直す」で値や測定具を入れてから反映してください。</p>`, buttons: ['|', { label: 'わかった', cls: 'pri' }] }); return; }
    if (!m.size && !struct.length) { toast('反映する案にチェックを入れてください'); return; }
    const dels = struct.filter(x => x.del).map(x => x.t.key + '#' + x.t.i);
    const edits = [...m.values()].filter(x => !dels.includes(x.t.key + '#' + x.t.i)).map(x => ({ key: x.t.key, i: x.t.i, d: x.d, kind: x.kind, title: x.t.page, label: x.t.label }));
    const fromAi = A.tab === 'ai';
    await runBatch(edits, struct);
    toast((edits.length + struct.length) + '件を反映しました');
    if (fromAi) { A.res = null; A.raw = ''; A.sig = null; if (A.from && pageByKey(A.from)) { S.view = 'page'; S.pageKey = A.from; } else S.view = 'home'; render(); }
  };
}
// 文言の書き換え → 行の追加・削除（下の行から順に。上のページの位置がずれないように）
async function runBatch(edits, struct) {
  busy(true); await tick();
  try {
    if (edits.length) { const op = { t: 'ai', edits, info: { kind: '文言修正' } }; apply(op, false); S.ops.push(op); }
    const rowOf = x => { const p = pageByKey(x.t.key); return p && p.items[x.t.i] ? p.items[x.t.i].r1 : 0; };
    const list = struct.map(x => ({ ...x, sheet: x.t.key.slice(0, x.t.key.lastIndexOf('#')), r: rowOf(x) })).sort((a, b) => a.sheet < b.sheet ? -1 : a.sheet > b.sheet ? 1 : b.r - a.r);
    for (const x of list) {
      const p = pageByKey(x.t.key); if (!p) continue;
      if (x.del) { const op = { t: 'del', key: key(p), i: x.t.i, info: { kind: '削除', title: S.cb.title(p), label: label(p), toc: p.toc, example: p.example } }; apply(op, false); S.ops.push(op); continue; }
      for (let j = x.adds.length - 1; j >= 0; j--) { const p2 = pageByKey(x.t.key); const d = { item: x.adds[j].item }; if (p2.cols.std) d.std = x.adds[j].std; const op = { t: 'add', key: key(p2), i: x.t.i, d, info: { kind: '追加', title: S.cb.title(p2), label: label(p2), toc: p2.toc, example: p2.example } }; apply(op, false); S.ops.push(op); }
    }
  } catch (e) { console.error(e); toast('うまくできませんでした：' + e.message); try { await rebuild(); } catch (e2) { console.error(e2); } }
  persistOps(); busy(false); render();
}
function tagsHtml(tags) {
  const n = CATS.reduce((s, c) => s + (tags[c] || []).length, 0); if (!n) return '';
  const fmt = ts => { const m = new Map(); for (const t of ts) { if (!m.has(t.page)) m.set(t.page, []); m.get(t.page).push(t.no || '-'); } return [...m].map(([p, ns]) => `${esc(p)} No.${ns.map(esc).join(',')}`).join('　'); };
  return `<details class="box" style="margin:8px 0"><summary><b>項目の分類（安全・重要工程・品質・記録）</b></summary>${CATS.map(c => (tags[c] || []).length ? `<p class="tagl"><b>${c}</b> ${tags[c].length}件<br><small class="meta">${fmt(tags[c])}</small></p>` : '').join('')}</details>`;
}
/* ---- 図面から項目を提案（新しい項目と、入れる場所） ---- */
function isDrawMode(m) { return m === 'drawing' || m === 'propose'; }
function propPages(tg) { const ks = [...byKey(tg).keys()]; return ks.map((k, n) => ({ pid: 'P' + (n + 1), key: k })); }
function proposePrompt(tg) {
  const pg = propPages(tg); const pidOf = {}; for (const x of pg) pidOf[x.key] = x.pid;
  const pages = pg.map(x => { const p = pageByKey(x.key); return `${x.pid}：${p ? S.cb.title(p) : ''}${p ? `（${label(p)}）` : ''}`; }).join('\n');
  const data = JSON.stringify(tg.map(x => ({ id: x.id, page: pidOf[x.key], no: x.no, item: x.item, std: x.std })), null, 0).replace(/},{/g, '},\n{');
  return `あなたは工作機械の組立職場で、図面をもとに「組立チェックシート」に足すべき確認項目を提案する担当です。
この依頼文と一緒に添付した図面（組立図・部品図・配管図・電気図など）と、下の【ページ】【今ある項目】を見て、図面の指示のうち今のチェックシートで確認していないものを、新しいチェック項目として提案してください。あわせて、その項目を入れる場所も決めてください。

【提案する確認の例】
- 注記・NOTE の指示（締付トルク、接着剤・グリス・シール剤の塗布、向き・基準側の指定、すき間・寸法、「〜に寄せて固定」「〜でズレの無いよう」など）
- 基準項目・基準値・測定方法の表、重要マーク、調整値
- 取り違えやすい部品（仕様違い A01／A02 など）の確認
- 配線・配管・スイッチ・キー類の取付と動作の確認

【守ること】
- 図面から読み取れたことだけを根拠にする。推測で作業や数値を足さない。図面から読めない数値・測定具は「□□」と書く。
- 今ある項目ですでに確認できているものは提案しない（言い方が違うだけのものも出さない）。
- 1項目に問いは1つ。item は「〜しましたか」「〜になっていますか」の問いかけにする。std は基準値／測定具／確認方法（例：「トルクレンチ\\n6N·m」「目視」）で、今ある項目の書き方に合わせる。
- basis は60字以内で、図面上の根拠（枚図・注記番号・風船番号・寸法など）を入れる。
- 入れる場所：page に【ページ】の記号（P1 など）、after に「この項目の下に入れる」という【今ある項目】の id を入れる。ページの先頭なら "top"、最後なら "end"。作業の順番として自然な所、関係の深い項目のすぐ下を選ぶ。合うページがなければ、いちばん近いページの "end"。
- level は「要確認」（入れないと品質・安全に影響しそう）／「提案」（あると良い）のどちらか。
- 多くても20件まで。大事なものから順に並べる。
- 図面が添付されていない・読めない場合は、proposals を空にして "error" に理由を書く。

【出力】JSONだけを返してください（説明文やコードブロックは不要）。
{"drawings":["読み取った図面番号と図面名"],"proposals":[{"page":"P1","after":"8","level":"要確認","item":"ドアのUナット（M6）は規定トルクで締め付けましたか","std":"トルクレンチ\\n6N·m","basis":"6/8枚図 NOTE05 Uナット締付トルク 6Nm（M6）"},{"page":"P1","after":"end","level":"提案","item":"ネームプレートは両面テープで取り付けましたか","std":"目視","basis":"4/8枚図 109 両面テープにて取付"}]}
${S.ai && S.ai.drawInfo && S.ai.drawInfo.trim() ? `\n【図面について（作業者からのメモ）】\n${S.ai.drawInfo.trim()}\n` : ''}
【ページ】
${pages}

【今ある項目】
${data}`;
}
function buildProps(arr, tg) {
  const tm = {}; for (const t of tg) tm[t.id] = t;
  const pg = propPages(tg); const keyOf = {}; for (const x of pg) keyOf[x.pid] = x.key;
  const out = [];
  for (const x of arr) {
    if (!x || !String(x.item || '').trim()) continue;
    const aft = String(x.after == null ? 'end' : x.after).trim(); const t = tm[aft];
    let k = t ? t.key : keyOf[String(x.page || '').trim()] || (pg[0] && pg[0].key); const p = pageByKey(k); if (!p) continue;
    const i = t ? t.i : /^(top|先頭|0)$/i.test(aft) ? -1 : p.items.length - 1;
    const level = x.level === '要確認' ? '要確認' : '提案';
    out.push({ item: String(x.item).trim(), std: String(x.std || '').trim(), basis: String(x.basis || x.msg || x.reason || '').trim(), level, lv: LV[level], key: k, i, ai: { key: k, i }, on: false });
  }
  return out;
}
// 入れる場所の選択肢（-1 はページの先頭）
function posOpts(p, sel) {
  const cb = S.cb; let h = `<option value="-1"${sel === -1 ? ' selected' : ''}>いちばん上</option>`; let title = '';
  p.items.forEach((it, i) => {
    const o = cb.readItem(p, it);
    if (it.sec === 'title') { title = o.item; return; }
    const last = i === p.items.length - 1;
    const l = it.sec === 'hdr' ? `大項目「${short(title, 14)}」の先頭` : `No.${o.no || '-'}「${short(o.item, 16)}」の下${last ? '（最後）' : ''}`;
    h += `<option value="${i}"${sel === i ? ' selected' : ''}>${esc(l)}</option>`;
  });
  return h;
}
function propNear(x) { // 入れる先のページに似た項目があるか
  const p = pageByKey(x.key); if (!p) return null; const a = key2(x.item); if (a.length < 4) return null; let best = null, bs = 0;
  for (const it of p.items) { if (it.sec) continue; const o = S.cb.readItem(p, it); const s = dice(a, key2(o.item)); if (s > bs) { bs = s; best = o; } }
  return bs >= 0.6 ? best : null;
}
function showProps(P, tg) {
  const A = S.ai; const out = $('#ckOut'); if (!out) return;
  let h = `<h3><span class="stp">✓</span>結果：追加する項目の案</h3>`;
  if (A.drawings && A.drawings.length) h += `<div class="box" style="padding:8px 12px;margin-bottom:8px"><b style="font-size:14px">AIが読み取った図面</b><br><span class="meta">${A.drawings.map(esc).join('／')}</span></div>`;
  if (!P.length) { out.innerHTML = h + '<p class="meta">追加した方がよい項目は見つかりませんでした。</p>'; return; }
  const nHi = P.filter(x => x.lv === 'hi').length;
  h += `<div class="sum">${nHi ? `<div class="hi">要確認<b>${nHi}</b></div>` : ''}${P.length - nHi ? `<div class="lo">提案<b>${P.length - nHi}</b></div>` : ''}</div>`;
  h += `<p class="meta">使う案にチェックを入れて、入れるページと場所を選んでください。場所はAIのおすすめが最初に選ばれています。</p>`;
  const pages = S.cb.pages.filter(okPage);
  P.forEach((x, k) => {
    const p = pageByKey(x.key); const near = propNear(x);
    const blank = hasBl(x.item) || hasBl(x.std);
    const moved = x.key !== x.ai.key || x.i !== x.ai.i;
    h += `<div class="res ${x.lv}${x.on ? ' on' : ''}"><label class="h"><input type="checkbox" data-pp="${k}"${x.on ? ' checked' : ''}><span class="badge ${x.lv}">${esc(x.level)}</span><span class="badge ty">新しい項目</span><span class="badge src">AI</span></label>`;
    h += `<div class="df2"><ins>${esc(x.item)}</ins>${x.std ? `<br><small>基準：<ins>${esc(x.std)}</ins></small>` : ''}</div>`;
    if (x.basis) h += `<div class="msg">図面の根拠：${esc(x.basis)}</div>`;
    h += `<label class="f" for="pp_pg${k}" style="font-size:14px;color:var(--sub);font-weight:700;display:block;margin:8px 0 4px">入れるページ</label><select id="pp_pg${k}" data-ppg="${k}">${pages.map(q => `<option value="${esc(key(q))}"${key(q) === x.key ? ' selected' : ''}>${esc(S.cb.pageNo(q) || '')}　${esc(S.cb.title(q))}</option>`).join('')}</select>`;
    h += `<label class="f" for="pp_ps${k}" style="font-size:14px;color:var(--sub);font-weight:700;display:block;margin:8px 0 4px">入れる場所</label><select id="pp_ps${k}" data-pps="${k}">${p ? posOpts(p, x.i) : ''}</select>`;
    const tags = [];
    if (moved) tags.push('<span class="gtag">場所をAIの案から変えました</span>');
    if (near) tags.push(`<span class="wtag">似た項目があります：No.${esc(near.no || '-')}「${esc(short(near.item, 20))}」</span>`);
    if (blank) tags.push('<span class="wtag">□□ を埋めてから使ってください</span>');
    if (tags.length) h += `<div class="ftags">${tags.join('')}</div>`;
    h += `<div class="acts"><button class="sm" data-ppe="${k}">✎ 文言を直す</button>${moved ? `<button class="sm" data-ppr="${k}">AIの場所に戻す</button>` : ''}</div></div>`;
  });
  const sel = P.filter(x => x.on).length;
  h += `<div class="stick"><div class="row2" style="margin:0;flex-wrap:nowrap"><button class="sm" id="ppAll">全部選ぶ</button><button class="sm" id="ppNone">外す</button><button class="pri" id="ppApply" style="flex:1 1 auto;min-height:44px">選んだ ${sel} 件を追加</button></div></div>`;
  out.innerHTML = h;
  const again = () => showProps(P, tg);
  for (const c of out.querySelectorAll('input[data-pp]')) c.onchange = () => { P[+c.dataset.pp].on = c.checked; c.closest('.res').classList.toggle('on', c.checked); $('#ppApply').textContent = `選んだ ${P.filter(x => x.on).length} 件を追加`; };
  for (const e of out.querySelectorAll('[data-ppg]')) e.onchange = () => { const x = P[+e.dataset.ppg]; x.key = e.value; const p = pageByKey(x.key); x.i = x.key === x.ai.key ? x.ai.i : (p ? p.items.length - 1 : -1); x.on = true; again(); };
  for (const e of out.querySelectorAll('[data-pps]')) e.onchange = () => { const x = P[+e.dataset.pps]; x.i = +e.value; x.on = true; again(); };
  for (const b of out.querySelectorAll('[data-ppr]')) b.onclick = () => { const x = P[+b.dataset.ppr]; x.key = x.ai.key; x.i = x.ai.i; again(); };
  for (const b of out.querySelectorAll('[data-ppe]')) b.onclick = async () => {
    const x = P[+b.dataset.ppe];
    const r = await modal({ title: '追加する項目の文言', body: fld('チェック項目', 'item', x.item) + fld('基準値／測定具', 'std', x.std) + '<p class="meta">「□□」は値や測定具を入れる所です。図面で確かめて入れてください。</p>', buttons: ['|', { label: 'やめる', value: null }, { label: 'この文言で使う', value: 'ok', cls: 'pri' }] });
    if (r.v !== 'ok') return; if (!String(r.data.item || '').trim()) { toast('チェック項目が空です'); return; }
    x.item = r.data.item.trim(); x.std = (r.data.std || '').trim(); x.on = true; again();
  };
  $('#ppAll').onclick = () => { P.forEach(x => x.on = true); again(); };
  $('#ppNone').onclick = () => { P.forEach(x => x.on = false); again(); };
  $('#ppApply').onclick = async () => {
    const L = P.map((x, n) => ({ ...x, n })).filter(x => x.on);
    if (!L.length) { toast('追加する案にチェックを入れてください'); return; }
    const bad = L.find(x => hasBl(x.item) || hasBl(x.std));
    if (bad) { await modal({ title: '□□ が残っています', body: `<p>「${esc(short(bad.item, 40))}」に「□□」が残っています。「✎ 文言を直す」で値や測定具を入れてから追加してください。</p>`, buttons: ['|', { label: 'わかった', cls: 'pri' }] }); return; }
    if (A.sig && A.resSig !== sigOf(tg)) { toast('シートが変わっています。もう一度依頼してください'); return; }
    const where = x => { const p = pageByKey(x.key); if (!p) return ''; const o = x.i >= 0 && p.items[x.i] ? S.cb.readItem(p, p.items[x.i]) : null; return `${S.cb.title(p)}　${x.i < 0 ? 'いちばん上' : p.items[x.i].sec === 'hdr' ? '大項目の先頭' : `No.${o.no || '-'}の下`}`; };
    const body = `<p>${L.length}件の項目を追加します。追加した項目は、ページの画面で直したり動かしたりできます。</p><div class="box" style="padding:8px 12px">${L.map(x => `<p style="margin:4px 0"><small class="meta">${esc(where(x))}</small><br>${esc(short(x.item, 50))}</p>`).join('')}</div>`;
    const r = await modal({ title: '項目を追加', body, buttons: ['|', { label: 'やめる', value: null }, { label: '追加する', value: 'ok', cls: 'pri' }] });
    if (r.v !== 'ok') return;
    await runPropAdds(L);
    toast(L.length + '件を追加しました');
    A.props = null; A.raw = ''; A.sig = null;
    if (A.from && pageByKey(A.from)) { S.view = 'page'; S.pageKey = A.from; } else S.view = 'home'; render();
  };
}
// 下の行から順に入れる（上のページ・上の項目の位置がずれないように）。同じ場所に複数入れるときは、案の順番どおりに並ぶよう後ろの案から入れる
async function runPropAdds(L) {
  busy(true); await tick();
  try {
    const rowOf = x => { const p = pageByKey(x.key); if (!p) return 0; return x.i >= 0 && p.items[x.i] ? p.items[x.i].r1 : p.hdr; };
    const list = L.map(x => ({ ...x, sheet: x.key.slice(0, x.key.lastIndexOf('#')), r: rowOf(x) })).sort((a, b) => a.sheet < b.sheet ? -1 : a.sheet > b.sheet ? 1 : b.r - a.r || b.n - a.n);
    for (const x of list) {
      const p = pageByKey(x.key); if (!p) continue;
      const d = { item: x.item }; if (p.cols.std) d.std = x.std;
      const op = { t: 'add', key: key(p), i: x.i, d, info: { kind: '追加', title: S.cb.title(p), label: label(p), toc: p.toc, example: p.example } };
      apply(op, false); S.ops.push(op);
    }
  } catch (e) { console.error(e); toast('うまくできませんでした：' + e.message); try { await rebuild(); } catch (e2) { console.error(e2); } }
  persistOps(); busy(false); render();
}

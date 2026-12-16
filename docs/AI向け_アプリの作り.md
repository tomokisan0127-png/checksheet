# チェックシート編集 ― アプリの作り（AI・開発者向け説明書）

このファイルは、ほかのAIや開発者にこのアプリの改造を頼むときに、最初に読んでもらうための説明書です。

- 公開URL：https://tomokisan0127-png.github.io/checksheet/
- ソース：https://github.com/tomokisan0127-png/checksheet

---

## 1. 何をするアプリか

工作機械の組立職場で使う「組立チェックシート」（Excel .xlsx、1ブックに数十ページ）を、スマホ・タブレットで編集するアプリです。

- チェック項目の追加・変更・削除・並べ替え、ページの追加・削除・並べ替え
- 文書番号（例 `L81-Q201-08`）の末尾の番号を上げ、改訂履歴シートに追記して保存
- 文章・内容チェック（ツールの自動チェック／AIへの依頼文コピー＆貼り付け）、他機種との比較
- 印刷イメージのプレビュー（変更前・変更後の比較）
- 図（画像）の挿入、配線図から表を作る（AI）
- 開いたファイルと変更履歴を端末に保存し、複数のチェックシートを切り替え

**会社の様式（列幅・罫線・ヘッダー・印刷設定）を崩さないこと** が最優先です。

## 2. 前提と制約（変えないでほしいこと）

| 項目 | 内容 |
|---|---|
| 形 | **1つの HTML ファイル**（index.html）で動く。サーバーなし・ビルドツールなし |
| ネット | ツール自体は外部と通信しない。Excelファイルは端末の中だけで処理する |
| 公開 | GitHub Pages。PWA（manifest.webmanifest＋sw.js）でホーム画面に追加でき、オフラインでも動く |
| ライブラリ | **JSZip だけ**（vendor/jszip.min.js）。ほかの外部ライブラリは使わない |
| Excelの扱い | SheetJS などで作り直さず、**xlsx の中の XML を直接書き換える**（書式・画像・数式・印刷設定・名前定義をそのまま残すため） |
| 端末保存 | IndexedDB（データベース名 `checksheet-app`、ストア `kv`） |
| AI | API キーは持たない。依頼文をコピー（または共有）→ AI の返事（JSON）を貼り付けて読み込む方式 |
| 画面 | 白基調・スマホ縦画面が基本。押せる所は高さ 48px 以上。文言はやさしい日本語 |
| 文字 | 日本語 UI。フォントは BIZ UDPゴシック 系 |

## 3. ファイル構成（リポジトリ）

```
index.html                 ← 公開されるアプリ本体（tools/build.py で作る。直接直してもよい）
manifest.webmanifest, sw.js, icon-*.png, apple-touch-icon.png   ← PWA
src/index.template.html    ← HTML の骨組み（<!--#style--> などの差し込み位置あり）
src/style.css              ← 見た目
src/engine.js              ← Excel を扱うエンジン（Book／CheckBook）
src/app/00_core.js 〜 14_boot.js   ← 画面と操作（下の表）
vendor/jszip.min.js        ← JSZip
tools/split.py             ← index.html → src/ に切り分ける
tools/build.py             ← src/ → index.html を作る（sw.js のキャッシュ名も更新）
docs/AI向け_アプリの作り.md ← この説明書
```

**直すとき**：`src/` を直して `python3 tools/build.py` を実行します。index.html を直接直した場合は `python3 tools/split.py` で src/ をそろえます。

### src/app の中身

| ファイル | 中身 |
|---|---|
| 00_core.js | 状態 `S`、共通の小さい関数（`$`, `esc`, `toast`, `busy`, `tick`）。`toast(m, {label, fn})` でボタン付き（削除直後の「元に戻す」など） |
| 01_dialog.js | `modal()`, `ask()`, `fld()`（ダイアログ。`fld(label, name, value, multiline)` の input の id は `f_<name>`） |
| 02_file.js | Excel の読み込み（`openFile`）、`rebuild()`（元ファイル＋操作ログから作り直す） |
| 03_ops.js | **操作ログ**：`key(p)`, `pageByKey(k)`, `label(p)`, `run(op, info)`, `apply(op, replay)`, `undo()` |
| 04_screens.js | 一覧画面・ページ画面・項目の編集・表で編集（グリッド）・ページの追加など |
| 05_check.js | 文章・内容チェック（表記の統一／自動チェック／AIチェック／他機種比較／直し案） |
| 06_preview.js | 印刷イメージのプレビュー（セルの書式・結合・画像を HTML で再現） |
| 07_library.js | 端末保存（IndexedDB）とチェックシートの切り替え |
| 08_move.js | 項目の移動・コピー・まとめて削除、ページの並べ替え、前に入れた簡易表（セル）の表示・削除（新しく入れる入口は 2026-12-16 に外した） |
| 09_tidy.js | そろえる（基準値の数値化・確認方法の言葉そろえ・機種比較と CSV） |
| 10_diff.js | 変更前と変更後（項目の差分、変更点一覧、改訂履歴への書き込み） |
| 11_fig.js | 図エディタ（キャンバスで描いて画像にし、ページに貼る）、配線図から表を作る（`openWire`） |
| 12_export.js | AI に渡す（Markdown／JSON／CSV にして共有・コピー・保存） |
| 13_save.js | Excel に保存（文書番号・改訂履歴・ダウンロード）と変更の種類の一覧 `revEntries()` |
| 13a_tools.js | 全ページの検索・置換（`openFind`／`renderFind`）、保存前チェック（`preSaveIssues`／`preSaveCheck`）、前回の続きから再開（`rememberPlace`／`restorePlace`）、項目へ飛ぶ `jumpTo(k, i, back)` |
| 14_boot.js | 起動・ボタンの割り当て |

## 4. 全体の仕組み

```
Excel(.xlsx) ──JSZip──▶ Book（XML の部品を読む・書く）
                         └▶ CheckBook（チェックシートとして解釈：ページ・項目・目次・文書番号）
                               └▶ 画面（状態 S、操作ログ S.ops）
```

### 4-1. 操作ログ方式（いちばん大事）

- 読み込んだ元の Excel のバイト列を `S.orig` に持つ。
- 編集はすべて **操作（op）** として `S.ops` に積む。`run(op, info)` → `apply(op, false)` → 画面を描き直す。
- 「元に戻す」は最後の op を消して、`S.orig` から **全部の op をやり直す**（`rebuild()` → `apply(op, true)` を順に）。
- 保存も同じく、作り直した Book を書き出す。
- だから **apply は同じ入力なら必ず同じ結果になるように** 書く（乱数・時刻・画面の状態に頼らない）。新しい ID などは op を作るときに入れておく。
- op の `after`・`info`・`day` という名前のフィールドは、apply／run が使うので **新しい op のデータに使わない**（過去に不具合あり）。
- 日付：apply は最初の実行時に `op.day`（例 `2026.11.29`）を入れ、やり直しのときはその日付でメモ（「○○ 変更」など）を書く。`today` と `S.cb.today` は apply の中だけ op の日付に切り替わる。
- `pageByKey` は見つからないとき **null**（1ページだけのシートを除く）。apply は対象ページが無いと例外を出し、`rebuild()` は再現できなかった op から後ろを取り消して知らせる。`run()` が失敗したときは `rebuild()` で元の状態に戻す。

### 4-2. op の種類

| t | 中身 | 主なフィールド |
|---|---|---|
| `edit` | 項目の書き換え | key, i, d:{item,std,proc,work} |
| `add` | 項目の追加 | key, i（この項目の下に。−1で先頭）, d |
| `del` | 項目の削除 | key, i |
| `addSec` | 大項目（ページ内の見出し付きのまとまり）の追加 | key, i（この項目の下に）, title, items:[{item,std}] |
| `delSec` | 大項目の見出しを消す（中の項目は残す） | key, i（見出しの項目 index） |
| `dels` | まとめて削除 | key, idx:[] |
| `move` | 項目を1つ上下 | key, i, d（+1／−1） |
| `xfer` | 選んだ項目を別ページへ移動・コピー | mode:'move'/'copy', src, dst, idx:[], at |
| `ai` | 文言修正・直し案の一括反映 | edits:[{key,i,d,kind}] |
| `title` | ページ名の変更 | key, v |
| `renumItems` | ページの項目番号を振り直す（大項目の下は 1 から、空いた番号を詰める） | key |
| `renum` | ページ番号の振り直し（タブの順番で1から。目次・番号・総ページ数） | cover, drop:[消す目次の行] |
| `tocFix` | 目次の名前をページ名に合わせる（ページ番号の #N/A 直し）。r が無いときは前のページの次に目次の行を足す | key, r |
| `addPage` / `delPage` / `addTable` | ページの追加・削除・簡易表ページの作成 | key, v, mode, pos など |
| `cell` / `row` | 表で編集（セル・行） | sheet, r, c, v など |
| `order` | ページの並べ替え | cover, order:[シート名…] |
| `addInline` / `delInline` | ページの中の簡易表（セル）。新しく作る入口は外したが、前の操作ログをやり直せるように apply は残す | key, title, headers, rows ／ name |
| `addFig` / `repFig` / `delFig` | 図・表（画像）の挿入・入れ直し・削除 | key, fig:{w,h,pct,align,ext,data(dataURL),name,descr} ／ name |

`key` は `シート名#開始行`（ページを指す）、`i` はページ内の項目の番号（0始まり）です。

### 4-3. エンジン（src/engine.js）

`XLS.Book`（xlsx パッケージ）
- `Book.open(arrayBuffer, JSZip)`, `save()` → Uint8Array
- セル：`val(sh,r,c)`, `info(sh,r,c)`, `set(sh,r,c,v,{keepNum,style,siIdx})`, `cellEl`
- 行：`rows(sh)`, `shiftRows(sh, at, n)`（数式・名前定義・結合・図の位置・改ページも一緒にずらす）, `maxRow`
- シート：`copySheet`, `deleteSheet`, `reorderSheets`, `printArea`/`setPrintArea`, `rowBreaks`, `colWidths`
- 名前定義のブロック：`sheetTables(sh)`, `addTableName(sh, g, pre)`, `removeTableName`
- 画像：`addPicture`, `sheetPictures(sh)`, `removePicture`, `mediaBytes(path)`
- 文字は **共有文字列（sharedStrings）で書く**（インライン文字列は一部のスマホアプリで表示されないため）。書き換えたセルの赤字などの書式は、変わっていない部分を引き継ぐ。

`XLS.CheckBook`（チェックシートとしての解釈）
- `pages`：ページの配列。主なフィールド
  - `sheet, start, end`（行の範囲）, `hdr`（見出し行）, `cols:{no,proc,item,std,work,date,person}`（列番号。項目の表がないページは null）
  - `items:[{r1,r2}]`（項目の行）, `blank`（後ろの空き行）, `tables`（ページ内のブロック：簡易表・図）
  - `pn`（ページ番号のセル）, `pnFormula`（目次からVLOOKUPで出す式か）, `toc`（目次シート名）, `cover`（表紙の「/21」のセル）, `example`（記入例ページ）, `title`
- `title(p)`, `pageNo(p)`, `readItem(p,it)` → `{no, proc, procTop, item, std, work, memo}`, `writeItem(p,it,d,kind)`
- `addItem`, `deleteItem`, `moveItem`, `renumber`（No を振り直す。先頭の番号は保つ）
- `addInlineTable`, `deleteInlineTable`, `addFigure`, `deleteFigure`, `createTablePage`, `deletePage`, `reorderGroup`, `attachedSheets`
- `docCell()`, `setDocNo(v)`, `revisionInfo()`, `addRevision(entries, author)`, `totals()`, `refreshCache()`

### 4-4. チェックシート特有の決まり

- **大項目**：1つのページ（シート）の中に「見出し（例：WEBカメラSA）→ 空き行 → 表の見出し行（No／チェック項目…）→ No.1 から」のまとまりがある。エンジンは項目の並び（index）を変えずに、見出しの項目に `it.sec = 'title'`、表の見出し行に `it.sec = 'hdr'` の印を付ける（操作ログの index がずれないように）。画面では帯として表示し、AIチェック・検索・保存前チェック・差分・並べ替え・選んで移動の対象から外す。`addSection` はページの題名セルと表の見出し行・直前の項目の書式をまねて行を入れる。

- **文書番号**：各ページのヘッダーが同じセルを参照している。保存のたびに末尾の番号を1つ上げる（ISO上大事）。
- **ページ番号の考え方**：**並びは今の目次の番号が正**（番号の無いページはタブで1つ前のページの後ろ。表紙が途中にあってもそのまま。並べ替えは「⇅ 並べ替え」で目次ごと変える）。`numberPlan(cover, drop)` があるべき目次を作り（ページ名で目次の行を探す→空白・全角半角の違い→名前を変えたページは古い名前を含む行）、`syncNumbers` が目次・直接書かれた番号・表紙の「/22」をそろえる。`addPage`／`addTable`／`delPage`／`order`／`title` のあとは apply が `syncAllNumbers()` を自動で呼ぶ（目次の行は消さない）。どのページにも無い目次の行（番号が抜ける原因）は、一覧画面の「ページ番号を振り直す」で確認してから消す。
- **ページ番号の #N/A**：VLOOKUP はページ名で目次を探すので、名前が1文字でも違うと #N/A。`tocMisses()` で見つけ（一覧画面の赤い枠・保存前チェック）、`tocFixDlg()` で目次の行を選んで直す。`setTitle` は空白・全角半角の違いだけの目次の名前も見つける。
- **ページ番号**：目次シートから VLOOKUP で引く形と、直接数字を書く形の両方がある。ページの追加・削除・並べ替えでは、目次・番号・表紙の総ページ数（「/21」）をそろえる。
- **改訂履歴**：「改訂履歴」シートに、サブNo・日付・工程名・ページ・変更理由・変更内容・作成者を追記する。
- **メモ欄**：表の右外に「2026.11.27 文言修正」のように、変えた日と種類を書く。
- **ブロック**：ツールで入れた簡易表・図は、シートの名前定義 `_CS_TBL_n`／`_CS_FIG_n`（非表示）で範囲を覚える。項目はブロックより上だけを読む。
- **図の元データ**：図の画像の代替テキスト（descr）に `CSFIG:{id,kind,title,…}` を入れる（表は表の中身も）。写真の図の元データは端末の IndexedDB（`fig:<id>`）だけにある。

## 5. 端末保存（IndexedDB のキー）

| キー | 中身 |
|---|---|
| `index` | 保存しているチェックシートの一覧 `[{id,name,fileName,doc,opsN,updatedAt,savedAt}]` |
| `active` | 最後に開いていたものの id |
| `file:<id>` | `{orig: ArrayBuffer, fileName}` 元の Excel |
| `ops:<id>` | 操作ログ（JSON にできる形） |
| `fig:<id>` | 図・表エディタの元データ |
| `prev:<id>` | 1つ前の版（Excel保存の直前の `{orig, fileName, ops, doc, at}`）。「前の版に戻す」で今の状態と入れ替える |

- localStorage：`last:<id>` に最後に見ていたページ `{k, m, y}`（ページキー・表示モード・スクロール位置）。起動・切り替え時に `restorePlace()` で開く。

- 複数のキーを書くときは `DB.putMany([[key, value], …])`（1回の書き込みにまとめる。value が undefined なら削除）。
- `persistOps()` は呼んだ時点の id と ops を控えて少し後に書く。ほかのチェックシートを開く・取り込む前には `flushPersist()` で書き終える。

## 6. 画面（S.view）

`start`（最初）, `home`（ページ一覧）, `page`（ページ。S.mode = items／grid／preview）, `ai`（文章・内容チェック）, `order`（ページの並べ替え）, `tidy`（そろえる）, `fig`（図・表エディタ）, `export`（AIに渡す）, `find`（検索・置換）。
- 置換は `ai` op（kind「文言修正」）1つにまとめるので、元に戻す1回で全部戻る。数字・単位が変わる置換（`toks` が変わる）と空になる置換は、最初はチェックを外す。
- 保存ボタン → `preSaveCheck()`（□□ の残り・数字や単位が変わった項目・ページ番号の重なり）→ 保存画面。保存画面の「保存する」は、変更理由／変更内容の空欄や文書番号を更新しない設定のとき、1回だけ止めて知らせる。
`render()` が S.view を見て描き分ける。戻るボタンは `#back`、下の固定バーは `#cnt`（変更件数）と `#saveBtn`。

## 7. AI 機能の作り（05_check.js）

- `aiPrompt(targets, mode, refs)` が依頼文を作る。mode：`text`（文章の見直し）／`content`（内容チェック）／`both`／`drawing`（図面と照査）／`propose`（図面から項目を提案）。
- `propose`：`proposePrompt(tg)` がページに P1・P2… の記号を付けて送り、AI は `{"drawings":[], "proposals":[{page,after,level,item,std,basis}]}`（after は項目 id／"top"／"end"）で返す。`buildProps` で `{key, i}`（i は「この項目の下」、−1 で先頭）にし、`showProps` で入れるページ・場所を選び直せる。`runPropAdds` は `add` op を下の行から順に入れる（同じ場所なら案の順に並ぶよう後ろから）。□□ が残る案は追加させない。
- 対象は `{id, page, no, item, std}` の配列。AI には **JSON だけ** で返させる：
  `{"items":[{id,item,std,note}], "findings":[{ids,level,type,msg,fix:{id,item,std,add,delete}}], "tags":{安全:[],重要工程:[],品質:[],記録:[]}}`
- 守らせるルール：数字・品番・図面番号・ねじサイズ・単位は変えない／書かれていない作業や数値を足さない／分からない数値は「□□」。
- 読み込み（`parseAi`）は、コードブロックや文字列の中の改行が混じっても読めるようにしている。
- 数字・品番が変わった案は「要確認」として最初はチェックを外す。
- text／both では「全項目を返す」よう頼んでいるので、返事に無かった項目は `A.miss` に入れて「○件ありませんでした」と出す（黙って捨てない）。

## 8. テストのしかた

- 実物の Excel（L81・L72・L73 の組立チェックシート）で確認する。社外秘なのでリポジトリには入れない。
- エンジンだけ：Node.js で `jszip` と `@xmldom/xmldom` を入れ、`XLS.setXml(DOMParser, XMLSerializer)` を呼んでから使う。
- 画面：Playwright（Chromium、幅 400px）で「読み込み → 操作 → 保存」を通し、保存した xlsx をエンジンと openpyxl で開き直して確かめる。
- 保存したファイルは、最後に必ず本物の Excel で開いて「修復」のメッセージが出ないか見る。

## 9. 改造するときの注意（落とし穴）

- XML の要素の順番には決まりがある（例：worksheet の `rowBreaks` や `drawing` の位置）。新しい要素は決まった位置に入れる。
- 行を足す・消すときは必ず `shiftRows` を通す（数式・名前定義・図・改ページがずれないように）。
- 数値のセルを文字にしない（`keepNum`）。日付の書式は `numFmtId` で判断し、49 番（文字列）を日付と間違えない。
- iPhone の Safari は、裏に回すと IndexedDB の接続が切れることがある（`DB.tx` で1回つなぎ直している）。
- 画面の文言は、スマホで読みやすい短い日本語にする。専門用語やプログラムの言葉は出さない。

## 10. AI に改造を頼むときの渡し方

1. この説明書（docs/AI向け_アプリの作り.md）を渡す。
2. 直したい所に関係するファイルだけを渡す（例：保存まわりなら `src/app/13_save.js` と `src/engine.js`）。全部まとめると長すぎて読めない AI があります。
3. 依頼文の例：

```
添付の説明書を読んでから、src/app/08_move.js を直してください。
やりたいこと：（例）項目を選んで移動するとき、行き先のページを検索できるようにしたい。
守ること：1ファイルHTMLで動くこと／外部ライブラリを増やさない／会社の様式（列幅・罫線）を変えない／
操作は op として記録し、apply は同じ入力で同じ結果になること。
直したファイルは全文で返してください。
```

4. 返ってきたファイルを src/ に入れて `python3 tools/build.py` を実行し、index.html を公開する。

## 項目の番号（自動）
- 項目を消すと、すぐ下の項目が消した番号を引き継ぐ（大項目の中の 1 番を消すと下が 1 番に繰り上がる）。そのあと `renumber(p)` が続きの番号をそろえる。
- 「ページ操作」→「項目の番号を振り直す」（op `renumItems`）は `renumber(p, true)`：大項目の後は 1 から、空いた番号も詰める。ページ最初の番号（前のページからの続き）はそのまま。

## 図の中の表（図・表エディタの「表」ツール）
- 図形 `{t:'tbl', x, y, w, h, cw:[列の幅の割合], rh:[行の高さの割合], cells:[[文字]], head}`。ドラッグで範囲→行・列の数を聞いて置く。
- 選んだ表：右下の■で大きさ（四角・丸も同じ）、中の縦線・横線をドラッグで列の幅・行の高さ、もう一度タップしたマスの文字を入れる（`tblTextDlg`）。＋行／－行／＋列／－列。

## 配線図から表を作る（2026-12-16）
- 入口：ページの「＋ 配線図から表を作る」と、図エディタの最初の画面の「🤖 配線図から表を作る（AI）」。`openWire(p)` → `S.fig.wire = {imgs, memo, chk}` の間は `renderWire()` を出す。
- 依頼文 `wirePrompt(W)`：配線図の画像（配線図①〜③）とメモ（色・位置の決まりなど）から、`{"title","head":[],"rows":[[]],"notes":[]}` を JSON で返させる。図面に無い線番・色を作らない／読めない所は「?」で notes に。
- 読み込み `wireParse` → 「確認」列を足す（チェックを外せば足さない）→ `tblFigure(cells, head)` で白紙の図に `tbl` 図形として置く。そのあとは普通の図エディタで直して「このページに入れる」。
- `tblFigure`：文字が1行でマスに入る大きさ（図形の `fz`）にする。行が多くて絵が縦長になるときは、表を横に2〜4つ並べて分ける。`fz` は字小・中・大を押すと消える。
- 前の「表（絵）」（図の元データ `kind:'table'`）は、開いたときに `fixOldTable` で図の中の表に作り直す（結合・色は外れる）。表エディタと `tableCanvas` は消した。

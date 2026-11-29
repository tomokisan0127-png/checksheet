
{
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
const S = { orig: null, fileName: '', bk: null, cb: null, ops: [], view: 'home', pageKey: null, mode: 'items', q: '' };
let today = XLS.util.dotDate(new Date()); const nowDay = () => XLS.util.dotDate(new Date());

// act を渡すと、ボタン付き（例：消した直後の「元に戻す」）で少し長めに出す
function toast(m, act) {
  const t = $('#toast'); clearTimeout(toast.h); t.classList.toggle('act', !!act);
  if (act) { t.innerHTML = `<span>${esc(m)}</span><button type="button" class="tbtn">${esc(act.label)}</button>`; t.querySelector('button').onclick = () => { t.classList.remove('on', 'act'); act.fn(); }; }
  else t.textContent = m;
  t.classList.add('on'); toast.h = setTimeout(() => t.classList.remove('on', 'act'), act ? 6000 : 2600);
}
function busy(on) { $('#busy').classList.toggle('on', on); }
const tick = () => new Promise(r => setTimeout(r, 30));


{
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
const S = { orig: null, fileName: '', bk: null, cb: null, ops: [], view: 'home', pageKey: null, mode: 'items', q: '' };
let today = XLS.util.dotDate(new Date()); const nowDay = () => XLS.util.dotDate(new Date());

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600); }
function busy(on) { $('#busy').classList.toggle('on', on); }
const tick = () => new Promise(r => setTimeout(r, 30));

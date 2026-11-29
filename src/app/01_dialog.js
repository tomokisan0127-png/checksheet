/* ---------- ダイアログ ---------- */
function modal({ title, body, buttons }) {
  return new Promise(res => {
    const d = $('#dlg'); $('#dlgH').textContent = title; $('#dlgB').innerHTML = body; const f = $('#dlgF'); f.innerHTML = '';
    for (const b of buttons) { if (b === '|') { const s = document.createElement('span'); s.className = 'sp'; f.appendChild(s); continue; } const e = document.createElement('button'); e.type = 'button'; e.textContent = b.label; if (b.cls) e.className = b.cls; e.onclick = () => { if (b.check && !b.check()) return; const v = b.value === undefined ? b.label : b.value; const data = collect(); d.close(); res({ v, data }); }; f.appendChild(e); }
    d.onclose = () => { if (!d.open) res({ v: null }); }; d.showModal();
    const first = $('#dlgB').querySelector('textarea,input'); if (first && matchMedia('(min-width:700px)').matches) first.focus();
  });
}
function collect() { const o = {}; for (const e of $('#dlgB').querySelectorAll('[name]')) o[e.name] = e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value; return o; }
const fld = (label, name, v, area = true) => `<label class="f" for="f_${name}">${esc(label)}</label>` + (area ? `<textarea id="f_${name}" name="${name}">${esc(v)}</textarea>` : `<input type="text" id="f_${name}" name="${name}" value="${esc(v)}">`);
async function ask(title, text, okLabel = 'OK', cls = 'pri') { const r = await modal({ title, body: `<p>${esc(text)}</p>`, buttons: ['|', { label: 'やめる', value: false }, { label: okLabel, value: true, cls }] }); return r.v === true; }

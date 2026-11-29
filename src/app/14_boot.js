/* ---------- 起動 ---------- */
$('#back').onclick = () => { if (S.view === 'export') { S.view = S.ex && S.ex.back === 'page' && S.ex.from && pageByKey(S.ex.from) ? 'page' : 'home'; if (S.view === 'page') S.pageKey = S.ex.from; render(); return; } if (S.view === 'fig') { S.fig = null; S.view = 'page'; S.mode = 'items'; render(); return; } if (S.view === 'order' || S.view === 'tidy') { if (S.view === 'tidy' && S.tidy && S.tidy.cmp) { S.tidy.cmp = null; renderTidy(); return; } S.view = 'home'; render(); return; } if (S.view === 'find') { S.view = 'home'; render(); return; } if (S.view === 'page' && S.backTo === 'find' && S.find) { S.backTo = null; S.view = 'find'; render(); return; } if (S.view === 'page' && S.backTo === 'tidy' && S.tidy) { S.backTo = null; S.view = 'tidy'; render(); return; } if (S.view === 'page' && S.backTo === 'ai' && S.ai) { S.backTo = null; S.view = 'ai'; render(); return; } S.view = S.view === 'ai' && S.ai && S.ai.from ? 'page' : 'home'; if (S.view === 'page') S.pageKey = S.ai.from; render(); };
$('#undo').onclick = undo;
$('#menuBtn').onclick = () => pageMenu();
$('#saveBtn').onclick = save;
$('#swBtn').onclick = () => libDialog();
window.addEventListener('beforeunload', e => { if (S.ops.length && (S.unsaved || !LIB.id)) { e.preventDefault(); e.returnValue = ''; } });
libBoot();
if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { DL = d; }).catch(() => { });
}

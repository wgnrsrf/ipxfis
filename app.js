/* IPX FIS – app offline de Fichas de Inspeção de Serviço. by WGNR */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const NC = 7, STS = ['A','R','N/A','AR'];
const fmtD = iso => iso ? iso.split('-').reverse().join('/') : '';
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const formOf = code => FORMS.find(f => f.code === code);
const short = code => code.replace('IPX-SGQ-', '');

/* ---------- banco local (IndexedDB) ---------- */
let DB;
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('fis-impax', 1);
  r.onupgradeneeded = () => { const d = r.result;
    d.createObjectStore('fis', {keyPath: 'id'});
    d.createObjectStore('photos', {keyPath: 'id'}).createIndex('fisId', 'fisId');
    d.createObjectStore('kv'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const getAll = async st => { const t = DB.transaction(st); return req(t.objectStore(st).getAll()); };
const get = async (st, k) => req(DB.transaction(st).objectStore(st).get(k));
const put = (st, v, k) => req(DB.transaction(st, 'readwrite').objectStore(st).put(v, k));
const del = (st, k) => req(DB.transaction(st, 'readwrite').objectStore(st).delete(k));
const photosOf = async id => (await req(DB.transaction('photos').objectStore('photos').index('fisId').getAll(id))).sort((a, b) => a.ord - b.ord || a.ts - b.ts);

let CFG = {obra: 'ACESSO RODOVIÁRIO KM 180+000 – IGARAPÉ DO MEIO/MA – CONTRATO VALE 252458', ativo: '', prep: 'Wagner Correa', eng: '', fisc: '', seq: {}};
const saveCfg = () => put('kv', CFG, 'cfg');

/* ---------- UI helpers ---------- */
const view = $('#view');
let toastT;
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); };
const bar = (title, sub, back) => { $('#barTitle').textContent = title; $('#barSub').textContent = sub; $('#back').hidden = !back; $('#back').onclick = back || null; };
const modal = html => { const m = $('#modal'); m.innerHTML = `<div class="mb">${html}</div>`; m.hidden = false; return m; };
const closeModal = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; };
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

/* ---------- lista ---------- */
let filt = {q: '', code: '', st: ''};
async function home() {
  bar('IPX FIS', 'Qualidade · funciona sem internet', null);
  const list = (await getAll('fis')).sort((a, b) => b.updated - a.updated);
  const counts = {}; for (const p of await getAll('photos')) counts[p.fisId] = (counts[p.fisId] || 0) + 1;
  const show = list.filter(f => (!filt.code || f.code === filt.code) && (!filt.st || f.status === filt.st) &&
    (!filt.q || [f.num, f.local, f.ativo, f.pit, formOf(f.code)?.title].join(' ').toLowerCase().includes(filt.q.toLowerCase())));
  view.innerHTML = tabs('f') + `
    <div class="row" style="margin-bottom:12px">
      <input type="search" id="fq" class="grow" placeholder="Buscar nº, local, estaca, bueiro…" value="${esc(filt.q)}" aria-label="Buscar">
      <select id="fc" class="grow" aria-label="Modelo"><option value="">Todos os modelos</option>${FORMS.map(f => `<option value="${f.code}" ${filt.code === f.code ? 'selected' : ''}>${short(f.code)} · ${esc(f.title)}</option>`).join('')}</select>
      <select id="fs" style="flex:0 1 170px" aria-label="Situação"><option value="">Toda situação</option><option ${filt.st === 'Rascunho' ? 'selected' : ''}>Rascunho</option><option ${filt.st === 'Concluída' ? 'selected' : ''}>Concluída</option></select>
    </div>
    <div class="list">${show.length ? show.map(f => { const fm = formOf(f.code) || {title: f.code}; const c = tally(f);
      return `<button class="it" data-open="${f.id}"><div><b>${esc(f.num)} · ${esc(fm.title)}</b><small>${esc(f.local || 'Sem local')} · ${esc(fmtD(f.inicio))}${f.pit ? ' · PIT ' + esc(f.pit) : ''}</small></div>
        <span class="pill ${f.status === 'Concluída' ? 'c' : ''}">${esc(f.status)}</span>
        <div class="cnt"><span>A ${c.A}</span><span>R ${c.R}</span><span>N/A ${c['N/A']}</span><span>AR ${c.AR}</span><span>Fotos ${counts[f.id] || 0}</span></div></button>`; }).join('')
      : `<p class="empty">${list.length ? 'Nenhuma ficha com esses filtros.' : 'Nenhuma ficha ainda.<br>Toque em <b>+ Nova FIS</b> para começar.'}</p>`}</div>
    <button class="btn p fab" id="new">+ Nova FIS</button>`;
  $('#fq').oninput = e => { filt.q = e.target.value; homeSoon(); };
  $('#fc').onchange = e => { filt.code = e.target.value; home(); };
  $('#fs').onchange = e => { filt.st = e.target.value; home(); };
  $('#new').onclick = pick;
  view.querySelectorAll('[data-open]').forEach(b => b.onclick = () => edit(b.dataset.open));
}
let hs; const homeSoon = () => { clearTimeout(hs); hs = setTimeout(async () => { const pos = $('#fq').selectionStart; await home(); const q = $('#fq'); q.focus(); q.setSelectionRange(pos, pos); }, 250); };
function tally(f) { const c = {A:0,R:0,'N/A':0,AR:0}; (f.res || []).forEach(r => r.forEach(v => { if (c[v] != null) c[v]++; })); return c; }


/* ---------- abas ---------- */
const tabs = on => `<div class="tabs"><button data-tab="f" class="${on === 'f' ? 'on' : ''}">Fichas</button><button data-tab="d" class="${on === 'd' ? 'on' : ''}">Painel</button></div>`;
document.addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (!t) return; t.dataset.tab === 'd' ? dash() : home(); });

/* ---------- painel (dashboard) ---------- */
const PIT = [
  ['2.1','Implantação da poligonal base','IPX-SGQ-FIS.01'],['2.3','Locação de eixos e alinhamentos','IPX-SGQ-FIS.01'],['2.4','Nivelamento e altimetria','IPX-SGQ-FIS.01'],['2.5','As built','IPX-SGQ-FIS.01'],
  ['3.2','Demarcação da área autorizada','IPX-SGQ-FIS.02'],['3.3','Limpeza após supressão','IPX-SGQ-FIS.02'],
  ['4.1','Caracterização do solo (corte)','IPX-SGQ-FIS.03'],['4.3','Nivelamento e regularização do corte','IPX-SGQ-FIS.03'],['4.4','Controle da topografia (corte)','IPX-SGQ-FIS.03'],
  ['5.3','Espessura da camada','IPX-SGQ-FIS.04'],['5.4','Umidade de compactação','IPX-SGQ-FIS.04'],['5.6','Compactação in situ (GC)','IPX-SGQ-FIS.04'],['5.7','Superfície compactada','IPX-SGQ-FIS.04'],
  ['9.1','Carta-traço do concreto','IPX-SGQ-FIS.50'],['9.7','Corpos de prova (concreto em obra)','IPX-SGQ-FIS.50'],
  ['10.3','Recebimento do concreto','IPX-SGQ-FIS.11'],['10.6','Slump','IPX-SGQ-FIS.11'],['10.8','Moldagem de CPs','IPX-SGQ-FIS.11'],['10.11','Cura do concreto','IPX-SGQ-FIS.11'],
  ['11.2','Escavação dos dispositivos de drenagem','IPX-SGQ-FIS.05'],
  ['12.1','Recebimento de tubos','IPX-SGQ-FIS.43'],['12.2','Escavação e fundação dos bueiros','IPX-SGQ-FIS.05'],['12.2','Fundação dos bueiros (camadas)','IPX-SGQ-FIS.08.01'],
  ['12.3','Berço dos bueiros','IPX-SGQ-FIS.08.01'],['12.3','Assentamento dos tubos','IPX-SGQ-FIS.43'],['12.8','Reaterro dos bueiros','IPX-SGQ-FIS.47']];
let dF = {de: '', ate: '', q: ''};
const hasR = f => (f.res || []).some(r => r.slice(0, f.ncol).includes('R') && !r.slice(0, f.ncol).includes('AR'));
const fiscOk = f => !!(f.sig && f.sig.fisc && (f.sig.fisc.img || f.sig.fisc.data));
const barRow = (label, n, max, cls) => `<div class="br"><span>${esc(label)}</span><div><i class="${cls || ''}" style="width:${max ? Math.max(2, n / max * 100) : 0}%"></i></div><b>${n}</b></div>`;
async function dash() {
  bar('Painel da Qualidade', 'O que foi feito e o que falta', null);
  const allF = await getAll('fis'), counts = {}; for (const p of await getAll('photos')) counts[p.fisId] = (counts[p.fisId] || 0) + 1;
  const F = allF.filter(f => (!dF.de || (f.inicio || '') >= dF.de) && (!dF.ate || (f.inicio || '') <= dF.ate) &&
    (!dF.q || [f.local, f.ativo, f.num].join(' ').toLowerCase().includes(dF.q.toLowerCase())));
  const conc = F.filter(f => f.status === 'Concluída'), rasc = F.filter(f => f.status !== 'Concluída');
  const comR = F.filter(hasR), semFisc = conc.filter(f => !fiscOk(f));
  const velhas = rasc.filter(f => Date.now() - f.updated > 3 * 864e5);
  const fotos = F.reduce((s, f) => s + (counts[f.id] || 0), 0);
  const t = {A:0,R:0,'N/A':0,AR:0}; F.forEach(f => { const c = tally(f); for (const k in t) t[k] += c[k]; });
  const byForm = FORMS.map(fm => { const L = F.filter(f => f.code === fm.code); return {fm, n: L.length, c: L.filter(f => f.status === 'Concluída').length}; });
  const maxF = Math.max(1, ...byForm.map(x => x.n));
  const pit = PIT.map(([it, d, code]) => { const L = F.filter(f => f.code === code); const st = L.some(f => f.status === 'Concluída') ? 'ok' : L.length ? 'wip' : 'no'; return {it, d, code, st, n: L.length}; });
  const pOk = pit.filter(p => p.st === 'ok').length;
  const months = {}; F.forEach(f => { const m = (f.inicio || '').slice(0, 7); if (m) months[m] = (months[m] || 0) + 1; });
  const mk = Object.keys(months).sort().slice(-6), maxM = Math.max(1, ...mk.map(k => months[k]));
  const stL = {ok: 'Com FIS concluída', wip: 'Só rascunho', no: 'Sem FIS'};
  const pend = [...comR.map(f => [f, 'Item reprovado (R) sem reinspeção']), ...semFisc.map(f => [f, 'Concluída sem assinatura/data da fiscalização']), ...velhas.map(f => [f, 'Rascunho parado há mais de 3 dias'])];
  view.innerHTML = tabs('d') + `
  <div class="row" style="margin-bottom:12px">
    <label class="f" style="flex:1 1 140px">De<input type="date" id="dDe" value="${esc(dF.de)}"></label>
    <label class="f" style="flex:1 1 140px">Até<input type="date" id="dAte" value="${esc(dF.ate)}"></label>
    <label class="f grow">Local / ativo<input type="search" id="dQ" value="${esc(dF.q)}" placeholder="Ex.: bueiro 8, est. 93"></label>
  </div>
  <div class="kpis">
    <div><b>${F.length}</b><span>Fichas</span></div><div class="g"><b>${conc.length}</b><span>Concluídas</span></div>
    <div class="y"><b>${rasc.length}</b><span>Rascunhos</span></div><div class="r"><b>${comR.length}</b><span>Com reprovação aberta</span></div>
    <div class="r"><b>${semFisc.length}</b><span>Sem assinatura da fiscal</span></div><div><b>${fotos}</b><span>Fotos</span></div>
  </div>
  <section class="sec"><h3>Cobertura do PIT <small class="hint" style="margin-left:auto">${pOk} de ${pit.length} pontos com FIS concluída</small></h3>
    <div class="prog"><i style="width:${pOk / pit.length * 100}%"></i></div>
    <div class="pit">${pit.map(p => `<div class="pi ${p.st}"><b>${esc(p.it)}</b><span>${esc(p.d)}<small>${short(p.code)} · ${p.n} ficha${p.n === 1 ? '' : 's'}</small></span><em>${stL[p.st]}</em></div>`).join('')}</div>
  </section>
  <section class="sec"><h3>Pendências (${pend.length})</h3>
    ${pend.length ? `<div class="list">${pend.map(([f, why]) => `<button class="it" data-open="${f.id}"><div><b>${esc(f.num)} · ${esc(f.local || f.ativo || 'Sem local')}</b><small>${esc(why)}</small></div><span class="pill">${esc(f.status)}</span></button>`).join('')}</div>` : '<p class="hint">Nenhuma pendência. 👍</p>'}
  </section>
  <section class="sec"><h3>Fichas por modelo</h3>
    ${byForm.map(x => `<div class="br"><span>${short(x.fm.code)} · ${esc(x.fm.title)}</span><div><i class="g" style="width:${x.c / maxF * 100}%"></i><i class="y" style="width:${(x.n - x.c) / maxF * 100}%"></i></div><b>${x.c}/${x.n}</b></div>`).join('')}
    <p class="hint"><span class="lg g"></span> concluídas &nbsp; <span class="lg y"></span> rascunhos</p>
  </section>
  <section class="sec"><h3>Resultado dos itens inspecionados</h3>
    ${barRow('A – Aprovado', t.A, Math.max(1, t.A, t.R, t['N/A'], t.AR), 'g')}${barRow('AR – Aprovado após reinspeção', t.AR, Math.max(1, t.A, t.R, t['N/A'], t.AR), 'y')}
    ${barRow('R – Reprovado', t.R, Math.max(1, t.A, t.R, t['N/A'], t.AR), 'r')}${barRow('N/A – Não se aplica', t['N/A'], Math.max(1, t.A, t.R, t['N/A'], t.AR), 'n')}
  </section>
  <section class="sec"><h3>Fichas por mês</h3>${mk.length ? mk.map(k => barRow(k.split('-').reverse().join('/'), months[k], maxM)).join('') : '<p class="hint">Sem fichas no período.</p>'}</section>
  <section class="sec"><h3>Exportar</h3>
    <div class="row"><button class="btn k" id="dCsv">Planilha das fichas (.csv)</button></div>
    <p class="hint">Abre no Excel: nº, modelo, local, datas, situação, contagem A/R/N/A/AR, fotos e assinaturas. Use para o relatório mensal e o databook.</p></section>`;
  $('#dDe').onchange = e => { dF.de = e.target.value; dash(); };
  $('#dAte').onchange = e => { dF.ate = e.target.value; dash(); };
  let tq; $('#dQ').oninput = e => { clearTimeout(tq); dF.q = e.target.value; tq = setTimeout(async () => { await dash(); const q = $('#dQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 400); };
  view.querySelectorAll('[data-open]').forEach(b => b.onclick = () => edit(b.dataset.open));
  $('#dCsv').onclick = () => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['Nº','Modelo','Título','Obra','Ativo','Local','PIT','Início','Término','Situação','A','R','N/A','AR','Reprovação aberta','Fotos','Preenchimento','Engenheiro','Fiscalização','Data fiscal']]
      .concat(F.map(f => { const c = tally(f), fm = formOf(f.code) || {title: ''}; return [f.num, short(f.code), fm.title, f.obra, f.ativo, f.local, f.pit, fmtD(f.inicio), fmtD(f.termino), f.status, c.A, c.R, c['N/A'], c.AR, hasR(f) ? 'Sim' : 'Não', counts[f.id] || 0, f.sig.prep.nome, f.sig.eng.nome, f.sig.fisc.nome, fmtD(f.sig.fisc.data)]; }));
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n')], {type: 'text/csv'}), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Painel_FIS_${today()}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
}

/* ---------- escolher modelo ---------- */
function pick() {
  bar('Nova FIS', 'Escolha o modelo', home);
  const groups = [...new Set(FORMS.map(f => f.grupo))];
  view.innerHTML = groups.map(g => `<div class="gl">${esc(g)}</div><div class="forms">${FORMS.filter(f => f.grupo === g).map(f =>
    `<button class="fc" data-c="${f.code}"><b>${f.code} · Rev. ${f.rev}</b><span>${esc(f.title)}</span><small>${f.items.length} itens · PIT ${esc(f.pit)}</small></button>`).join('')}</div>`).join('');
  view.querySelectorAll('[data-c]').forEach(b => b.onclick = () => create(b.dataset.c));
}
async function create(code) {
  const f = formOf(code); CFG.seq[code] = (CFG.seq[code] || 0) + 1; await saveCfg();
  const rec = {id: uid(), code, num: short(code) + '-' + String(CFG.seq[code]).padStart(3, '0'), obra: CFG.obra, ativo: CFG.ativo, local: '', pit: f.pit, inicio: today(), termino: '',
    ncol: 1, cols: Array(NC).fill(''), res: f.items.map(() => Array(NC).fill('')), iobs: f.items.map(() => ''), obs: '',
    sig: {prep: {nome: CFG.prep, data: '', img: ''}, eng: {nome: CFG.eng, data: '', img: ''}, fisc: {nome: CFG.fisc, data: '', img: ''}},
    status: 'Rascunho', created: Date.now(), updated: Date.now()};
  await put('fis', rec); edit(rec.id);
}

/* ---------- editor ---------- */
let R = null, col = 0, saveT;
const save = (now) => { clearTimeout(saveT); R.updated = Date.now(); const go = () => put('fis', R).catch(() => toast('Não consegui salvar no aparelho.')); if (now) return go(); saveT = setTimeout(go, 400); };
async function edit(id) {
  R = await get('fis', id); if (!R) return home(); col = 0;
  const f = formOf(R.code);
  bar(R.num, f.title, () => { save(true); home(); });
  view.innerHTML = `
  <section class="sec"><h3><span>1</span> Identificação</h3>
    <div class="grid2">
      <label class="f">Obra<input type="text" data-k="obra" value="${esc(R.obra)}"></label>
      <label class="f">Ativo / elemento<input type="text" data-k="ativo" value="${esc(R.ativo)}" placeholder="Ex.: Bueiro 8 – Est. 74+15,36"></label>
      <label class="f">Local<input type="text" data-k="local" value="${esc(R.local)}" placeholder="Ex.: Est. 93 a 100 – camada 02"></label>
      <label class="f">Item do PIT<input type="text" data-k="pit" value="${esc(R.pit)}"></label>
      <label class="f">Início<input type="date" data-k="inicio" value="${esc(R.inicio)}"></label>
      <label class="f">Término<input type="date" data-k="termino" value="${esc(R.termino)}"></label>
    </div>
    <p class="hint">Modelo ${f.code} · Rev. ${f.rev} · ${f.data}. Nº da ficha: <b>${esc(R.num)}</b></p>
  </section>
  <section class="sec"><h3><span>2</span> Colunas de inspeção</h3>
    <p class="hint">A FIS tem ${NC} colunas: use uma por local, camada ou data inspecionada (ex.: "Est. 93", "LE", "19/12").</p>
    <div class="row"><label class="f" style="width:150px">Quantas colunas<select id="ncol">${[1,2,3,4,5,6,7].map(n => `<option ${R.ncol === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="grid2" id="cols" style="margin-top:8px"></div>
  </section>
  <section class="sec"><h3><span>3</span> Verificação</h3>
    <div class="colbar" id="colbar"></div>
    <div class="row" style="margin:8px 0"><button class="btn s" id="allA">Marcar vazios como A</button><span class="hint">A = Aprovado · R = Reprovado · N/A = Não se aplica · AR = Aprovado após reinspeção</span></div>
    <div id="cks"></div>
  </section>
  <section class="sec"><h3><span>4</span> Fotos</h3>
    <div class="row" style="margin-bottom:10px">
      <label class="btn p">📷 Tirar foto<input type="file" accept="image/*" capture="environment" id="cam" hidden></label>
      <label class="btn">Da galeria<input type="file" accept="image/*" multiple id="gal" hidden></label>
      <span class="hint">As fotos saem no relatório fotográfico junto com a FIS.</span>
    </div>
    <div class="photos" id="photos"></div>
  </section>
  <section class="sec"><h3><span>5</span> Observação</h3>
    <textarea data-k="obs" placeholder="Pendências, nº de laudos, NF, FVM, referência de projeto…">${esc(R.obs)}</textarea>
  </section>
  <section class="sec"><h3><span>6</span> Assinaturas</h3>
    <div class="sigs" id="sigs"></div>
    <p class="hint">Assine com o dedo na tela ou deixe em branco para assinar à caneta no papel.</p>
  </section>
  <section class="sec"><h3><span>7</span> Finalizar</h3>
    <div class="row">
      <label class="f" style="width:170px">Situação<select data-k="status"><option ${R.status === 'Rascunho' ? 'selected' : ''}>Rascunho</option><option ${R.status === 'Concluída' ? 'selected' : ''}>Concluída</option></select></label>
      <button class="btn k" id="prt">🖨 Imprimir / PDF</button>
      <button class="btn" id="dup">Duplicar</button>
      <button class="btn d" id="delf">Excluir</button>
    </div>
    <p class="hint">No celular: Imprimir → "Salvar como PDF". O PDF sai em A4 deitado, no layout da FIS, com o relatório fotográfico.</p>
  </section>`;
  view.querySelectorAll('[data-k]').forEach(e => e.addEventListener('input', () => { R[e.dataset.k] = e.value; save(); }));
  $('#ncol').onchange = e => { R.ncol = +e.target.value; if (col >= R.ncol) col = 0; save(); drawCols(); drawBar(); drawCks(); };
  $('#allA').onclick = () => { R.res.forEach(r => { if (!r[col]) r[col] = 'A'; }); save(); drawCks(); };
  $('#cam').onchange = e => addPhotos(e.target.files, e.target);
  $('#gal').onchange = e => addPhotos(e.target.files, e.target);
  $('#prt').onclick = () => printFis(R.id);
  $('#dup').onclick = dup; $('#delf').onclick = delFis;
  drawCols(); drawBar(); drawCks(); drawPhotos(); drawSigs();
}
function drawCols() {
  $('#cols').innerHTML = Array.from({length: R.ncol}, (_, i) => `<label class="f">Coluna ${i + 1}<input type="text" data-col="${i}" value="${esc(R.cols[i])}" placeholder="Local / camada / data"></label>`).join('');
  $('#cols').querySelectorAll('[data-col]').forEach(e => e.oninput = () => { R.cols[+e.dataset.col] = e.value; save(); drawBar(); });
}
const colName = i => R.cols[i] || ('Coluna ' + (i + 1));
function drawBar() {
  $('#colbar').innerHTML = R.ncol > 1 ? Array.from({length: R.ncol}, (_, i) => `<button data-cb="${i}" class="${i === col ? 'on' : ''}">${esc(colName(i))}</button>`).join('') : '';
  $('#colbar').querySelectorAll('[data-cb]').forEach(b => b.onclick = () => { col = +b.dataset.cb; drawBar(); drawCks(); });
}
function drawCks() {
  const f = formOf(R.code);
  $('#cks').innerHTML = f.items.map((it, i) => {
    const v = R.res[i][col], oth = R.ncol > 1 ? R.res[i].slice(0, R.ncol).map((x, j) => j === col ? '' : `<span>${esc(colName(j))}: ${x || '–'}</span>`).join('') : '';
    return `<div class="ck" data-i="${i}"><div class="q"><i>${i + 1}</i><span>${esc(it[0])}</span></div>
      <div class="m">${esc(it[1])} · Tolerância: ${esc(it[2])}</div>
      <div class="seg">${STS.map(s => `<button class="${s.replace('/', '')} ${v === s ? 'on' : ''}" data-s="${s}" aria-pressed="${v === s}">${s}</button>`).join('')}<button class="ob" data-o>${R.iobs[i] ? 'Obs. ✎' : '+ Obs.'}</button></div>
      ${oth ? `<div class="others">${oth}</div>` : ''}
      <div class="iobs" ${R.iobs[i] ? '' : 'hidden'}><input type="text" value="${esc(R.iobs[i])}" placeholder="Observação deste item"></div></div>`;
  }).join('');
}
$('#view').addEventListener('click', e => {
  const s = e.target.closest('.seg [data-s]');
  if (s) { const ck = s.closest('.ck'), i = +ck.dataset.i; R.res[i][col] = R.res[i][col] === s.dataset.s ? '' : s.dataset.s; save();
    ck.querySelectorAll('[data-s]').forEach(b => { const on = R.res[i][col] === b.dataset.s; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); return; }
  const o = e.target.closest('.seg [data-o]');
  if (o) { const box = o.closest('.ck').querySelector('.iobs'); box.hidden = false; box.querySelector('input').focus(); }
});
$('#view').addEventListener('input', e => {
  const ck = e.target.closest('.iobs'); if (!ck) return;
  const i = +ck.closest('.ck').dataset.i; R.iobs[i] = e.target.value; save();
  ck.closest('.ck').querySelector('[data-o]').textContent = R.iobs[i] ? 'Obs. ✎' : '+ Obs.';
});

/* ---------- fotos ---------- */
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, {imageOrientation: 'from-image'}); } catch (e) { bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
  const M = 1600, k = Math.min(1, M / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', 0.82));
}
async function addPhotos(files, input) {
  if (!files || !files.length) return;
  const have = (await photosOf(R.id)).length; let n = 0;
  toast('Processando fotos…');
  for (const file of files) {
    try { const blob = await shrink(file);
      await put('photos', {id: uid(), fisId: R.id, blob, caption: '', item: -1, ord: have + n, ts: file.lastModified || Date.now()}); n++; }
    catch (e) { toast('Uma foto não pôde ser lida.'); }
  }
  input.value = ''; drawPhotos(); toast(n + (n === 1 ? ' foto adicionada' : ' fotos adicionadas'));
}
let urls = [];
async function drawPhotos() {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  const ps = await photosOf(R.id), f = formOf(R.code);
  $('#photos').innerHTML = ps.length ? ps.map((p, k) => { const u = URL.createObjectURL(p.blob); urls.push(u);
    return `<div class="ph" data-p="${p.id}"><img src="${u}" alt="Foto ${k + 1}"><div class="pb">
      <input type="text" data-pc value="${esc(p.caption)}" placeholder="Legenda da foto ${k + 1}">
      <select data-pi><option value="-1">Item: geral</option>${f.items.map((it, i) => `<option value="${i}" ${p.item === i ? 'selected' : ''}>Item ${i + 1}</option>`).join('')}</select>
      <button class="x" data-px>Excluir foto</button></div></div>`; }).join('') : '<p class="hint">Nenhuma foto ainda.</p>';
}
$('#view').addEventListener('change', async e => {
  const ph = e.target.closest('.ph'); if (!ph) return;
  const p = await get('photos', ph.dataset.p); if (!p) return;
  if (e.target.matches('[data-pc]')) p.caption = e.target.value;
  if (e.target.matches('[data-pi]')) p.item = +e.target.value;
  await put('photos', p);
});
$('#view').addEventListener('click', async e => {
  const x = e.target.closest('[data-px]'); if (!x) return;
  const id = x.closest('.ph').dataset.p;
  const m = modal(`<h3>Excluir esta foto?</h3><div class="row"><button class="btn d" id="yes">Excluir</button><button class="btn" id="no">Cancelar</button></div>`);
  m.querySelector('#no').onclick = closeModal;
  m.querySelector('#yes').onclick = async () => { await del('photos', id); closeModal(); drawPhotos(); };
});

/* ---------- assinaturas ---------- */
const SIG = [['prep', 'Responsável pelo preenchimento (Impax)'], ['eng', 'Engenheiro responsável (Impax)'], ['fisc', 'Fiscalização']];
function drawSigs() {
  $('#sigs').innerHTML = SIG.map(([k, t]) => { const s = R.sig[k];
    return `<div class="card" data-sg="${k}"><b style="font-size:14px">${t}</b>
      <label class="f" style="margin-top:6px">Nome<input type="text" data-sn value="${esc(s.nome)}"></label>
      <label class="f" style="margin-top:6px">Data<input type="date" data-sd value="${esc(s.data)}"></label>
      <div class="sigimg" style="margin-top:8px">${s.img ? `<img src="${s.img}" alt="Assinatura">` : 'Sem assinatura (assinar no papel)'}</div>
      <div class="row" style="margin-top:6px"><button class="btn s p" data-sa>Assinar na tela</button>${s.img ? '<button class="btn s" data-sc>Limpar</button>' : ''}</div></div>`; }).join('');
  $('#sigs').querySelectorAll('[data-sg]').forEach(c => { const k = c.dataset.sg;
    c.querySelector('[data-sn]').oninput = e => { R.sig[k].nome = e.target.value; save(); };
    c.querySelector('[data-sd]').oninput = e => { R.sig[k].data = e.target.value; save(); };
    c.querySelector('[data-sa]').onclick = () => signPad(k);
    const cl = c.querySelector('[data-sc]'); if (cl) cl.onclick = () => { R.sig[k].img = ''; save(); drawSigs(); }; });
}
function signPad(k) {
  const m = modal(`<h3>${SIG.find(s => s[0] === k)[1]}</h3><p class="hint">Assine com o dedo dentro do quadro.</p><canvas class="pad" id="pad"></canvas>
    <div class="row" style="margin-top:10px"><button class="btn p" id="ok">Salvar assinatura</button><button class="btn" id="clr">Limpar</button><button class="btn" id="cn">Cancelar</button></div>`);
  const c = m.querySelector('#pad'), r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  c.width = r.width * dpr; c.height = r.height * dpr; const g = c.getContext('2d'); g.scale(dpr, dpr);
  g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a8a';
  let draw = false, used = false;
  const pt = e => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = e => { draw = true; used = true; c.setPointerCapture(e.pointerId); const [x, y] = pt(e); g.beginPath(); g.moveTo(x, y); };
  c.onpointermove = e => { if (!draw) return; const [x, y] = pt(e); g.lineTo(x, y); g.stroke(); };
  c.onpointerup = c.onpointercancel = () => { draw = false; };
  m.querySelector('#clr').onclick = () => { g.clearRect(0, 0, c.width, c.height); used = false; };
  m.querySelector('#cn').onclick = closeModal;
  m.querySelector('#ok').onclick = () => { if (!used) { toast('Assine antes de salvar.'); return; }
    R.sig[k].img = c.toDataURL('image/png'); if (!R.sig[k].data) R.sig[k].data = today(); save(true); closeModal(); drawSigs(); };
}

/* ---------- duplicar / excluir ---------- */
async function dup() {
  const f = formOf(R.code); CFG.seq[R.code] = (CFG.seq[R.code] || 0) + 1; await saveCfg();
  const n = JSON.parse(JSON.stringify(R)); Object.assign(n, {id: uid(), num: short(R.code) + '-' + String(CFG.seq[R.code]).padStart(3, '0'), status: 'Rascunho', created: Date.now(), updated: Date.now(),
    res: f.items.map(() => Array(NC).fill('')), iobs: f.items.map(() => ''), sig: {prep: {nome: R.sig.prep.nome, data: '', img: ''}, eng: {nome: R.sig.eng.nome, data: '', img: ''}, fisc: {nome: R.sig.fisc.nome, data: '', img: ''}}, inicio: today(), termino: ''});
  await put('fis', n); toast('Ficha duplicada (sem marcações, fotos e assinaturas).'); edit(n.id);
}
function delFis() {
  const m = modal(`<h3>Excluir a ficha ${esc(R.num)}?</h3><p class="hint">As fotos dela também serão apagadas deste aparelho.</p><div class="row"><button class="btn d" id="yes">Excluir</button><button class="btn" id="no">Cancelar</button></div>`);
  m.querySelector('#no').onclick = closeModal;
  m.querySelector('#yes').onclick = async () => { for (const p of await photosOf(R.id)) await del('photos', p.id); await del('fis', R.id); closeModal(); toast('Ficha excluída.'); home(); };
}

/* ---------- impressão no layout oficial ---------- */
async function printFis(id) {
  await save(true);
  const r = await get('fis', id), f = formOf(r.code), ps = await photosOf(id);
  const pu = ps.map(p => URL.createObjectURL(p.blob));
  const head = `<table class="hd"><colgroup><col style="width:22%"><col><col style="width:13%"></colgroup><tr>
    <td class="c"><img src="logo.png" alt="IMPAX"></td><td class="tt">FICHA DE INSPEÇÃO DE SERVIÇO (FIS)<br>${esc(f.title)}</td>
    <td class="cd">${f.code}<br>Rev. ${f.rev}<br>Data: ${f.data}</td></tr></table>`;
  const ncols = NC, cw = 5.3;
  const rowsHtml = f.items.map((it, i) => `<tr><td>${esc(it[0])}</td><td class="c">${esc(it[1])}</td><td class="c">${esc(it[2])}</td>
    ${Array.from({length: ncols}, (_, j) => `<td class="st">${esc(j < r.ncol ? r.res[i][j] : '')}</td>`).join('')}<td class="ob">${esc(r.iobs[i])}</td></tr>`).join('');
  const sig = k => { const s = r.sig[k]; return `${s.img ? `<img src="${s.img}" alt="">` : ''}${esc(s.nome)}`; };
  const page1 = `<section class="pg">${head}
    <table><colgroup><col style="width:55%"><col></colgroup><tr><td><b>OBRA:</b> ${esc(r.obra)}</td><td><b>ATIVO:</b> ${esc(r.ativo)}</td></tr>
    <tr><td colspan="2">Preencher com: <b>N/A</b> – Não se aplica | <b>A</b> – Aprovado | <b>R</b> – Reprovado | <b>AR</b> - Aprovado após reinspeção &nbsp;&nbsp;·&nbsp;&nbsp; <b>Nº:</b> ${esc(r.num)}${r.pit ? ' &nbsp;·&nbsp; <b>PIT:</b> ' + esc(r.pit) : ''}</td></tr></table>
    <table><colgroup><col style="width:28%"><col style="width:9.5%"><col style="width:6.5%">${Array.from({length: ncols}, () => `<col style="width:${cw}%">`).join('')}<col></colgroup>
    <tr><th rowspan="3">Descrição da fase do serviço</th><th rowspan="3">Método de inspeção</th><th rowspan="3"><span class="vt">Tolerância</span></th>
      <td colspan="3" style="text-align:left"><b>Início:</b> ${esc(fmtD(r.inicio))}</td><td colspan="${ncols - 3}" style="text-align:left"><b>Término:</b> ${esc(fmtD(r.termino))}</td><th rowspan="3">Observação</th></tr>
    <tr><td colspan="${ncols}" style="text-align:left"><b>Local:</b> ${esc(r.local)}</td></tr>
    <tr>${Array.from({length: ncols}, (_, j) => `<td class="c" style="font-size:7pt">${esc(j < r.ncol ? r.cols[j] : '')}</td>`).join('')}</tr>
    ${rowsHtml}</table>
    <div class="blk"><table style="margin-top:1.5mm"><tr><td style="height:9mm;vertical-align:top"><b>Observação:</b> ${esc(r.obs)}${ps.length ? ` <i>(Relatório fotográfico anexo: ${ps.length} foto${ps.length > 1 ? 's' : ''})</i>` : ''}</td></tr></table>
    <table class="sg" style="margin-top:1.5mm"><tr><th>RESPONSÁVEL PELO PREENCHIMENTO (IMPAX)</th><th>ENGENHEIRO RESPONSÁVEL (IMPAX)</th><th>FISCALIZAÇÃO</th></tr>
    <tr><td>${sig('prep')}</td><td>${sig('eng')}</td><td>${sig('fisc')}</td></tr>
    <tr><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.prep.data))}</td><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.eng.data))}</td><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.fisc.data))}</td></tr></table></div>
    <div class="rf"><span>${esc(r.num)} · ${esc(r.local)}</span><span>Página 1</span></div></section>`;
  let pages = '';
  for (let k = 0; k < ps.length; k += 4) {
    const grp = ps.slice(k, k + 4);
    pages += `<section class="pg">${head}
      <table><tr><td><b>RELATÓRIO FOTOGRÁFICO</b> · FIS nº ${esc(r.num)} · ${esc(r.ativo)} · ${esc(r.local)}</td></tr></table>
      <div class="ph2">${grp.map((p, j) => { const n = k + j + 1, d = new Date(p.ts);
        return `<figure><img src="${pu[k + j]}" alt=""><figcaption><b>Foto ${n}</b>${p.item >= 0 ? ' · Item ' + (p.item + 1) + ' – ' + esc(f.items[p.item][0]) : ''}${p.caption ? '<br>' + esc(p.caption) : ''}<br>${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}</figcaption></figure>`; }).join('')}</div>
      <div class="rf"><span>${esc(r.num)} · ${esc(r.local)}</span><span>Página ${2 + k / 4}</span></div></section>`;
  }
  const P = $('#print'); P.innerHTML = page1 + pages;
  await Promise.all([...P.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(res => { im.onload = im.onerror = res; })));
  const done = () => { P.innerHTML = ''; pu.forEach(u => URL.revokeObjectURL(u)); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  try { window.print(); } catch (e) { toast('Este navegador não deixou imprimir.'); }
}

/* ---------- configurações e backup ---------- */
async function settings() {
  bar('Configurações', 'Padrões e backup', home);
  view.innerHTML = `
  <section class="sec"><h3>Padrões das novas fichas</h3>
    <div class="grid2">
      <label class="f">Obra<input type="text" id="cObra" value="${esc(CFG.obra)}"></label>
      <label class="f">Ativo padrão<input type="text" id="cAtivo" value="${esc(CFG.ativo)}"></label>
      <label class="f">Responsável pelo preenchimento<input type="text" id="cPrep" value="${esc(CFG.prep)}"></label>
      <label class="f">Engenheiro responsável<input type="text" id="cEng" value="${esc(CFG.eng)}"></label>
      <label class="f">Fiscalização (Vale)<input type="text" id="cFisc" value="${esc(CFG.fisc)}"></label>
    </div><button class="btn p" id="cSave" style="margin-top:10px">Salvar padrões</button></section>
  <section class="sec"><h3>Backup</h3>
    <p class="hint">Tudo fica guardado só neste aparelho. Faça backup com frequência e guarde o arquivo no computador ou no SharePoint.</p>
    <div class="row"><button class="btn k" id="bExp">Exportar backup (.json)</button><label class="btn">Importar backup<input type="file" accept=".json,application/json" id="bImp" hidden></label></div>
    <p class="hint" id="bInfo"></p></section>
  <section class="sec"><h3>Instalar no celular</h3>
    <p class="hint">Android (Chrome): menu ⋮ → "Instalar app" ou "Adicionar à tela inicial". iPhone (Safari): botão Compartilhar → "Adicionar à Tela de Início". Depois de instalado e aberto uma vez com internet, funciona offline.</p>
    <p class="hint">IPX FIS · modelos IPX-SGQ-PO.04 · by WGNR</p></section>`;
  $('#cSave').onclick = async () => { Object.assign(CFG, {obra: $('#cObra').value, ativo: $('#cAtivo').value, prep: $('#cPrep').value, eng: $('#cEng').value, fisc: $('#cFisc').value}); await saveCfg(); toast('Padrões salvos.'); };
  const fl = await getAll('fis'), pl = await getAll('photos');
  $('#bInfo').textContent = `${fl.length} fichas e ${pl.length} fotos neste aparelho.`;
  $('#bExp').onclick = exportAll; $('#bImp').onchange = e => importAll(e.target.files[0]);
}
const b64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
async function exportAll() {
  toast('Gerando backup…');
  const fis = await getAll('fis'), photos = await getAll('photos');
  const out = {app: 'fis-impax', v: 1, at: new Date().toISOString(), cfg: CFG, fis, photos: await Promise.all(photos.map(async p => ({...p, blob: await b64(p.blob)})))};
  const blob = new Blob([JSON.stringify(out)], {type: 'application/json'}), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `backup_FIS_${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function importAll(file) {
  if (!file) return;
  try {
    const d = JSON.parse(await file.text()); if (d.app !== 'fis-impax') throw 0;
    for (const f of d.fis) await put('fis', f);
    for (const p of d.photos) { const blob = await (await fetch(p.blob)).blob(); await put('photos', {...p, blob}); }
    for (const [k, v] of Object.entries(d.cfg.seq || {})) CFG.seq[k] = Math.max(CFG.seq[k] || 0, v); await saveCfg();
    toast(`Importado: ${d.fis.length} fichas e ${d.photos.length} fotos.`); settings();
  } catch (e) { toast('Arquivo de backup inválido.'); }
}

/* ---------- início ---------- */
$('#cfgBtn').onclick = settings;
(async () => {
  try { DB = await open(); const c = await get('kv', 'cfg'); if (c) CFG = Object.assign(CFG, c); else await saveCfg(); }
  catch (e) { view.innerHTML = '<p class="empty">Este navegador bloqueou o armazenamento local. Abra pelo Chrome ou Safari, fora da navegação anônima.</p>'; return; }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  home();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();

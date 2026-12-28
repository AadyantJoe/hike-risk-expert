// Интерфейс экспертной системы
(function () {
'use strict';
let lang = 'ru';
let last = null;
const $ = s => document.querySelector(s);
const t = k => (I18N[lang][k] !== undefined ? I18N[lang][k] : k);
const fl = id => { const base = id.replace('not:', ''); const f = KB.facts[base]; const txt = f ? f[lang] : base; return id.startsWith('not:') ? (lang === 'zh' ? '非 ' : lang === 'en' ? 'NOT ' : 'НЕ ') + txt : txt; };
const lvl = cf => Engine.level(KB, cf);
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const PRESETS = [KB.tests[1].in, KB.tests[2].in, KB.tests[3].in];

function readForm() {
  const fd = new FormData($('#form')); const o = {};
  for (const el of $('#form').elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'number' || el.type === 'range') o[el.name] = Number(el.value);
    else o[el.name] = el.value;
  }
  return o;
}
function writeForm(o) {
  for (const el of $('#form').elements) {
    if (!el.name || o[el.name] === undefined) continue;
    if (el.type === 'checkbox') el.checked = !!o[el.name]; else el.value = o[el.name];
  }
  refreshForm();
}
function refreshForm() {
  const o = readForm();
  document.querySelectorAll('.wateronly').forEach(e => e.style.display = o.type === 'foot' ? 'none' : '');
  document.querySelectorAll('output[data-for]').forEach(out => out.textContent = $('[name=' + out.dataset.for + ']').value);
  const rows = Object.entries(KB.fuzzy).filter(([id]) => !(id === 'cold_water' && o.type === 'foot')).map(([id, fz]) => {
    const mu = fz.fn(o[fz.input]);
    return `<div class="fz"><span>${esc(fl(id).split('(')[0])}</span><div class="bar"><i style="width:${mu * 100}%"></i></div><b>${mu.toFixed(2)}</b></div>`;
  }).join('');
  $('#fuzzy').innerHTML = `<div class="hint">${t('fuzzy_title')}</div>${rows}`;
}

function badge(cf) { const l = lvl(cf); return `<span class="badge" style="background:${l.color}">${l[lang]}</span>`; }

function run() {
  const input = Engine.inputsToFacts(readForm(), KB);
  const res = Engine.forward(KB, input);
  const s = Engine.summary(KB, res);
  last = { input, res, s };
  renderResult(); renderExplain();
  show('result');
}

function renderResult() {
  if (!last) { $('#result').innerHTML = `<p class="hint">${t('run')}</p>`; return; }
  const { s, res } = last; const L = s.overallLevel;
  const cats = s.cats.map(c => `<div class="cat"><div class="cname">${esc(fl(c.id))}</div><div class="bar big"><i style="width:${c.cf * 100}%;background:${c.level.color}"></i></div><div class="cval">${c.cf.toFixed(2)} ${badge(c.cf)}</div></div>`).join('');
  const list = (arr, cls) => arr.length ? `<ul class="${cls}">${arr.map(x => `<li><span>${esc(fl(x.id))}</span><em>CF ${x.cf.toFixed(2)}</em></li>`).join('')}</ul>` : `<p class="hint">${t('none')}</p>`;
  $('#result').innerHTML = `
    <div class="overall" style="border-color:${L.color}">
      <div><div class="hint">${t('overall')}</div><div class="big" style="color:${L.color}">${L[lang].toUpperCase()}</div><div class="hint">CF = ${s.overall.toFixed(2)} · ${t('fired')}: ${res.trace.length} · ${res.passes} ${t('passes')}</div></div>
      ${s.notRecommended ? `<div class="warn">⚠ ${t('not_rec')}</div>` : ''}
    </div>
    <h3>${t('categories')}</h3><div class="cats">${cats}</div>
    <div class="cols">
      <div><h3>${t('risks')}</h3>${list(s.risks.map(r => r), 'risks')}</div>
      <div><h3>${t('recs')}</h3>${list(s.recs, 'recs')}<h3>${t('routes')}</h3>${list(s.routes, 'routes')}</div>
    </div>`;
}

function renderExplain() {
  if (!last) { $('#explain').innerHTML = `<p class="hint">${t('run')}</p>`; return; }
  const rows = last.res.trace.map(x => `<tr><td>${x.pass}</td><td><b>${x.id}</b></td><td>${x.rule.if.map(c => esc(fl(c)) + (KB.facts[c.replace('not:', '')] && !c.startsWith('not:') ? ` <small>(${(last.res.facts[c] || 0).toFixed(2)})</small>` : '')).join(' <i>∧</i> ')}</td><td>${esc(fl(x.rule.then))}</td><td>${x.rule.cf}</td><td>${x.cfCond}</td><td>${x.cfOut}</td><td><b>${x.total.toFixed(2)}</b></td></tr>`).join('');
  $('#explain').innerHTML = `<p class="hint">${t('explain_intro')} CF(вклад) = CF(правила) × min(CF условий); CF₁ ⊕ CF₂ = CF₁ + CF₂·(1 − CF₁).</p>
  <table class="tbl"><thead><tr><th>${t('col_pass')}</th><th>${t('col_rule')}</th><th>${t('col_if')}</th><th>${t('col_then')}</th><th>${t('col_cf')}</th><th>${t('col_cfin')}</th><th>${t('col_cfout')}</th><th>${t('col_total')}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderTree(n) {
  if (n.rule) {
    return `<li class="${n.ok ? 'ok' : 'no'}"><span class="rl">${n.rule.id} (CF ${n.rule.cf}) → ${n.ok ? n.cf.toFixed(2) : '✗'}</span><ul>${n.children.map(renderTree).join('')}</ul></li>`;
  }
  const ok = n.cf >= Engine.TH;
  const tag = n.kind === 'input' ? ` <small>[${t('input_fact')}]</small>` : '';
  const kids = n.children && n.children.length ? `<ul>${n.children.map(renderTree).join('')}</ul>` : (n.kind === 'derived' ? ` <small>[${t('no_rules')}]</small>` : '');
  return `<li class="${ok ? 'ok' : 'no'}"><span class="fact">${esc(fl(n.fact))} = ${n.cf.toFixed(2)}${tag}</span>${kids}</li>`;
}
function prove() {
  const input = Engine.inputsToFacts(readForm(), KB);
  const g = $('#goal').value; const tree = Engine.backward(KB, input, g);
  const ok = tree.cf >= Engine.TH;
  $('#tree').innerHTML = `<div class="verdict ${ok ? 'ok' : 'no'}">${ok ? t('proved') : t('notproved')}: ${esc(fl(g))} (CF ${tree.cf.toFixed(2)})</div><ul class="tree">${renderTree(tree)}</ul>`;
}
function fillGoals() {
  const goals = Object.keys(KB.facts).filter(k => ['risk', 'cat'].includes(KB.facts[k].t));
  const cur = $('#goal').value;
  $('#goal').innerHTML = goals.map(g => `<option value="${g}">${esc(fl(g))}</option>`).join('');
  if (cur) $('#goal').value = cur;
}

function renderKB() {
  const cats = ['all', 'weather', 'terrain', 'bio', 'social', 'agg', 'rec', 'route'];
  const cur = $('#kbcat').value || 'all';
  $('#kbcat').innerHTML = cats.map(c => `<option value="${c}">${t(c === 'all' ? 'all' : 'c_' + c)}</option>`).join('');
  $('#kbcat').value = cur;
  const rules = KB.rules.filter(r => cur === 'all' || r.c === cur);
  $('#kbcount').textContent = `${rules.length} ${t('rules_n')}`;
  $('#kbtable').innerHTML = `<table class="tbl"><thead><tr><th>${t('col_rule')}</th><th>${t('col_if')}</th><th>${t('col_then')}</th><th>CF</th></tr></thead><tbody>${rules.map(r => `<tr><td><b>${r.id}</b></td><td>${r.if.map(c => esc(fl(c))).join(' <i>∧</i> ')}</td><td>${esc(fl(r.then))}</td><td>${r.cf}</td></tr>`).join('')}</tbody></table>`;
}

function renderCheck() {
  const c = Engine.checkKB(KB); const tests = Engine.runTests(KB);
  const acc = tests.filter(x => x.ok).length;
  const item = (label, arr, fmt = x => Array.isArray(x) ? x.join(' – ') : esc(x.fact ? x.rule + ': ' + x.fact : x)) => `<li><span>${label}</span><b class="${arr.length ? 'bad' : 'good'}">${arr.length ? arr.map(fmt).join('; ') : t('ok')}</b></li>`;
  const n = c.counts;
  $('#check').innerHTML = `<h3>${t('chk_title')}</h3>
   <div class="cols"><div><h4>${t('chk_counts')}</h4><ul class="plain">
     <li>${n.facts} ${t('c_facts')}: ${n.inputs} ${t('c_inputs')}, ${n.risks} ${t('c_risks')}, ${n.recs} ${t('c_recs')}, ${n.routes} ${t('c_routesn')}</li>
     <li>${n.rules} ${t('c_rules')}: ${Object.entries(c.byCat).map(([k, v]) => `${t('c_' + k)} – ${v}`).join(', ')}</li></ul></div>
   <div><h4>${t('chk_struct')}</h4><ul class="checks">
     ${item(t('s_unknown'), c.issues)}${item(t('s_unused'), c.unusedInputs)}${item(t('s_unreach'), c.unreachable)}${item(t('s_dead'), c.deadEnds)}${item(t('s_norec'), c.noRec)}${item(t('s_dup'), c.duplicates)}${item(t('s_cycles'), c.cycles)}
     <li><span>${t('s_comp')}</span><b class="info">${c.complementary.map(p => p.join('/')).join(', ')}</b></li></ul></div></div>
   <h4>${t('chk_tests')}</h4>
   <table class="tbl"><thead><tr><th>№</th><th>${t('t_name')}</th><th>${t('t_expect')}</th><th>${t('t_got')}</th><th>${t('t_cf')}</th><th></th></tr></thead><tbody>
   ${tests.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.name)}</td><td>${KB.levels.find(l => l.id === x.expect)[lang]}</td><td>${KB.levels.find(l => l.id === x.got)[lang]}</td><td>${x.cf.toFixed(2)}</td><td>${x.ok ? '✓' : '✗'}</td></tr>`).join('')}
   </tbody></table><p class="acc">${t('accuracy')}: <b>${acc} / ${tests.length} (${Math.round(acc / tests.length * 100)}%)</b></p>`;
}

function show(tab) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === tab));
  if (tab === 'kb') renderKB();
  if (tab === 'check') renderCheck();
}

function applyLang(l) {
  lang = l; document.documentElement.lang = l;
  document.querySelectorAll('[data-i]').forEach(e => e.textContent = t(e.dataset.i));
  document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === l));
  document.title = t('title');
  fillGoals(); refreshForm(); renderResult(); renderExplain(); renderKB(); renderCheck();
  try { localStorage.setItem('hike_lang', l); } catch (e) { }
}

document.querySelectorAll('.tab').forEach(b => b.onclick = () => show(b.dataset.tab));
document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => applyLang(b.dataset.lang));
document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { writeForm(PRESETS[+b.dataset.preset]); run(); });
$('#form').addEventListener('input', refreshForm);
$('#run').onclick = run;
$('#prove').onclick = prove;
$('#kbcat').onchange = renderKB;
let saved = 'ru'; try { saved = localStorage.getItem('hike_lang') || 'ru'; } catch (e) { }
const q = new URLSearchParams(location.search);
applyLang(q.get('lang') || saved);
if (q.get('preset')) { writeForm(PRESETS[+q.get('preset')]); run(); }
if (q.get('tab')) show(q.get('tab'));
if (q.get('goal')) { $('#goal').value = q.get('goal'); prove(); }
window.ES = { run, show, prove, writeForm, applyLang };
})();

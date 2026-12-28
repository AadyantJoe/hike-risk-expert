// Машина логического вывода: прямой и обратный вывод с коэффициентами уверенности
(function (root) {
'use strict';
const TH = 0.2; // порог: факт считается установленным, если CF >= TH

// Объединение коэффициентов уверенности (как в MYCIN): cf1 + cf2·(1 − cf1)
const combine = (a, b) => a + b * (1 - a);

// Перевод данных формы в исходные факты (чёткие – CF=1, нечёткие – CF=μ)
function inputsToFacts(inp, kb) {
  const f = {};
  const set = (id, v = 1) => { if (v >= TH) f[id] = Math.round(v * 100) / 100; };
  set('season_' + inp.season);
  if (inp.type === 'foot' || inp.type === 'combo') set('foot_route');
  if (inp.type === 'water' || inp.type === 'combo') set('water_route');
  if (inp.type !== 'foot' && inp.river && inp.river !== 'none') set('river_' + inp.river);
  if (inp.type !== 'foot' && inp.level === 'high') set('water_high');
  if (inp.type !== 'foot' && inp.level === 'low') set('water_low');
  if (inp.terrain === 'mountain') set('terrain_mountain');
  if (inp.terrain === 'hills') set('terrain_hills');
  if (inp.exp === 'novice') set('exp_novice');
  if (inp.exp === 'expert') set('exp_expert');
  if (inp.guide) set('guide');
  if (inp.group < 3) set('group_small');
  if (inp.group > 15) set('group_large');
  if (inp.children) set('children');
  if (inp.days >= 4) set('duration_long');
  if (inp.remote > 30) set('remote_far'); else if (inp.remote >= 10) set('remote_mid');
  if (!inp.signal) set('no_signal');
  if (inp.vaccinated) set('tick_vaccinated');
  if (inp.storm) set('forecast_storm');
  if (inp.first_aid) set('first_aid');
  if (inp.comm) set('comm_device');
  if (inp.jackets) set('life_jackets');
  if (inp.gps) set('maps_gps');
  for (const [id, fz] of Object.entries(kb.fuzzy)) {
    if (id === 'cold_water' && inp.type === 'foot') continue;
    set(id, fz.fn(Number(inp[fz.input])));
  }
  return f;
}

function condValue(c, facts) {
  if (c.startsWith('not:')) return (facts[c.slice(4)] || 0) >= TH ? 0 : 1;
  return facts[c] || 0;
}

// Прямой вывод (от данных к заключениям). Повторяем проходы до неподвижной точки:
// вклад правила = CF правила × min(CF условий); вклады в один факт объединяются.
function forward(kb, input) {
  let facts = { ...input };
  const trace = []; const firedAt = {};
  for (let pass = 1; pass <= 20; pass++) {
    const acc = {}; const contrib = {};
    for (const r of kb.rules) {
      const vals = r.if.map(c => condValue(c, facts));
      const m = Math.min(...vals);
      if (m < TH) continue;
      const v = r.cf * m;
      acc[r.then] = acc[r.then] === undefined ? v : combine(acc[r.then], v);
      (contrib[r.then] = contrib[r.then] || []).push({ rule: r, v, m });
      if (!firedAt[r.id]) firedAt[r.id] = pass;
    }
    const next = { ...input };
    for (const [k, v] of Object.entries(acc)) next[k] = Math.round(v * 100) / 100;
    const same = Object.keys(next).length === Object.keys(facts).length && Object.keys(next).every(k => next[k] === facts[k]);
    facts = next;
    if (same) { // фиксируем трассу по последнему проходу
      for (const [fact, list] of Object.entries(contrib)) for (const c of list)
        trace.push({ id: c.rule.id, pass: firedAt[c.rule.id], rule: c.rule, cfCond: Math.round(c.m * 100) / 100, cfOut: Math.round(c.v * 100) / 100, fact, total: facts[fact] });
      trace.sort((a, b) => a.pass - b.pass || a.id.localeCompare(b.id));
      return { facts, trace, passes: pass };
    }
  }
  return { facts, trace, passes: 20 };
}

function level(kb, cf) { return kb.levels.find(l => cf < l.max) || kb.levels[kb.levels.length - 1]; }

// Итоговая оценка: уровень по максимальной категории; «поход не рекомендуется» → критический
function summary(kb, res) {
  const f = res.facts;
  const cats = ['cat_weather', 'cat_terrain', 'cat_bio', 'cat_social'].map(id => ({ id, cf: f[id] || 0, level: level(kb, f[id] || 0) }));
  let overall = Math.max(...cats.map(c => c.cf));
  if ((f.trip_not_recommended || 0) >= 0.6) overall = Math.max(overall, 0.85);
  const pick = t => Object.keys(f).filter(k => kb.facts[k] && kb.facts[k].t === t).sort((a, b) => f[b] - f[a]).map(id => ({ id, cf: f[id] }));
  return { cats, overall, overallLevel: level(kb, overall), risks: pick('risk'), recs: pick('rec'), routes: pick('route'), notRecommended: (f.trip_not_recommended || 0) >= 0.6 };
}

// Обратный вывод (от цели к данным): доказать гипотезу, построив дерево вывода
function backward(kb, input, goal, depth = 0, seen = new Set()) {
  if (goal.startsWith('not:')) {
    const sub = backward(kb, input, goal.slice(4), depth + 1, seen);
    return { fact: goal, cf: sub.cf >= TH ? 0 : 1, kind: 'not', children: [sub] };
  }
  if (kb.facts[goal] && kb.facts[goal].t === 'input') return { fact: goal, cf: input[goal] || 0, kind: 'input', children: [] };
  if (seen.has(goal)) return { fact: goal, cf: 0, kind: 'cycle', children: [] };
  const rules = kb.rules.filter(r => r.then === goal);
  const node = { fact: goal, cf: 0, kind: 'derived', children: [] };
  const s2 = new Set(seen); s2.add(goal);
  for (const r of rules) {
    const subs = r.if.map(c => backward(kb, input, c, depth + 1, s2));
    const m = Math.min(...subs.map(s => s.cf));
    const ok = m >= TH; const v = ok ? r.cf * m : 0;
    if (ok) node.cf = node.cf ? combine(node.cf, v) : v;
    node.children.push({ rule: r, ok, cf: Math.round(v * 100) / 100, children: subs });
  }
  node.cf = Math.round(node.cf * 100) / 100;
  return node;
}

// Проверка полноты и непротиворечивости базы знаний
function checkKB(kb) {
  const issues = []; const F = kb.facts; const R = kb.rules;
  const used = new Set(); const concl = new Set();
  for (const r of R) {
    r.if.forEach(c => { const id = c.replace('not:', ''); used.add(id); if (!F[id]) issues.push({ type: 'unknown', rule: r.id, fact: id }); });
    concl.add(r.then);
    if (!F[r.then]) issues.push({ type: 'unknown', rule: r.id, fact: r.then });
    if (F[r.then] && F[r.then].t === 'input') issues.push({ type: 'input_conclusion', rule: r.id, fact: r.then });
  }
  const unusedInputs = Object.keys(F).filter(k => F[k].t === 'input' && !used.has(k));
  const unreachable = Object.keys(F).filter(k => F[k].t !== 'input' && !concl.has(k));
  const deadEnds = Object.keys(F).filter(k => F[k].t === 'risk' && !R.some(r => r.if.includes(k)));
  // покрытие рисков рекомендациями: от каждого риска должен вести путь вывода к рекомендации
  const reachRec = (k, seen = new Set()) => { if (seen.has(k)) return false; seen.add(k); return R.some(r => r.if.includes(k) && (F[r.then] && (F[r.then].t === 'rec' || F[r.then].t === 'route' || reachRec(r.then, seen)))); };
  const noRec = Object.keys(F).filter(k => F[k].t === 'risk' && !reachRec(k));
  // дубликаты и противоречия: одинаковые условия
  const dup = []; const contra = [];
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j];
    const sa = [...a.if].sort().join('&'), sb = [...b.if].sort().join('&');
    if (sa === sb && a.then === b.then) dup.push([a.id, b.id]);
    // противоречие: условия одного правила включают X, другого – not:X, а остальные условия совпадают и заключение одинаковое с разным CF
    const ra = a.if.filter(c => !c.startsWith('not:')), rb = b.if.filter(c => !c.startsWith('not:'));
    // взаимоисключающие пары (X / not:X) с одним заключением – допустимы, выводятся как информация
    if (a.then === b.then && (a.if.some(c => b.if.includes('not:' + c)) || b.if.some(c => a.if.includes('not:' + c)))) contra.push([a.id, b.id]);
    // противоречие: одинаковые условия, но заключения помечены как несовместимые
    if (sa === sb && a.then !== b.then && kb.exclusive && kb.exclusive.some(p => p.includes(a.then) && p.includes(b.then))) dup.push([a.id, b.id, 'conflict']);
  }
  // циклы
  const graph = {}; R.forEach(r => r.if.forEach(c => { const id = c.replace('not:', ''); (graph[id] = graph[id] || []).push(r.then); }));
  const cycles = []; const state = {};
  const dfs = (n, path) => { state[n] = 1; for (const m of graph[n] || []) { if (state[m] === 1) cycles.push([...path, m].join(' → ')); else if (!state[m]) dfs(m, [...path, m]); } state[n] = 2; };
  Object.keys(graph).forEach(n => { if (!state[n]) dfs(n, [n]); });
  const counts = { facts: Object.keys(F).length, inputs: Object.keys(F).filter(k => F[k].t === 'input').length, risks: Object.keys(F).filter(k => F[k].t === 'risk').length, recs: Object.keys(F).filter(k => F[k].t === 'rec').length, routes: Object.keys(F).filter(k => F[k].t === 'route').length, rules: R.length };
  const byCat = {}; R.forEach(r => byCat[r.c] = (byCat[r.c] || 0) + 1);
  return { issues, unusedInputs, unreachable, deadEnds, duplicates: dup, complementary: contra, cycles, counts, byCat, noRec };
}

function runTests(kb) {
  return kb.tests.map(t => {
    const res = forward(kb, inputsToFacts(t.in, kb)); const s = summary(kb, res);
    return { name: t.name, expect: t.expect, got: s.overallLevel.id, cf: Math.round(s.overall * 100) / 100, ok: s.overallLevel.id === t.expect, rules: res.trace.length };
  });
}

const API = { TH, combine, inputsToFacts, forward, summary, backward, checkKB, runTests, level };
if (typeof module !== 'undefined') module.exports = API; else root.Engine = API;
})(this);

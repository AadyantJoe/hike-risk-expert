// Проверка базы знаний и контрольных примеров из командной строки: node test.js
const KB = require('./kb.js'), E = require('./engine.js');
const c = E.checkKB(KB);
console.log('Состав БЗ:', c.counts);
console.log('Ошибки ссылок:', c.issues.length, '| неиспользуемые факты:', c.unusedInputs.length, '| недостижимые:', c.unreachable.length, '| циклы:', c.cycles.length);
const t = E.runTests(KB);
t.forEach((x, i) => console.log(`${x.ok ? '✓' : '✗'} ${i + 1}. ${x.name}: эксперт=${x.expect}, система=${x.got} (CF ${x.cf})`));
console.log(`Совпадение: ${t.filter(x => x.ok).length}/${t.length}`);

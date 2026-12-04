/* 富文本笔记 H1/H2 样式同源回归：
   覆盖 笔记页批注 / 真题页题卡笔记 / 分类页题卡笔记 / 拼卷备注。
   要求同一套编辑器与渲染器用同一条 CSS 规则组（含 base 字号）。 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'pwa', 'css');
const notes = fs.readFileSync(path.join(root, 'notes.css'), 'utf8');
const exam = fs.readFileSync(path.join(root, 'exam.css'), 'utf8');
const cat = fs.readFileSync(path.join(root, 'category.css'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('OK   ' + name); } else { fail++; console.log('FAIL ' + name); } }
function re(src, pat) { return pat.test(src); }

// ===== 笔记页批注：编辑 / 预览 / 渲染 三处同源 =====
ok('笔记页 H1 三态同源', re(notes, /\.ann-text h1,\s*\.ann-edit h1,\s*\.ann-preview h1\s*\{/));
ok('笔记页 H2 三态同源', re(notes, /\.ann-text h2,\s*\.ann-edit h2,\s*\.ann-preview h2\s*\{/));
ok('笔记页粗体三态同源', re(notes, /\.ann-text b,\s*\.ann-edit b,\s*\.ann-preview b/));
ok('笔记页斜体三态同源', re(notes, /\.ann-text i,\s*\.ann-edit i,\s*\.ann-preview i/));
const annEditBase = (notes.match(/\.ann-edit \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
const annPvBase = (notes.match(/\.ann-preview \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
const annBoxBase = (notes.match(/\.ann-box \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
ok('笔记页 编辑/预览/渲染 base 一致', annEditBase === annPvBase && annPvBase === annBoxBase,
   [annEditBase, annPvBase, annBoxBase].join('/'));

// ===== 真题页题卡笔记：编辑 / 渲染同源 =====
ok('真题页 H1 编辑/渲染同源', re(exam, /\.q-note-preview h1,\s*\.q-note-input h1\s*\{/));
ok('真题页 H2 编辑/渲染同源', re(exam, /\.q-note-preview h2,\s*\.q-note-input h2\s*\{/));
const exInputBase = (exam.match(/\.q-note \.q-note-input \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
const exPvBase = (exam.match(/\.q-note-preview \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
ok('真题页 编辑/渲染 base 一致', exInputBase === exPvBase, [exInputBase, exPvBase].join('/'));

// ===== 分类页题卡笔记：base 与真题页同源（分类页继承 exam.css 标题规则） =====
const catInputBase = (cat.match(/\.q-note-input \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
ok('分类页笔记 base 与真题页一致', catInputBase === exPvBase, [catInputBase, exPvBase].join('/'));

// ===== 拼卷备注：编辑 / 只读展示同源 =====
const ppEditBase = (cat.match(/\.pp-note-input \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
const ppViewBase = (cat.match(/\.pp-note-view \{[\s\S]*?font-size:\s*([\d.]+)px/) || [])[1];
ok('拼卷备注 编辑/展示 base 一致', ppEditBase === ppViewBase, [ppEditBase, ppViewBase].join('/'));
const ppH1e = (cat.match(/\.pp-note-input h1 \{ font-size:\s*([\d.]+)px; margin:\s*([^;]+);/) || []).slice(1);
const ppH1v = (cat.match(/\.pp-note-body h1 \{ font-size:\s*([\d.]+)px; margin:\s*([^;]+);/) || []).slice(1);
ok('拼卷备注 H1 编辑/展示字号+边距一致', JSON.stringify(ppH1e) === JSON.stringify(ppH1v), [ppH1e, ppH1v]);
const ppH2e = (cat.match(/\.pp-note-input h2 \{ font-size:\s*([\d.]+)px; margin:\s*([^;]+);/) || []).slice(1);
const ppH2v = (cat.match(/\.pp-note-body h2 \{ font-size:\s*([\d.]+)px; margin:\s*([^;]+);/) || []).slice(1);
ok('拼卷备注 H2 编辑/展示字号+边距一致', JSON.stringify(ppH2e) === JSON.stringify(ppH2v), [ppH2e, ppH2v]);

// ===== 反向断言：三处都不该再有「只定义渲染态、编辑态掉回 UA」的老写法 =====
ok('[反向] 笔记页不再只定义 .ann-text h1', !re(notes, /\.ann-text h1 \{/));
ok('[反向] 真题页不再单独定义 .q-note-input h1', !re(exam, /^\.q-note-input h1 \{/m));
ok('[反向] 真题页不再单独定义 .q-note-input h2', !re(exam, /^\.q-note-input h2 \{/m));

console.log('\n富文本笔记标题 CSS：' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);

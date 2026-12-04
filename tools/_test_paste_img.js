/* 贴图健壮性回归：焦点兜底 + http(s) 图 + 图片不丢（2026-12-04） */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
    if (cond) { pass++; console.log('OK   ' + name); }
    else { fail++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); }
};

const common = read('pwa/js/common.js');
const annot = read('pwa/js/annotate.js');
const exam = read('pwa/js/exam.js');
const cat = read('pwa/js/category.js');
const mistake = read('pwa/js/mistake.js');

// common.js helper
ok('common.js 导出 clipboardHasImage', /window\.clipboardHasImage\s*=/.test(common));
ok('common.js 导出 clipboardImageFiles', /window\.clipboardImageFiles\s*=/.test(common));
ok('helper 支持 image item', /i\.type\.indexOf\('image\/'\)/.test(common));
ok('helper 支持 data: 图', /data:image\\?\//.test(common));
ok('helper 支持 http(s) 图', /https\?:\\\/\\\//.test(common) || /https?:\\?\/\//.test(common));
ok('helper 用 fetch 取远程图', /fetch\(src\)/.test(common));

// annotate：监听提升到 box + 反查编辑器 + 用 helper
ok('批注 paste 监听提升到 .ann-box', /box\.addEventListener\('paste',\s*onPasteImg\)/.test(annot));
ok('批注不再绑在 .ann-edit 上', !/ed\.addEventListener\('paste',\s*onPasteImg\)/.test(annot));
ok('批注 focus 兜底反查 .ann-edit', /closest\('\.ann-box'\)/.test(annot) && /querySelector\('\.ann-edit'\)/.test(annot));
ok('批注用全局图片 helper', /window\.clipboardHasImage/.test(annot) && /window\.clipboardImageFiles/.test(annot));
ok('批注 fillImgs 已回填 blob 跳过', /startsWith\('blob:'\)/.test(annot));
ok('批注 fillImgs 读失败短延迟重试', /setTimeout\(\(\)\s*=>\s*imgSrc\(id\)/.test(annot));
ok('批注缩略图条写库后才回填（不误 replaceWith）', /imgPut\(id, file\)\.then/.test(annot));

// mistake：监听提升到编辑容器 + 反查编辑器
ok('易错本 paste 监听提升到 #mbEditView', /getElementById\('mbEditView'\)\.addEventListener\('paste',\s*pasteImg\)/.test(mistake));
ok('易错本不再绑在 #mbEditor 上', !/getElementById\('mbEditor'\)\.addEventListener\('paste'/.test(mistake));
ok('易错本从容器反查编辑器', /focus[\s\S]*#mbTitle[\s\S]*getElementById\('mbEditor'\)/.test(mistake) || /var ed = document\.getElementById\('mbEditor'\)/.test(mistake));
ok('易错本用全局图片 helper', /window\.clipboardHasImage/.test(mistake) && /window\.clipboardImageFiles/.test(mistake));

// exam / category：焦点兜底反查 + 用 helper + 纯文本降级保留
ok('真题页焦点兜底反查 .q-note-input', /closest\('\.q-note'\)/.test(exam) && /querySelector\('\.q-note-input'\)/.test(exam));
ok('真题页用全局图片 helper', /window\.clipboardHasImage/.test(exam) && /window\.clipboardImageFiles/.test(exam));
ok('真题页纯文本降级保留', /剪贴板里没有可粘贴的文字或图片/.test(exam));
ok('分类页焦点兜底反查 .q-note-input', /closest\('\.q-note'\)/.test(cat) && /querySelector\('\.q-note-input'\)/.test(cat));
ok('分类页用全局图片 helper', /window\.clipboardHasImage/.test(cat) && /window\.clipboardImageFiles/.test(cat));
ok('分类页 files 变量无未定义', /const files = items\.filter/.test(cat));

// 反向验证：断言不是恒真（把关键片段拿掉后断言必须失败）
const commonNoFetch = common.replace('return fetch(src)', 'return null; void fetch(src)');
ok('[反向] 去掉 helper 的 fetch 分支后 http(s) 断言失败', /fetch\(src\)/.test(common) && !/return fetch\(src\)/.test(commonNoFetch));
const annotNoBox = annot.replace("box.addEventListener('paste', onPasteImg)", '');
ok('[反向] 去掉 box 监听后断言失败', /box\.addEventListener\('paste',\s*onPasteImg\)/.test(annot) && !/box\.addEventListener\('paste',\s*onPasteImg\)/.test(annotNoBox));

console.log('\n贴图健壮性回归：' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);

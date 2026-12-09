/* 考研数学真题 - 独立页面：套卷切换 + 逐题卡片 + 收藏（localStorage） */

const FAV_KEY = 'examFav';           // { 套卷id: [题no, ...] } 或 {'qid':1}
const FAV_ONLY_KEY = 'examFavOnly';  // 是否只看收藏
const EXAM_STATUS_KEY = 'examStatus';   // { qid: 'mastered' | 'unfamiliar' | 'unknown' }：掌握/不熟/不会三态标记（互斥）
const EXAM_POS_KEY = 'examLastPos';  // 刷新恢复上次位置：{paperId, no}
const REVIEW_KEY = 'examReview-';    // 试卷点评（按套卷 id 存）：examReview-{paperId}

let papers = [];
// 模拟卷复用 core_bank 的题时，linkedQid 指向题库原题主键；收藏/标记/笔记全部按该主键读写，
// 与分类页/核心题库真正同步。key = 本页 qid（卷id-题号），value = 统一主键。
let examLink = {};
let curPaper = null;
let favOnly = localStorage.getItem(FAV_ONLY_KEY) === '1';
let sideClosed = localStorage.getItem('examSideClosed') === '1';
let navCollapsed = localStorage.getItem('examNavCollapsed') === '1';

// ============ 收起/展开 ============
function toggleSide() {
    sideClosed = !sideClosed;
    localStorage.setItem('examSideClosed', sideClosed ? '1' : '0');
    const wrap = document.querySelector('.exam-wrap');
    const btn = document.getElementById('sideToggle');
    if (wrap) wrap.classList.toggle('side-closed', sideClosed);
    if (btn) btn.textContent = sideClosed ? '▶' : '◀';
}

function toggleFloatQ() {
    navCollapsed = !navCollapsed;
    localStorage.setItem('examNavCollapsed', navCollapsed ? '1' : '0');
    const fq = document.getElementById('floatQ');
    if (fq) fq.classList.toggle('collapsed', navCollapsed);
    // 新增：点击切换展开/收起态
    if (fq) fq.classList.toggle('expanded', !navCollapsed);
}

// ============ 收藏存储（按题唯一 id：套卷id-题号） ============
function favGet() {
    try { return JSON.parse(localStorage.getItem(FAV_KEY)) || {}; } catch (e) { return {}; }
}
function favSave(obj) {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(obj)); }
    catch (e) { console.error('收藏保存失败（可能超出存储配额）:', e); alert('收藏存储空间不足，保存失败。请清理部分收藏后重试。'); }
}
// ============ 掌握度标记（不熟/不会，互斥单选；与收藏独立） ============
function statusGet() {
    try { return JSON.parse(localStorage.getItem(EXAM_STATUS_KEY)) || {}; } catch (e) { return {}; }
}
function statusSave(obj) {
    try { localStorage.setItem(EXAM_STATUS_KEY, JSON.stringify(obj)); } catch (e) { }
}
function statusOf(qid) { return statusGet()[qid] || null; }
// 互斥切换：v='unfamiliar'|'unknown'；同值再次调用则清除（不熟 ⇄ 不会 ⇄ 无）
function toggleStatus(qid, v) {
    const s = statusGet();
    if (s[qid] === v) delete s[qid]; else s[qid] = v;
    statusSave(s);
    if (typeof markDaily === 'function') markDaily(qid, s[qid] || 'cleared');   // 每日做题
    return s[qid] || null;
}
function qidOf(paperId, no) {
    const k = paperId + '-' + no;
    return examLink[k] || k;
}
/** 一次性迁移：终极卷等模拟卷上线前用户可能已在新 qid 下写过笔记/收藏/标记；
 *  这里只搬到统一主键（目标为空才搬），旧键原样保留做备份，绝不覆盖已有内容。 */
function migrateMockLinkedKeys() {
    try {
        for (const oldKey in examLink) {
            const target = examLink[oldKey];
            if (!target || oldKey === target) continue;
            const nk = 'examNote-' + target, ok = 'examNote-' + oldKey;
            const nv = localStorage.getItem(nk), ov = localStorage.getItem(ok);
            if (ov && !nv) localStorage.setItem(nk, ov);
            const fav = favGet();
            if (fav[oldKey] && !fav[target]) { fav[target] = fav[oldKey]; favSave(fav); }
            const st = statusGet();
            if (st[oldKey] && !st[target]) { st[target] = st[oldKey]; statusSave(st); }
        }
    } catch (e) { console.error('模拟卷同题主键迁移失败', e); }
}
function isFav(qid) { return !!favGet()[qid]; }
function favTime(qid) {
    const v = favGet()[qid];
    return (v && typeof v === 'object') ? (v.t || 0) : 0;
}
function fmtFavTime(ts) {
    if (!ts) return '';
    const d = new Date(ts), p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function fmtFavShort(ts) {   // 星标旁的短日期：月-日
    if (!ts) return '';
    const d = new Date(ts), p = n => String(n).padStart(2, '0');
    return p(d.getMonth() + 1) + '-' + p(d.getDate());
}
// 一次性迁移：旧格式收藏（{qid:1}，无时间戳）补上「今天」的时间并写回存储
function migrateFavTimes() {
    const f = favGet();
    let changed = false;
    for (const k in f) {
        if (!f[k] || typeof f[k] !== 'object') { f[k] = { t: Date.now() }; changed = true; }
    }
    if (changed) favSave(f);
}
migrateFavTimes();

// ============ ♥ 喜欢标记（与分类页 category.js 共用同一份 localStorage ppHeart） ============
// 真题页题卡也能标 ♥，写进 ?heart=1 汇总页；收藏/掌握是另外两套状态，互不干扰。
const EXAM_HEART_KEY = 'ppHeart';
function heartGet() {
    try { return JSON.parse(localStorage.getItem(EXAM_HEART_KEY)) || {}; } catch (e) { return {}; }
}
function heartSave(obj) {
    try { localStorage.setItem(EXAM_HEART_KEY, JSON.stringify(obj)); }
    catch (e) { console.error('♥ 标记保存失败:', e); }
}
function isHeart(qid) { return !!heartGet()[qid]; }
function toggleHeart(qid, btn) {
    const h = heartGet();
    const on = !h[qid];
    if (on) h[qid] = { t: Date.now() }; else delete h[qid];
    heartSave(h);
    if (btn) {
        btn.classList.toggle('on', on);
        btn.textContent = on ? '♥' : '♡';
        btn.title = on ? '已标记喜欢（再点取消，♥ 页汇总）' : '标记喜欢（♥ 页汇总）';
    }
    return on;
}
// 跨标签页同步：分类页/拼卷页改了 ♥，真题页按钮实时跟着变
window.addEventListener('storage', function (e) {
    if (e.key !== EXAM_HEART_KEY) return;
    document.querySelectorAll('.q-status-rail .q-st-heart').forEach(b => {
        const rail = b.closest('.q-status-rail');
        const qid = rail && rail.dataset.qid;
        const on = qid ? isHeart(qid) : false;
        b.classList.toggle('on', on);
        b.textContent = on ? '♥' : '♡';
    });
});

function toggleFav(qid, btn) {
    const f = favGet();
    if (f[qid]) delete f[qid]; else f[qid] = { t: Date.now() };
    favSave(f);
    if (typeof markDaily === 'function') markDaily(qid, f[qid] ? 'fav' : 'unfav');   // 每日做题
    if (btn) {
        const on = !!f[qid];
        btn.classList.toggle('on', on);
        btn.textContent = on ? '⭐' : '☆';   // 同步切换实心/空心星（之前只切 class 导致 UI 不更新）
        btn.title = on ? (favTime(qid) ? '收藏于 ' + fmtFavTime(favTime(qid)) : '已收藏（时间未知）') : '收藏此题';
        // 就地同步星标左侧的日期徽标
        const card = btn.closest('.q-card');
        if (card) {
            let badge = card.querySelector('.q-fav-date');
            const t = favTime(qid);
            if (on && t) {
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'q-fav-date';
                    btn.parentNode.insertBefore(badge, btn);
                }
                badge.textContent = fmtFavShort(t);
                badge.title = '收藏于 ' + fmtFavTime(t);
            } else if (badge) badge.remove();
        }
    }
    if (favOnly) renderCurrent();
}

function toggleFavOnly() {
    favOnly = !favOnly;
    localStorage.setItem(FAV_ONLY_KEY, favOnly ? '1' : '0');
    const btn = document.getElementById('favOnly');
    if (btn) btn.classList.toggle('on', favOnly);
    renderCurrent();
}

// ============ 顶部栏整体折叠 ============
const TOP_COLLAPSED_KEY = 'examTopCollapsed';
function toggleTopBar(force) {
    const top = document.getElementById('examTop');
    const toggle = document.getElementById('examTopToggle');
    if (!top) return;
    const collapsed = (typeof force === 'boolean') ? force : !top.classList.contains('collapsed');
    top.classList.toggle('collapsed', collapsed);
    if (toggle) toggle.classList.toggle('collapsed', collapsed);
    localStorage.setItem(TOP_COLLAPSED_KEY, collapsed ? '1' : '0');
    syncTopH();
}
function restoreTopBar() {
    const collapsed = localStorage.getItem(TOP_COLLAPSED_KEY) === '1';
    toggleTopBar(collapsed);
}
// 同步顶部栏实际高度到 CSS 变量 --exam-top-h（收起=0），驱动侧栏 sticky 偏移与主体高度
function syncTopH() {
    const top = document.getElementById('examTop');
    const h = (top && !top.classList.contains('collapsed')) ? top.offsetHeight : 0;
    document.documentElement.style.setProperty('--exam-top-h', h + 'px');
}

// ============ 思路 / 笔记（2007 试水：有 idea 字段才显示思路按钮；笔记按题存 localStorage） ============
function noteGet(qid) {
    try { return localStorage.getItem('examNote-' + qid) || ''; } catch (e) { return ''; }
}
let _noteTimer = {};
// ---- contenteditable 富编辑器：[图:id] 内嵌图片 + 字色/高亮（存储为令牌 <c:#hex>…</c> <h:#hex>…</h>） ----
const NOTE_FMT_RE = /<c:(#[0-9a-fA-F]{6})>|<h:(#[0-9a-fA-F]{6})>|<\/c>|<\/h>|<b>|<\/b>|<i>|<\/i>|<sup>|<\/sup>|<sub>|<\/sub>|<h1>|<\/h1>|<h2>|<\/h2>/g;
/** 存储文本 → 编辑器 DOM：文本/换行原样，[图:id] 变为编辑器内联图片（contenteditable=false，可拖拽排序/删除/点击放大），格式令牌变 span/mark（栈式嵌套） */
function noteToEditor(el, text) {
    el.innerHTML = '';
    const stack = [el];
    const emitText = s => {
        const lines = s.split('\n');
        lines.forEach((line, k) => {
            if (k > 0) stack[stack.length - 1].appendChild(document.createElement('br'));
            if (line) stack[stack.length - 1].appendChild(document.createTextNode(line));
        });
    };
    let i = 0;
    while (i < text.length) {
        const mi = text.indexOf('[图:', i);
        NOTE_FMT_RE.lastIndex = i;
        const mf = NOTE_FMT_RE.exec(text);
        if (mf && (mi < 0 || mf.index <= mi)) {
            emitText(text.slice(i, mf.index));
            const m0 = mf[0];
            if (m0 === '</c>' || m0 === '</h>' || m0 === '</b>' || m0 === '</i>' || m0 === '</sup>' || m0 === '</sub>' || m0 === '</h1>' || m0 === '</h2>') {
                if (stack.length > 1) stack.pop();
            } else {
                let node;
                if (m0 === '<b>') node = document.createElement('b');
                else if (m0 === '<i>') node = document.createElement('i');
                else if (m0 === '<sup>') node = document.createElement('sup');
                else if (m0 === '<sub>') node = document.createElement('sub');
                else if (m0 === '<h1>') node = document.createElement('h1');
                else if (m0 === '<h2>') node = document.createElement('h2');
                else if (mf[1]) node = Object.assign(document.createElement('span'), { style: 'color:' + mf[1] });
                else node = Object.assign(document.createElement('mark'), { style: 'background:' + mf[2] });
                stack[stack.length - 1].appendChild(node);
                stack.push(node);
            }
            i = mf.index + mf[0].length;
        } else if (mi >= 0) {
            emitText(text.slice(i, mi));
            const m2 = /\[图:([a-z0-9]+)\]/.exec(text.slice(mi));
            if (m2) stack[stack.length - 1].appendChild(noteImgNode(m2[1]));
            i = mi + (m2 ? m2[0].length : 1);
        } else {
            emitText(text.slice(i));
            i = text.length;
        }
    }
}
function appendNoteText(el, chunk) {
    const lines = chunk.split('\n');
    lines.forEach((line, i) => {
        if (i > 0) el.appendChild(document.createElement('br'));
        if (line) el.appendChild(document.createTextNode(line));
    });
}
function noteImgNode(id) {
    const wrap = document.createElement('span');
    wrap.className = 'exam-note-img-wrap';
    wrap.draggable = true;
    const img = document.createElement('img');
    img.className = 'exam-note-img';
    img.dataset.img = id;
    img.alt = '笔记图片';
    img.setAttribute('contenteditable', 'false');
    img.onclick = () => zoomAnsImg(img);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'exam-note-img-del';
    del.title = '删除图片';
    del.textContent = '×';
    del.onclick = () => {
        // 编辑模式内直接删除（不弹确认）：编辑态有「保存」这道最终关卡，误删可在保存前撤销
        // （未保存前关掉编辑即放弃改动）；只读态的删除入口才需要确认兜底。
        delExamNoteImg(id, del);
    };
    wrap.append(img, del);
    // 编辑器内拖拽排序：拖动图片调整顺序，落点顺序即存储顺序（editorToNote 按 DOM 位置序列化）
    wrap.addEventListener('dragstart', e => {
        e.dataTransfer.setData('text/plain', id);
        e.dataTransfer.effectAllowed = 'move';
        wrap.classList.add('dragging');
    });
    wrap.addEventListener('dragend', () => {
        wrap.classList.remove('dragging');
        document.querySelectorAll('.exam-note-img-wrap.over').forEach(w => w.classList.remove('over'));
    });
    wrap.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; wrap.classList.add('over'); });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('over'));
    wrap.addEventListener('drop', e => {
        e.preventDefault();
        wrap.classList.remove('over');
        const dragged = document.querySelector('.exam-note-img-wrap.dragging');
        if (!dragged || dragged === wrap) return;
        const r = wrap.getBoundingClientRect();
        const after = (e.clientY - r.top) > r.height / 2;
        if (after) wrap.after(dragged); else wrap.before(dragged);
        const sec = wrap.closest('.q-note');
        const ta = sec && sec.querySelector('.q-note-input');
        if (ta) noteInput(ta);   // 顺序变更即落盘 + 刷新预览
    });
    return wrap;
}
/** 编辑器 DOM → 存储文本：图片还原 [图:id]，带格式的文本节点包令牌（字色/高亮/粗体/斜体走行内令牌，H1/H2 走块级令牌包裹整段） */
function editorToNote(el) {
    const rgbToHex = v => {
        const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(v || '');
        return m ? '#' + [1, 2, 3].map(k => (+m[k]).toString(16).padStart(2, '0')).join('') : null;
    };
    // 任意颜色串（hex/rgb/命名色）归一为 #rrggbb；借助临时元素让浏览器自行规范化
    const normColor = v => { if (!v) return null; const tmp = document.createElement('span'); tmp.style.color = v; return rgbToHex(tmp.style.color); };
    const isBold = n => (n && n.nodeType === 1) && (n.tagName === 'B' || n.tagName === 'STRONG' || /bold/i.test(n.style.fontWeight || ''));
    const isItalic = n => (n && n.nodeType === 1) && (n.tagName === 'I' || n.tagName === 'EM' || /italic/i.test(n.style.fontStyle || ''));
    // 提取节点自身携带的「字色/高亮」：style.color / style.backgroundColor，并兼容浏览器 foreColor
    // 生成的 <font color> / <font bgcolor>。元素没带颜色时沿用父级上下文（c/h）。
    // 关键：粗/斜节点上同样可能带颜色（加粗后再上色、或 Chrome 把 font-weight 与 color 写在同一个
    // span 上），过去 isBold/isItalic 分支不读颜色 → 序列化只留下 <b>/<i>，颜色「染不上」。
    const colorOf = (ch, c, h) => {
        let nc = c, nh = h;
        if (ch.style) {
            const hc = normColor(ch.style.color); if (hc) nc = hc;
            const hb = normColor(ch.style.backgroundColor); if (hb) nh = hb;
        }
        const fattr = ch.getAttribute && ch.getAttribute('color');
        if (fattr) { const fc = normColor(fattr); if (fc) nc = fc; }
        const fbg = ch.getAttribute && ch.getAttribute('bgcolor');
        if (fbg) { const fb = normColor(fbg); if (fb) nh = fb; }
        return [nc, nh];
    };
    // 返回序列化片段；c/h=字色/高亮 hex，b/i=是否处于粗/斜上下文（行内令牌），heading 由 H1/H2 元素单独包块级令牌
    let base = (function run(n, c, h, b, i) {
        let s = '';
        const _kids = [...n.childNodes];
        for (let _ki = 0; _ki < _kids.length; _ki++) {
            const ch = _kids[_ki], _next = _kids[_ki + 1];
            if (ch.nodeType === 3) {
                // 保留 NBSP（\u00A0）：浏览器用它保真「行首空格 / 连续空格」，降级成普通空格会被 trim 与 HTML 折叠吃掉
                const t = ch.nodeValue.replace(/\u200B/g, '').replace(/ {2,}/g, m => m.replace(/ /g, '\u00A0'));  // 只丢弃零宽空格分隔符；连续普通空格转 NBSP（HTML 会折叠连续普通空格，单个空格不受影响）
                if (!t) continue;
                let inner = t;
                if (i) inner = '<i>' + inner + '</i>';
                if (b) inner = '<b>' + inner + '</b>';
                if (h) inner = '<h:' + h + '>' + inner + '</h>';
                if (c) inner = '<c:' + c + '>' + inner + '</c>';
                s += inner;
            } else if (ch.nodeType === 1) {
                if (ch.classList && ch.classList.contains('exam-note-img-wrap')) {
                    // 先输出自己的 [图:id]，再把「图片/删除按钮之外」的子内容也序列化出来。
                    // 光标落进包裹内部时（点图片后粘贴或输入极易发生），浏览器会把后续图文
                    // 嵌进这个 wrap；过去这里只取 img、直接丢掉子节点 —— 表现为
                    // 「第二张图 + 它后面的文字保存不了」（2026-10-26 复现并修复）。
                    const img = ch.querySelector(':scope > img[data-img]') || ch.querySelector('img[data-img]');
                    if (img) s += '[图:' + img.dataset.img + ']';
                    let rest = '';
                    for (const sub of ch.childNodes) {
                        if (sub === img) continue;
                        if (sub.nodeType === 1 && (sub.tagName === 'BUTTON' || sub.tagName === 'IMG')) continue;
                        const box = document.createElement('span');
                        box.appendChild(sub.cloneNode(true));
                        rest += run(box, c, h, b, i);
                    }
                    s += rest;
                }
                else if (ch.tagName === 'IMG' && ch.dataset.img) s += '[图:' + ch.dataset.img + ']';
                else if (ch.tagName === 'BR') s += '\n';
                else if (ch.tagName === 'H1') {
                    if (s && !s.endsWith('\n')) s += '\n';
                    s += '<h1>' + run(ch, c, h, false, false) + '</h1>' + ((_next && _next.nodeType === 1 && _next.tagName === 'BR') ? '' : '\n');
                }
                else if (ch.tagName === 'H2') {
                    if (s && !s.endsWith('\n')) s += '\n';
                    s += '<h2>' + run(ch, c, h, false, false) + '</h2>' + ((_next && _next.nodeType === 1 && _next.tagName === 'BR') ? '' : '\n');
                }
                else if (isBold(ch)) {
                    // 粗体节点上的字色/高亮同样要保留（加粗后再上色的常见顺序）
                    const [bc, bh] = colorOf(ch, c, h);
                    const block = ch.tagName === 'DIV' || ch.tagName === 'P';
                    if (block && s && !s.endsWith('\n')) s += '\n';
                    s += run(ch, bc, bh, true, i);
                    if (block && s && !s.endsWith('\n')) s += '\n';
                }
                else if (isItalic(ch)) {
                    const [ic, ih] = colorOf(ch, c, h);
                    s += run(ch, ic, ih, b, true);
                }
                else if (ch.tagName === 'SUP' || ch.tagName === 'SUB') {
                    // 角标语义随文本一起存令牌，否则粘贴的 2<sup>16</sup> 会退化成 216
                    const [uc, uh] = colorOf(ch, c, h);
                    const tag = ch.tagName.toLowerCase();
                    s += '<' + tag + '>' + run(ch, uc, uh, b, i) + '</' + tag + '>';
                }
                else {
                    let nc = c, nh = h;
                    if (ch.style) {
                        const hc = normColor(ch.style.color); if (hc) nc = hc;
                        const hb = normColor(ch.style.backgroundColor); if (hb) nh = hb;
                    }
                    // 兼容 <font color="..."> / <font bgcolor="...">：部分浏览器 foreColor/hiliteColor 生成 font 而非 span，颜色只在属性上、style.color 为空
                    const fattr = ch.getAttribute && ch.getAttribute('color');
                    if (fattr) { const fc = normColor(fattr); if (fc) nc = fc; }
                    const fbg = ch.getAttribute && ch.getAttribute('bgcolor');
                    if (fbg) { const fb = normColor(fbg); if (fb) nh = fb; }
                    const block = ch.tagName === 'DIV' || ch.tagName === 'P';
                    if (block && s && !s.endsWith('\n')) s += '\n';
                    s += run(ch, nc, nh, b, i);
                    if (block && s && !s.endsWith('\n')) s += '\n';
                }
            }
        }
        return s;
    })(el, null, null, false, false);
    return base;
}
/** 统一取值：textarea.value 或 编辑器序列化文本 */
function noteVal(el) {
    return el.tagName === 'TEXTAREA' ? el.value : editorToNote(el);
}
/** 统一写入 */
function setNoteContent(el, text) {
    if (el.tagName === 'TEXTAREA') el.value = text;
    else noteToEditor(el, text);
}
let _noteLastRendered = {};   // qid → 上次渲染预览的文本（内容没变不重渲，防闪烁）
const _pendingImgs = new Set();   // 正在压缩/写库的图 id：orphan 清理必须跳过，否则会被误删
const _pendingImgTasks = {};   // id → 写库 Promise：手动保存前 await，杜绝「压缩未完成就落盘 → 预览图变『图片已丢失』」
/** 等待所有贴图压缩/写库完成（无 pending 立即 resolve；写库失败不抛出） */
function waitPendingImgs() {
    const tasks = Object.values(_pendingImgTasks).filter(Boolean);
    return tasks.length ? Promise.all(tasks).catch(() => { }) : Promise.resolve();
}
function noteInput(ta) {
    const qid = ta.dataset.qid;
    if (ta.tagName === 'TEXTAREA') autoResizeNote(ta);   // 编辑器自增长，无需 JS 调高
    noteHint(ta, '自动保存中…', true);
    clearTimeout(_noteTimer[qid]);
    _noteTimer[qid] = setTimeout(() => {
        // 落盘时重新取实时值，不用 1.5s 前的闭包旧快照：
        // 异步贴图可能已在此期间登记进编辑器，用旧快照会把新贴的图判成"不再引用"而删掉（丢图根因）
        const finalVal = noteVal(ta);
        const newRefs = examImgRefs(finalVal);
        const olds = localStorage.getItem('examNote-' + qid) || '';
        const oldRefs = examImgRefs(olds);
        // 写入中的图（压缩/写库未完成）绝不当孤儿删
        const orphan = oldRefs.filter(id => !newRefs.includes(id) && !_pendingImgs.has(id));
        if (orphan.length) examImgDel(orphan);   // 清理不再引用的图，避免存储泄漏
        try { localStorage.setItem('examNote-' + qid, finalVal); } catch (e) { }
        const btn = ta.closest('.q-card') && ta.closest('.q-card').querySelector('[data-act="note"]');
        if (btn) btn.classList.toggle('has', !!finalVal.trim());
        noteHint(ta, finalVal.trim() ? '已保存 ✓' : '笔记是空的，不保存');
        // 编辑态实时预览：内容有变化才重渲染（KaTeX/图片回填开销大，无变化重渲是闪烁根源）
        if (ta.style.display !== 'none') renderNotePreview(ta);
    }, 1500);
}
// 编辑态实时预览：从编辑器当前内容渲染 Markdown + 图片（内容未变直接跳过，避免闪烁）
function renderNotePreview(ta) {
    if (!ta || ta.style.display === 'none') return;   // 只读态：保存路径已渲染最终只读预览，跳过——避免被覆盖成编辑态样式
    const sec = ta.closest('.q-note');
    const pv = sec && sec.querySelector('.q-note-preview');
    if (!pv) return;
    const v = noteVal(ta);
    if (_noteLastRendered[ta.dataset.qid] === v) return;   // 内容没变：跳过
    _noteLastRendered[ta.dataset.qid] = v;
    pv.hidden = false;
    pv.classList.add('pv-edit');               // 编辑态预览：限高缩短（图片本体现在显示在编辑器内）
    pv.innerHTML = mdBlockWithImg(v, true);
    if (v.includes('$') || v.includes('\\(') || v.includes('\\[')) renderMath(pv);
    fillExamNoteImgs(pv);   // 异步回填 IndexedDB 中的 blob
}
// 笔记区 Ctrl+V 贴图：支持一次粘贴多张图（遍历全部 image item；纯文本 html 内的 data 图也提取），
// 压缩后存 IndexedDB；每张图独立 id/节点/写库任务，杜绝「多图只存一张」。
function notePasteImg(e) {
    // 焦点可能在工具栏按钮（点完格式按钮直接 Ctrl+V）：事件 target 不是编辑器。
    // 从所在 .q-note 反查 .q-note-input 作为插图目标，保证「没写正文也能贴图」。
    const sec = e.target && e.target.closest ? e.target.closest('.q-note') : null;
    const ta = (sec && sec.querySelector('.q-note-input')) || e.target;
    const cd = e.clipboardData;
    if (typeof window.clipboardHasImage === 'function' && window.clipboardHasImage(cd)) {
        e.preventDefault();
        const put = files => files.forEach(file => pasteOneNoteImg(ta, file));
        if (typeof window.clipboardImageFiles === 'function') window.clipboardImageFiles(cd).then(put);
        return;
    }
    // 图片提取统一走 common.js 的 clipboardImageFiles（支持 image item / data: / http(s)）
    const items = [...(cd?.items || [])];
    let files = items.filter(i => i.type.startsWith('image/')).map(it => it.getAsFile()).filter(Boolean);
    if (!files.length) {
        // 纯文本粘贴：优先 text/plain；部分复制源（PDF/网页/截图工具）只提供 text/html
        // → 兜底剥标签取文字（此前 txt 为空直接 return =「有时候粘不上去」的根因）
        if (ta.tagName !== 'TEXTAREA' && e.clipboardData?.getData) {
            e.preventDefault();
            let txt = '';
            try { txt = e.clipboardData.getData('text/plain') || ''; } catch (err) { }
            if (!txt) {
                let html = '';
                try { html = e.clipboardData.getData('text/html') || ''; } catch (err) { }
                if (html) {
                    const div = document.createElement('div');
                    div.innerHTML = html;
                    div.querySelectorAll('script,style').forEach(n => n.remove());
                    div.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
                    div.querySelectorAll('p,div,li,tr').forEach(n => n.insertBefore(document.createTextNode('\n'), n.firstChild));
                    txt = (div.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
                }
            }
            if (txt) {
                // execCommand 偶发失焦失效：优先 Range 手动插入（不触发原生 input，补调 noteInput 刷新预览/防抖）
                let done = false;
                try {
                    ta.focus();
                    const sel = getSelection();
                    if (sel && sel.rangeCount && ta.contains(sel.anchorNode)) {
                        const r = sel.getRangeAt(0);
                        r.deleteContents();
                        r.insertNode(document.createTextNode(txt));
                        r.collapse(false);
                        done = true;
                        noteInput(ta);
                    }
                } catch (err) { }
                if (!done) {
                    try { document.execCommand('insertText', false, txt); } catch (err) { }
                }
            } else {
                noteHint(ta, '剪贴板里没有可粘贴的文字或图片', false);
            }
        }
        return;
    }
    e.preventDefault();
    files.forEach(file => pasteOneNoteImg(ta, file));
}
// 粘贴单张图：登记节点（同步，防保存时序丢令牌）→ 原图落库兜底 → 压缩覆盖 → 回填
function pasteOneNoteImg(ta, raw) {
    // 碰撞免疫：优先 crypto.randomUUID（去连字符后全 [a-z0-9]，匹配现有正则），杜绝毫秒内连贴同 id
    const id = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)));
    _pendingImgs.add(id);   // 标记写入中：orphan 清理跳过，杜绝「压缩未完成被当孤儿删掉」
    // 关键：同步把图片节点登记进编辑器，让 editorToNote 立刻抓到 [图:id]。
    // 原实现把插入放在 compressImage→examImgPut 两级异步之后，压缩大图要几百 ms，
    // 期间任何保存（1.5s 防抖 / 翻页 flush）都会存下不含该图的版本并触发误删 → 丢图。
    if (ta.tagName === 'TEXTAREA') {
        const tag = `[图:${id}]`;
        const p = ta.selectionStart;
        ta.value = ta.value.slice(0, p) + tag + ta.value.slice(ta.selectionEnd);
        ta.selectionStart = ta.selectionEnd = p + tag.length;
    } else {
        // 编辑器内联：在光标处插入可拖拽图片节点（顺序即存储顺序）
        const node = noteImgNode(id);
        const sel = getSelection();
        let range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
        // ⚠️ 真实浏览器下的空行/相邻图场景修正：
        // ① 点击「空行」（div 内只有 <br>）时，Chrome 的选区常落在该 div 的末尾（offset 指向 <br> 之后）
        //    或直接落在 <br> 节点上——直接 insertNode 会把图片插到下一行/块末尾，表现为
        //    「空行贴不上图 / 图跑到别处」。统一归位：若 range 锚点在「仅含 <br> 的空块」内，
        //    则把插入点收到该块开头（即该空行原位）。
        // ② 两张图紧挨时（wrap 之间无文本节点）光标无处可落，插入会跑到单侧；
        //    下面给图片后补零宽文本节点作为「落点」解决。
        if (range && ta.contains(range.startContainer)) {
            const sc = range.startContainer;
            // 情形 A：锚点就是 <br> 节点本身
            let brHost = (sc.nodeType === 1 && sc.tagName === 'BR') ? sc : null;
            // 情形 B：锚点是元素（如空 div），且该元素内容仅由 <br> 组成
            if (!brHost && sc.nodeType === 1) {
                const onlyBr = sc.childNodes.length > 0 && [...sc.childNodes].every(n =>
                    (n.nodeType === 1 && n.tagName === 'BR') || (n.nodeType === 3 && !n.nodeValue.replace(/[\u200B\s]/g, '')));
                if (onlyBr && sc !== ta) brHost = sc;
            }
            if (brHost) {
                // 把插入点收到该空行块的开头（保留空行本身，图片就落在这一行）
                try {
                    range.selectNodeContents(brHost);
                    range.collapse(true);
                } catch (e2) { }
            }
        }
        // 光标落在已有图片包裹内部时（点图片后粘贴极易出现），直接 insertNode 会把新图
        // 嵌进旧 wrap → 序列化只取外层 img，内层图文全丢。归位：插入点移到该 wrap 之后。
        if (range && range.startContainer && ta.contains(range.startContainer)) {
            const sc0 = range.startContainer;
            const host0 = sc0.nodeType === 1 ? sc0 : sc0.parentElement;
            const w0 = host0 && host0.closest ? host0.closest('.exam-note-img-wrap, .ann-img-wrap') : null;
            if (w0 && ta.contains(w0)) {
                try {
                    const r2 = document.createRange();
                    r2.setStartAfter(w0);
                    r2.collapse(true);
                    range = r2;
                } catch (e3) { }
            }
        }
        if (range && ta.contains(range.startContainer)) {
            range.deleteContents();
            range.insertNode(node);
            // 图片后插入零宽文本节点并落光标：为下一次贴图/输入提供落点（否则两图相邻无法再插入）
            const anchor = document.createTextNode('\u200B');
            node.parentNode.insertBefore(anchor, node.nextSibling);
            try {
                range.setStart(anchor, 1);
                range.collapse(true);
            } catch (e2) { }
            sel.removeAllRanges();
            sel.addRange(range);
        } else {
            ta.appendChild(node);
            ta.appendChild(document.createTextNode('\u200B'));
        }
        // 注意：此处绝不能调 fillExamNoteImgs —— blob 尚未写库，
        // 它会在 300ms 重试失败后 replaceWith('[图片已丢失]')，把节点换成文本导致令牌永久丢失。
    }
    noteInput(ta);   // 触发保存 + 预览（此时值里已含令牌）
    // 异步：压缩 → 写库 → 只回填这一张（写完后必定能取到 blob）
    // 兜底策略：先立即写入【原始图】再后台压缩覆盖——IDB 写原图比压缩快一个量级，
    // 即使贴图后立刻关页/切走导致压缩中断，原图 blob 也已落库，不会变成永久「图片已丢失」。
    const rawPut = examImgPut(id, raw).catch(() => { });   // 原图兜底写入失败不影响后续压缩写入
    const imgTask = compressImage(raw).then(blob => examImgPut(id, blob)).then(() => rawPut).then(() => true)
        // 压缩（或压缩写库）偶发失败：原图兜底已先行落库——保留引用、回填原图继续显示，
        // 绝不摘除节点（摘除 = 文本引用永失 → 用户看到"后贴的图消失"，即使 blob 还在 DB）
        .catch(() => fillOneExamNoteImg(ta, id))
        .then(ok => {
            if (ok) { fillOneExamNoteImg(ta, id); renderNotePreview(ta); }   // 回填这张图 + 刷新预览
            else { alert('图片保存失败'); removeExamNoteImgRef(ta, id); }     // 原图兜底也没有才摘除
        }).then(() => {
            _pendingImgs.delete(id);
        });
    _pendingImgTasks[id] = imgTask;
    imgTask.then(() => { delete _pendingImgTasks[id]; }, () => { delete _pendingImgTasks[id]; });
}
function toggleQSec(btn, act) {
    // 做题模式：答案/思路/点睛入口禁止点击（按钮保留显示，点击给出提示）
    if (examMode && (act === 'answer' || act === 'idea' || act === 'tips')) {
        const label = act === 'answer' ? '答案' : (act === 'idea' ? '思路' : '点睛');
        noteHintLocal('做题模式中不可查看' + label + '，先做完再退出模式查看');
        return;
    }
    const card = btn.closest('.q-card');
    if (!card)  return;
    const sec = card.querySelector('.q-sec.q-' + act);
    if (!sec) return;
    const open = sec.hidden;
    sec.hidden = !open;
    btn.classList.toggle('on', open);
    if (open && act !== 'note') {
        renderMath(sec);   // 展开答案/思路时渲染 KaTeX
        if (act === 'answer') preloadExamAnsImgs(sec);  // 点「查看答案」即预加载原图解析
    }
    if (act === 'note') {
        const ta = sec.querySelector('textarea, .q-note-input[contenteditable]');
        if (ta) {
            if (open) {
                const pv = sec.querySelector('.q-note-preview');
                fillExamNoteImgs(sec.querySelector('.q-note-input'));   // 编辑器内嵌图片回填
                if (pv) fillExamNoteImgs(pv);   // 展开笔记时确保预览里贴图已回填
                if (!ta.dataset.bind) {
                    ta.addEventListener('input', () => noteInput(ta));
                    ta.addEventListener('paste', notePasteImg);
                    ta.dataset.bind = '1';
                }
                if (ta.style.display !== 'none') {   // 编辑态才聚焦 + 自动保存；只读预览态不动
                    ta.focus();
                    if (ta.tagName === 'TEXTAREA') autoResizeNote(ta);
                    noteInput(ta);
                }
                syncNoteToolbar(sec);
            } else {
                // 收起笔记区：若在编辑中，自动保存草稿（内容不丢）并复位编辑按钮
                const card0 = btn.closest('.q-card');
                const eb = card0 && card0.querySelector('.q-ops .q-note-editbtn');
                if (eb && eb.textContent.indexOf('保存') >= 0) {
                    // ⚠️ qid 缺失会写出 'examNote-' / 'examNote-undefined' 脏键
                    //    （用户导出数据里实测各有一批），落盘前一律拦掉
                    if (ta.dataset.qid) { try { localStorage.setItem('examNote-' + ta.dataset.qid, noteVal(ta)); } catch (e) { } }
                    delete _noteTimer[ta.dataset.qid];
                    eb.textContent = '✏️ 编辑';
                    eb.classList.remove('saved');
                    ta.style.display = 'none';          // 编辑器隐藏（回只读态，再点「编辑」重新进入）
                    const pv0 = sec.querySelector('.q-note-preview');
                    if (pv0) {
                        pv0.classList.remove('pv-edit');
                        pv0.innerHTML = mdBlockWithImg(noteVal(ta));
                        pv0.hidden = false;
                    }
                }
            }
        }
    }
}
// 笔记格式工具条：对当前选区应用 加粗/斜体/标题/字色/高亮/清除
function applyNoteFormat(sec, cmd, val) {
    const ed = sec.querySelector('.q-note-input');
    if (!ed || ed.style.display === 'none' || !ed.isContentEditable) return;
    const sel = getSelection();
    const inEd = !!sel.rangeCount && ed.contains(sel.anchorNode);
    // 'plain'（转普通正文）与 'h1'/'h2'（整行设标题）允许光标直接停在行内，无需先选中文字；
    // 其余行内格式（字色/高亮/粗斜）必须先选中文字，否则无作用对象。
    const needSel = cmd !== 'plain' && cmd !== 'h1' && cmd !== 'h2';
    if (!inEd || (sel.isCollapsed && needSel)) {
        noteHint(ed, '先选中要设置格式的文字'); return;
    }
    ed.focus();
    if (cmd === 'h1' || cmd === 'h2') {
        // 标题用 formatBlock 生成 <h1>/<h2> 标签（须显式禁用 styleWithCSS，否则退化成带样式的 <span>）
        try { document.execCommand('styleWithCSS', false, false); } catch (e) { }
        document.execCommand('formatBlock', false, cmd === 'h1' ? 'H1' : 'H2');
    } else if (cmd === 'plain') {
        // 转为普通正文：先去掉 H1/H2 块级标题，再清除字色/高亮/粗斜等内联格式
        try { document.execCommand('styleWithCSS', false, false); } catch (e) { }
        document.execCommand('formatBlock', false, 'P');
        document.execCommand('removeFormat');
    } else {
        try { document.execCommand('styleWithCSS', false, true); } catch (e) { }
        document.execCommand(cmd, false, val || null);
    }
    noteInput(ed);   // 触发自动保存 + 预览刷新
}
/** 工具条显隐与编辑态同步 */
function syncNoteToolbar(sec) {
    if (!sec) return;
    const ed = sec.querySelector('.q-note-input');
    const bar = sec.querySelector('.q-note-toolbar');
    if (bar) bar.hidden = sec.hidden || !ed || ed.style.display === 'none';
}
// 顶部「💾 保存」按钮（.q-ops 行，位于 笔记 右侧）：定位本题卡的笔记区并保存。
// 仅在编辑态（编辑器可见）生效；只读展示态直接提示先编辑，避免误把空编辑器内容覆盖已存笔记。
async function saveNoteFromOps(btn) {
    const card = btn.closest('.q-card');
    if (!card) return;
    const sec = card.querySelector('.q-note');
    if (!sec) return;
    const ta = sec.querySelector('.q-note-input');
    if (!ta) return;
    if (sec.hidden) { const nb = card.querySelector('button[data-act="note"]'); if (nb) nb.click(); }
    if (ta.style.display === 'none') { noteHint(ta, '请先点 ✏️编辑 再保存', false); return; }
    const eb = card.querySelector('.q-note-editbtn');   // 编辑按钮已移至题卡 q-head 排
    if (eb) await toggleNoteEdit(eb);   // 编辑态：同一按钮的「💾 保存」动作，保存并收起
    else {
        if (Object.keys(_pendingImgTasks).length) noteHint(ta, '图片保存中…', true);
        await waitPendingImgs();
        if (ta.dataset.qid) { try { localStorage.setItem('examNote-' + ta.dataset.qid, noteVal(ta)); } catch (e) { } }
    }
}
// 笔记「✏️ 编辑 / 💾 完成」：编辑态只显示输入框，完成时落盘并渲染预览
async function toggleNoteEdit(btn) {
    const sec = btn.closest('.q-card') ? btn.closest('.q-card').querySelector('.q-note') : btn.closest('.q-note');
    if (!sec) return;
    const ta = sec.querySelector('.q-note-input');
    const pv = sec.querySelector('.q-note-preview');
    // 状态由按钮文本驱动（编辑态=「💾 保存」）：避免"空笔记保存后编辑器未隐藏"导致二次点击误判为编辑态
    const editing = btn.textContent.indexOf('保存') >= 0;
    if (!editing) {
        // 进入编辑：若笔记区未展开，直接展开并同步「笔记」按钮高亮
        if (sec.hidden) {
            sec.hidden = false;
            const nb = (btn.closest('.q-card') || {}).querySelector ? btn.closest('.q-card').querySelector('[data-act="note"]') : null;
            if (nb) nb.classList.add('on');
            fillExamNoteImgs(sec.querySelector('.q-note-input'));
            const pv0 = sec.querySelector('.q-note-preview');
            if (pv0) fillExamNoteImgs(pv0);
        }
        // 进入编辑：同一按钮文字切为「💾 保存」（编辑态保持可见，点击即保存收起）
        btn.textContent = '💾 保存';
        btn.classList.remove('saved');   // 再次编辑恢复按钮常态
        noteHint(btn, '');
        ta.style.display = '';
        // 单按钮方案：编辑态按钮保持可见，文字已切为「💾 保存」，点击即保存收起
        if (!ta.dataset.bind) {
            ta.addEventListener('input', () => noteInput(ta));
            ta.addEventListener('paste', notePasteImg);
            ta.dataset.bind = '1';
        }
        if (ta.tagName !== 'TEXTAREA') {
            setNoteContent(ta, noteGet(ta.dataset.qid));   // 每次进入编辑都从存储重建（文本 + 内联图片）
            fillExamNoteImgs(ta);   // 兜底回填（缩略图条已在 noteToEditor 内回填）
        } else {
            autoResizeNote(ta);
        }
        syncNoteToolbar(sec);
        delete _noteLastRendered[ta.dataset.qid];   // 强制预览重渲为编辑态（带删除 ×）
        renderNotePreview(ta);   // 进入编辑立即刷新下方预览（× 见 mdBlockWithImg editable）
        ta.focus();
        if (ta.tagName === 'TEXTAREA') autoResizeNote(ta);
    } else {
        // 完成：清防抖定时器，立即落盘（有贴图在写库则先等写库完成，防止存下「读不到图」的版本）
        clearTimeout(_noteTimer[ta.dataset.qid]);
        delete _noteTimer[ta.dataset.qid];
        await waitPendingImgs();
        const raw = noteVal(ta);
        if (ta.dataset.qid) { try { localStorage.setItem('examNote-' + ta.dataset.qid, raw); } catch (e) { } }
        const v = raw.trim();
        if (v) {
            btn.textContent = '✏️ 编辑';
            btn.classList.add('saved');   // 保存后淡化按钮
            ta.style.display = 'none';
            syncNoteToolbar(sec);
            if (pv) {
                pv.classList.remove('pv-edit');   // 只读态恢复完整高度
                pv.innerHTML = mdBlockWithImg(raw);
                pv.hidden = false;
                if (raw.includes('$') || raw.includes('\\(') || raw.includes('\\[')) renderMath(pv);
                fillExamNoteImgs(pv);   // 无条件回填 [图:id] 贴图，保证编辑完成后实时显示
            }
            noteHint(btn, '已保存 ✓');
        } else {
            // 清空了内容：收起整节，重置为「空笔记」形态（下次展开直接是输入框 + 保存按钮）
            noteHint(btn, '已删除笔记');
            const opBtn = sec.closest('.q-card')?.querySelector('[data-act="note"]');
            sec.hidden = true;
            if (opBtn) opBtn.classList.remove('has');
            if (pv) { pv.classList.remove('pv-edit'); pv.innerHTML = ''; }   // 清空预览并恢复正常高度
            ta.style.display = '';
            setNoteContent(ta, '');
            // 重置为「空笔记」形态：下次展开直接是输入框 + 编辑按钮
            btn.textContent = '✏️ 编辑';
            btn.classList.remove('saved');
        }
    }
}

// ============ 试卷点评（按套卷 id 存 localStorage，纯文本，popover 自动保存） ============
function reviewGet(pid) {
    try { return localStorage.getItem(REVIEW_KEY + pid) || ''; } catch (e) { return ''; }
}
function reviewSave(pid, v) {
    try { localStorage.setItem(REVIEW_KEY + pid, v); } catch (e) { }
}
function reviewHas(pid) { return !!reviewGet(pid).trim(); }

// ============ 笔记图片（IndexedDB，独立于收藏/点评；复用 [图:id] 占位符） ============
// 与笔记站 annotate.js 同机制：图片存 IndexedDB，文本里用 [图:id] 占位，渲染时回填
let _examImgDB = null;
function examImgDB() {
    if (!_examImgDB) {
        _examImgDB = new Promise((res, rej) => {
            const rq = indexedDB.open('examNoteImg', 1);
            rq.onupgradeneeded = () => rq.result.createObjectStore('imgs');
            rq.onsuccess = () => res(rq.result);
            rq.onerror = () => rej(rq.error);
        });
    }
    return _examImgDB;
}
function examImgPut(id, blob) {
    return examImgDB().then(d => new Promise((res, rej) => {
        const tx = d.transaction('imgs', 'readwrite');
        tx.objectStore('imgs').put(blob, id);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    }));
}
function examImgGet(id) {
    return examImgDB().then(d => new Promise(res => {
        const rq = d.transaction('imgs').objectStore('imgs').get(id);
        rq.onsuccess = () => res(rq.result || null);
        rq.onerror = () => res(null);
    }));
}
function examImgDel(ids) {
    if (!ids || !ids.length) return Promise.resolve();
    // 防跨笔记丢图：先扫描全部 examNote-* 存储，仍被任何笔记引用的图 id 绝不删——
    // 复制含 [图:id] 的笔记文本到其他题目时两侧共享同一 blob，只在一侧删图/清空会误删另一侧的图。
    return Promise.resolve().then(() => {
        const live = new Set();
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.indexOf('examNote-') === 0) {
                    const v = localStorage.getItem(k) || '';
                    (v.match(/\[图:([a-z0-9]+)\]/g) || []).forEach(t => { const m = /\[图:([a-z0-9]+)\]/.exec(t); if (m) live.add(m[1]); });
                }
            }
        } catch (e) { }
        return ids.filter(id => !live.has(id));
    }).then(toDel => {
        if (!toDel.length) return Promise.resolve();
        return examImgDB().then(d => new Promise(res => {
            const tx = d.transaction('imgs', 'readwrite');
            toDel.forEach(id => tx.objectStore('imgs').delete(id));
            tx.oncomplete = res; tx.onerror = res;
        }));
    });
}
// examImgRefs 已上移到 js/common.js（两页共用；原仅此处定义导致分类页调用时 ReferenceError）
// 渲染笔记文本时，把 [图:id] 换成占位 img（后续 fillExamNoteImgs 回填 blob）
// editable=false：保存后只读展示，不带删除按钮——防误点丢图（6e9d167）
// editable=true ：编辑态实时预览（renderNotePreview），图带右上 ×，点击走 delExamNoteImg
//   ——编辑器内的内联图片被 CSS display:none 隐藏（contenteditable 内嵌图体验差），
//     删除入口唯一落在编辑态预览的 × 上。注意 mdBlockWithImg 两处调用都必须正确传参。
function mdBlockWithImg(s, editable) {
    return mdBlock(s)
        .replace(/\[图:([a-z0-9]+)\]/g,
            (_, id) => editable
                // 编辑态预览：不再渲染图片本体（图片改在编辑器内以缩略图显示，可直接查看/删除/拖拽），
                // 预览区只留一个小标记——避免被大图撑长，预览专注看公式/文字渲染效果
                ? `<span class="exam-note-img-ph" title="图片在编辑器内显示">🖼</span>`
                : `<span class="exam-note-img-wrap"><img class="exam-note-img" data-img="${id}" alt="笔记图片" onclick="zoomAnsImg(this)"></span>`);
}

// ============ 笔记编辑体验增强（移植自 408-quiz 批注，保留 IndexedDB 架构） ============
// 贴图压缩：最长边 1200px 的 JPEG(0.85)，透明底铺白，控制 IndexedDB 体积
function compressImage(file) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(img.src);
            canvas.toBlob(b => b ? resolve(b) : reject(new Error('图片压缩失败')), 'image/jpeg', 0.85);
        };
        img.onerror = () => reject(new Error('图片读取失败'));
        img.src = URL.createObjectURL(file);
    });
}

// textarea 高度自适应：随内容增高，超过 60% 视口高出现滚动条
function autoResizeNote(el) {
    if (!el) return;
    el.style.height = 'auto';
    const maxH = Math.round(window.innerHeight * 0.6);
    el.style.height = Math.min(el.scrollHeight, maxH) + 'px';
    el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
}

// 笔记保存状态提示（自动保存中… / 已保存 ✓ / 已删除图片 …），2s 后淡出。
// quiet=true（打字过程中的"自动保存中…"）：提示已显示时不重启动画，避免反复闪烁
function noteHint(anchor, msg, quiet) {
    const sec = anchor && anchor.closest && anchor.closest('.q-note');
    const el = sec && sec.querySelector('.q-note-hint');
    if (!el) return;
    if (!msg) { el.textContent = ''; el.classList.remove('show'); return; }
    if (quiet && el.classList.contains('show')) { if (el.textContent !== msg) el.textContent = msg; return; }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.classList.remove('show'); }, 2000);
}

// 单图删除：删 IndexedDB 图 + 从文本删 [图:id] 占位 + 重渲染预览 + 同步「笔记」标记
function delExamNoteImg(id, btn) {
    const wrap = btn.closest('.q-note');
    if (!wrap) return;
    const ta = wrap.querySelector('.q-note-input');
    const qid = (ta && ta.dataset.qid) || wrap.dataset.qid;
    if (!qid) return;
    let v = ta ? noteVal(ta) : noteGet(qid);
    const re = new RegExp('\\[图:' + id + '\\]', 'g');
    // 只摘掉这一个图片令牌；严禁压缩空格/换行（\s{2,} 会把用户的段落空行和缩进空格全吃掉）
    v = v.replace(re, '');
    try { localStorage.setItem('examNote-' + qid, v); } catch (e) { }
    examImgDel([id]);
    if (ta) { setNoteContent(ta, v); fillExamNoteImgs(ta); }
    const pv = wrap.querySelector('.q-note-preview');
    if (pv && !pv.hidden) {
        pv.innerHTML = mdBlockWithImg(v, true);   // 删除后仍处于编辑态；图片本体显示在编辑器内，预览只留 🖼 标记
        if (v.includes('$') || v.includes('\\(') || v.includes('\\[')) renderMath(pv);
        fillExamNoteImgs(pv);
    }
    _noteLastRendered[qid] = v;   // 同步预览渲染缓存，防下次 renderNotePreview 误跳过
    const opBtn = wrap.closest('.q-card') && wrap.closest('.q-card').querySelector('[data-act="note"]');
    if (opBtn) opBtn.classList.toggle('has', !!v.trim());
    noteHint(btn, '已删除图片');
}

// 切题/卸载前冲刷未落盘的输入，防 <防抖窗口内丢字
function flushNoteSave() {
    for (const qid in _noteTimer) {
        if (_noteTimer[qid]) {
            clearTimeout(_noteTimer[qid]); _noteTimer[qid] = null;
            const ta = document.querySelector('.q-note-input[data-qid="' + qid + '"]');
            if (ta) { try { localStorage.setItem('examNote-' + qid, noteVal(ta)); } catch (e) { } }
        }
    }
}
window.addEventListener('pagehide', flushNoteSave);
async function fillExamNoteImgs(root) {
    if (!root) return;
    // 编辑态（编辑器可见：编辑器 DOM + 下方实时预览）里 img 节点是数据载体——
    // 回填失败绝不能 replaceWith 成文本：换掉 = editorToNote 序列化丢 [图:id] → 孤图清理删 blob → 图片永久丢失。
    // 只读态 img 由存储文本渲染，替换成「图片已丢失」仅影响显示、不伤数据。
    const sec = root.closest && root.closest('.q-note');
    const ed = sec && sec.querySelector('.q-note-input');
    const keepOnFail = !!ed && ed.style.display !== 'none';
    const imgs = root.querySelectorAll('img.exam-note-img[data-img]');
    for (const img of imgs) {
        // 已回填过（blob URL）则跳过，避免重复 createObjectURL 造成内存泄漏
        if (img.src && img.src.startsWith('blob:')) continue;
        let blob = await examImgGet(img.dataset.img);
        if (!blob) {
            // 首屏 / IndexedDB 刚打开时偶发读取失败：短延迟后重试一次（修复「刷新才有」）
            await new Promise(r => setTimeout(r, 300));
            blob = await examImgGet(img.dataset.img);
        }
        if (blob) img.src = URL.createObjectURL(blob);
        else if (_pendingImgTasks[img.dataset.img]) {
            // 图还在压缩/写库：绝不标「图片已丢失」——等写库完成后回填这一张
            const id = img.dataset.img;
            _pendingImgTasks[id].then(() => {
                if (!img.isConnected) return;
                examImgGet(id).then(b => { if (b && img.isConnected) img.src = URL.createObjectURL(b); });
            });
        }
        else if (keepOnFail) {
            // 编辑态取不到 blob（IDB 偶发失败）：保留节点与令牌，仅标记占位——保存不丢，下次进编辑自动重试
            img.classList.add('img-fail');
            img.title = '图片加载失败（保存不会丢失，重新进入编辑可恢复）';
        }
        else img.replaceWith(document.createTextNode('[图片已丢失]'));
    }
}
// 只回填指定一张图（写库完成后调用，此时必定能取到 blob）。
// 与 fillExamNoteImgs 的关键区别：拿不到也绝不 replaceWith('[图片已丢失]')——
// 同步登记的节点在压缩期间本来就没有 blob，误标会把图片节点换成文本、令牌永久丢失。
async function fillOneExamNoteImg(ta, id) {
    if (!ta || !id) return false;
    const img = ta.querySelector('img.exam-note-img[data-img="' + id + '"]');
    if (!img || (img.src && img.src.startsWith('blob:'))) return true;   // 已回填则跳过
    let blob = await examImgGet(id);
    if (!blob) { await new Promise(r => setTimeout(r, 200)); blob = await examImgGet(id); }
    if (blob) { img.src = URL.createObjectURL(blob); return true; }
    return false;
}
// 压缩/写库失败时摘掉这张图的占位节点或文本，避免留下永远取不到 blob 的空图
function removeExamNoteImgRef(ta, id) {
    if (!ta) return;
    if (ta.tagName === 'TEXTAREA') {
        ta.value = ta.value.replace(new RegExp('\\[图:' + id + '\\]', 'g'), '');
    } else {
        const img = ta.querySelector('img.exam-note-img[data-img="' + id + '"]');
        const wrap = img && img.closest('.exam-note-img-wrap');
        if (wrap) wrap.remove(); else if (img) img.remove();
    }
    noteInput(ta);
}

// ============ 配图 / 笔记贴图 单击放大（统一走 common.js 遮罩：滚轮缩放 / 拖动 / 双击复位 / 点大图关闭） ============
function zoomAnsImg(img) {
    const src = img.currentSrc || img.src;
    if (window.zoomOverlayOpen) { window.zoomOverlayOpen(src); return; }
    // 兜底：common.js 未加载时的整屏显示
    let ov = document.getElementById('zoomOverlay');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'zoomOverlay';
        ov.className = 'zoom-overlay';
        ov.onclick = function () { ov.classList.remove('show'); };
        ov.innerHTML = '<img id="zoomImg" alt="放大图片">';
        document.body.appendChild(ov);
    }
    document.getElementById('zoomImg').src = src;
    ov.classList.add('show');
}

// 全局唯一 popover 节点（懒创建，挂载到 body）
let _reviewPop = null;
let _reviewPid = null;
let _reviewTimer = null;
function reviewPop() {
    if (_reviewPop) return _reviewPop;
    const ov = document.createElement('div');
    ov.className = 'review-pop';
    ov.innerHTML =
        '<div class="review-pop-head"><span class="review-pop-title">试卷点评</span>' +
        '<button class="review-pop-x" title="关闭">×</button></div>' +
        '<textarea class="review-pop-ta" spellcheck="false" placeholder="写下对这套卷的整体点评：难度、易错点、时间分配、复习建议…（自动保存）"></textarea>' +
        '<div class="review-pop-tip">自动保存到本机浏览器 · 仅自己可见</div>';
    document.body.appendChild(ov);
    // 关闭按钮
    ov.querySelector('.review-pop-x').addEventListener('click', closeReviewPop);
    // 输入防抖保存
    const ta = ov.querySelector('.review-pop-ta');
    ta.addEventListener('input', () => {
        clearTimeout(_reviewTimer);
        _reviewTimer = setTimeout(() => {
            const v = ta.value;
            reviewSave(_reviewPid, v);
            syncReviewMarkers();   // 实时更新方块/列表标记填充态
        }, 500);
    });
    // 点击 popover 内部不冒泡到 document（避免触发外部关闭）
    ov.addEventListener('click', (e) => e.stopPropagation());
    _reviewPop = ov;
    return ov;
}
function openReviewPop(pid, anchor) {
    // 做题模式：试卷点评入口禁止打开
    if (examMode) { noteHintLocal('做题模式中不可查看试卷点评'); return; }
    const ov = reviewPop();
    const ta = ov.querySelector('.review-pop-ta');
    _reviewPid = pid;
    ta.value = reviewGet(pid);
    // 定位：锚定在小方块右侧/下方
    ov.style.display = 'block';
    const r = anchor.getBoundingClientRect();
    const pw = 320, ph = ov.offsetHeight || 220;
    let left = r.right + 8;
    let top = r.top;
    if (left + pw > window.innerWidth - 8) left = Math.max(8, r.left - pw - 8);
    if (top + ph > window.innerHeight - 8) top = Math.max(8, window.innerHeight - ph - 8);
    ov.style.left = left + 'px';
    ov.style.top = top + 'px';
    setTimeout(() => ta.focus(), 0);
    // 绑定一次性外部点击 / Esc 关闭
    setTimeout(() => {
        document.addEventListener('click', _reviewOutside);
        document.addEventListener('keydown', _reviewEsc);
    }, 0);
}
function closeReviewPop() {
    if (_reviewPop) _reviewPop.style.display = 'none';
    _reviewPid = null;
    document.removeEventListener('click', _reviewOutside);
    document.removeEventListener('keydown', _reviewEsc);
}
function _reviewOutside(e) {
    if (_reviewPop && !_reviewPop.contains(e.target) && !e.target.closest('.review-btn')) {
        closeReviewPop();
    }
}
function _reviewEsc(e) { if (e.key === 'Escape') closeReviewPop(); }

// 同步所有点评标记（小方块 + 左侧列表项）的填充态，依据当前数据
function syncReviewMarkers() {
    document.querySelectorAll('.review-btn').forEach(b => {
        b.classList.toggle('has', reviewHas(b.dataset.pid));
    });
    document.querySelectorAll('.paper-item').forEach(b => {
        const pid = b.dataset.pid || (b.getAttribute('onclick') ? b.getAttribute('onclick').match(/'([^']+)'/g) : null);
        const id = b.dataset.pid || '';
        b.classList.toggle('has-review', reviewHas(id));
    });
}


// ============ 渲染 ============
function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 轻量 Markdown→HTML：KaTeX 原样保留；**加粗**；整行公式$$ $$；换行 → <br> */
function mdInline(s) {
    return esc(s)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/** 多行块：逐行处理，公式/文本混合；支持跨行 $$...$$ 块 */
/** 防御：单个未闭合的 $$ 会让 KaTeX 误吞后续内容、拖垮整张卡片。
 *  这里保证 $$ 成对：奇数时在末尾补一个闭合 $$，把影响限制在本公式内。 */
function balanceDollars(s) {
    const n = (s.match(/\$\$/g) || []).length;
    return n % 2 === 0 ? s : s + '$$';
}
function mdBlock(s) {
    s = balanceDollars(s);
    const lines = s.split('\n');
    const out = [];
    let mathBuf = null;   // 累积跨行 $$ 块

    for (const raw of lines) {
        // 只去普通空格/制表符：保留 NBSP（\u00A0）——它承载用户打的「行首缩进空格 / 连续空格」，
        // 若用 raw.trim() 会连 NBSP 一起删掉（JS trim 视 NBSP 为空白），空格就永远存不下来
        // 行首普通空格也转 NBSP 保留：浏览器只把「连续空格」存为 NBSP，单个行首空格是普通空格，
        // 直接删掉的话用户的行首缩进保存后就没了（渲染端兜底，序列化端同样处理）
        const l = raw
            .replace(/^[ \t]+/, m => m.replace(/[ \t]/g, '\u00A0'))
            .replace(/[ \t]+$/, '')                        // 行尾普通空格照旧删除（NBSP 不在此类）
            .replace(/ {2,}/g, m => m.replace(/ /g, '\u00A0'));   // 行内连续普通空格(2+)转 NBSP：防 HTML 折叠丢空格（单个空格不受影响）
        if (!l) { if (mathBuf) { mathBuf += '\n'; } continue; }

        // 检测 $$ 开/闭（不在行内 $ 内的独立 $$）
        // 裸 "$$" 独占一行也要开块：'$$'.endsWith('$$') 恒为真，旧条件会让多行显示块整体失效
        // 同行首尾 $$（如 $$\begin{cases}...\end{cases}$$）：整行作为显示块直接渲染，
        // 旧条件 (!l.endsWith('$$') || l === '$$') 会把这类合法块排除 → 显示原文
        if (mathBuf === null && l.startsWith('$$') && l.endsWith('$$') && l !== '$$') {
            out.push('<p>' + mdInline(l) + '</p>');
            continue;
        }
        if (mathBuf === null && l.startsWith('$$') && (!l.endsWith('$$') || l === '$$')) {
            // $$ 块开始
            mathBuf = l;
            continue;
        }
        if (mathBuf !== null) {
            mathBuf += '\n' + l;
            if (l.endsWith('$$')) {
                // $$ 块结束
                out.push('<p>' + mdInline(mathBuf) + '</p>');
                mathBuf = null;
            }
            continue;
        }
        // 裸公式行兜底：无 $ 包裹但整行是 LaTeX（且不含中文）→ 自动补 $ 渲染。
        // 数据里偶有漏包 $ 的公式行（如解答中的 g_y=... / g_{xy}=... 连续两行），
        // 不兜底就会以 LaTeX 原文显示（用户看到「公式没渲染」）。
        if (!l.includes('$') && !/[\u4e00-\u9fff]/.test(l) && l.trim().length > 3
            && /\\[a-zA-Z]{2,}/.test(l) && /[=+\-\^_{}]/.test(l)) {
            const disp = /\\begin\{/.test(l) || /\\end\{/.test(l);
            let t = l;
            if (disp) {
                // 自动补齐缺失的 \\end{X}（数据里常见「多行显示块被压成单行」）
                const envs = [...t.matchAll(/\\begin\{([^}]+)\}/g)].map(m => m[1]);
                for (const env of envs) {
                    const nB = (t.match(new RegExp('\\\\begin\\{' + env + '\\}', 'g')) || []).length;
                    const nE = (t.match(new RegExp('\\\\end\\{' + env + '\\}', 'g')) || []).length;
                    for (let k = nB - nE; k > 0; k--) t += '\\end{' + env + '}';
                }
            }
            out.push('<p>' + mdInline((disp ? '$$' : '$') + t + (disp ? '$$' : '$')) + '</p>');
            continue;
        }
        // 笔记标题令牌（<h1>/<h2>）独占整行时作为块级标题输出，不放进 <p>
        if (l.startsWith('<h1>') || l.startsWith('<h2>')) {
            out.push(mdInline(l));
        } else {
            out.push('<p>' + mdInline(l) + '</p>');
        }
    }
    // 未闭合的 $$ 当普通行
    if (mathBuf) out.push('<p>' + mdInline(mathBuf) + '</p>');
    // 笔记令牌还原（存储经 esc 后形如 &lt;b&gt;…&lt;/b&gt;；高亮/字色 → 行内标签，粗体/斜体 → 行内标签，H1/H2 → 块级标题）
    return out.join('')
        .replace(/&lt;h:(#[0-9a-fA-F]{6})&gt;([\s\S]*?)&lt;\/h&gt;/g, ((m, c, t) => '<mark class="note-hl" style="--nhl:' + c + ';--nhl-bg:' + hlBg(c) + ';--nhl-line:' + hlLine(c) + '">' + t + '</mark>'))
        .replace(/&lt;c:(#[0-9a-fA-F]{6})&gt;([\s\S]*?)&lt;\/c&gt;/g, '<span style="color:$1">$2</span>')
        .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/g, '<b>$1</b>')
        .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/g, '<i>$1</i>').replace(/&lt;sup&gt;([\s\S]*?)&lt;\/sup&gt;/g, '<sup>$1</sup>').replace(/&lt;sub&gt;([\s\S]*?)&lt;\/sub&gt;/g, '<sub>$1</sub>')
        .replace(/&lt;h1&gt;([\s\S]*?)&lt;\/h1&gt;/g, '<h1>$1</h1>')
        .replace(/&lt;h2&gt;([\s\S]*?)&lt;\/h2&gt;/g, '<h2>$1</h2>')
        .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) =>
            /^data\/img\/[a-zA-Z0-9_./-]+$/.test(src)
                ? `<span class="exam-fig-wrap"><img class="exam-fig" src="${src}" alt="${String(alt).replace(/"/g, '&quot;')}" onclick="zoomAnsImg(this)" loading="lazy"></span>`
                : '');
}

/* ===== 套卷分组：数二真题 / 模拟卷（各自可折叠，状态持久化） ===== */
const PAPER_GROUP_KEY = 'examGroupOpen';   // { real:'0'|'1', mock:'0'|'1' }

function paperGroupState() {
    try { return JSON.parse(localStorage.getItem(PAPER_GROUP_KEY)) || {}; } catch (e) { return {}; }
}
function paperGroupSave(st) {
    try { localStorage.setItem(PAPER_GROUP_KEY, JSON.stringify(st)); } catch (e) { }
}
function paperGroups() {
    const real = papers.filter(p => p.group !== 'mock');
    const mock = papers.filter(p => p.group === 'mock');
    const g = [];
    if (real.length) g.push({ id: 'real', label: '数二真题', list: real });
    if (mock.length) g.push({ id: 'mock', label: '模拟卷', list: mock });
    return g;
}

function renderPaperList() {
    const el = document.getElementById('paperList');
    const st = paperGroupState();
    el.innerHTML = paperGroups().map(g => {
        // 首次访问两个分组都展开，让用户直接看到「模拟卷」大分支；之后按用户手动折叠状态
        const open = st[g.id] === undefined ? true : st[g.id] === '1';
        const items = g.list.map(p => {
            const label = p.group === 'mock'
                ? `<span class="paper-name paper-name-mock">${p.title}</span>`
                : `<span class="paper-year">${p.year}</span><span class="paper-name">${p.title.replace('年数学（二）真题', '年数二')}</span>`;
            return `<button class="paper-item${curPaper && curPaper.id === p.id ? ' on' : ''}" data-pid="${p.id}" onclick="openPaper('${p.id}')">
                ${label}
                <span class="review-dot${reviewHas(p.id) ? ' on' : ''}" title="有试卷点评"></span>
            </button>`;
        }).join('');
        return `<div class="paper-group" data-g="${g.id}">
            <button class="paper-group-head" onclick="togglePaperGroup('${g.id}')" title="展开/收起「${g.label}」">
                <span class="pg-arrow">${open ? '▾' : '▸'}</span>
                <span class="pg-label">${g.label}</span>
                <span class="pg-count">${g.list.length}</span>
            </button>
            <div class="paper-group-body${open ? '' : ' collapsed'}">${items}</div>
        </div>`;
    }).join('');
}

function togglePaperGroup(id) {
    const box = document.querySelector(`.paper-group[data-g="${id}"]`);
    const body = box && box.querySelector('.paper-group-body');
    if (!body) return;
    const wasOpen = !body.classList.contains('collapsed');
    const st = paperGroupState();
    st[id] = wasOpen ? '0' : '1';
    paperGroupSave(st);
    body.classList.toggle('collapsed', wasOpen);
    const arrow = box.querySelector('.pg-arrow');
    if (arrow) arrow.textContent = wasOpen ? '▸' : '▾';
}

/** 视频讲解按钮（真题页独立实现，与分类页 category.js 同源但作用域独立）。
 *  数据来自题目 q.videos = [{url,label,status}]，只有关联了视频才显示。 */
function examVideoBtnHtml(q) {
    const vs = Array.isArray(q.videos) ? q.videos : [];
    if (!vs.length) return '';
    const qa = v => esc(String(v == null ? '' : v)).replace(/"/g, '&quot;');
    return `<button class="q-video" data-videos="${qa(JSON.stringify(vs))}" data-src="${qa(q.source || q.siteSource || '')}" `
        + `onclick="examOpenVideoModal(this)" title="视频讲解（${vs.length} 个）">🎬 视频${vs.length > 1 ? ' ' + vs.length : ''}</button>`;
}
function examCloseVideoModal() {
    const ov = document.getElementById('examVideoModal');
    if (ov) ov.remove();
    document.removeEventListener('keydown', examVideoModalEsc);
}
function examVideoModalEsc(e) { if (e.key === 'Escape') examCloseVideoModal(); }
function examOpenVideoModal(btn) {
    let vs = [];
    try { vs = JSON.parse(btn.dataset.videos || '[]'); } catch (e) { vs = []; }
    if (!vs.length) return;
    const src = btn.dataset.src || '';
    examCloseVideoModal();
    const qa = v => esc(String(v == null ? '' : v)).replace(/"/g, '&quot;');
    const ov = document.createElement('div');
    ov.id = 'examVideoModal';
    ov.className = 'vm-overlay';
    ov.innerHTML = `<div class="vm-dialog" role="dialog" aria-label="视频讲解">
        <div class="vm-head">
            <div>
                <div class="vm-title">视频讲解</div>
                <div class="vm-sub">${esc(src)} · ${vs.length} 个视频</div>
            </div>
            <button class="vm-close" onclick="examCloseVideoModal()" aria-label="关闭">✕</button>
        </div>
        <ul class="vm-list">${vs.map(v => `<li>
            <a href="${qa(v.url)}" target="_blank" rel="noopener noreferrer">
                <span class="vm-ico">🎬</span>
                <span class="vm-label">${esc(String(v.label || '视频讲解'))}</span>
                <span class="vm-out">↗</span>
            </a></li>`).join('')}</ul>
    </div>`;
    ov.addEventListener('click', e => { if (e.target === ov) examCloseVideoModal(); });
    document.body.appendChild(ov);
    document.addEventListener('keydown', examVideoModalEsc);
}

function qCard(p, sec, q, secIdx) {
    const qid = qidOf(p.id, q.no);
    const fav = isFav(qid);
    const kindTag = q.kind === 'choice' ? '选择' : (q.no >= 11 && q.no <= 16 ? '填空' : '解答');
    const stem = mdBlock(q.stem);
    const figHtml = q.img ? `<img class="q-fig-img" src="${q.img}" alt="题${q.no}配图" loading="lazy" onclick="zoomAnsImg(this)">${(q.img2?`<img class="q-fig-img" src="${q.img2}" alt="题${q.no}配图2" loading="lazy" onclick="zoomAnsImg(this)">`:'')}` : '';
    const options = q.options && q.options.length
        ? `<div class="q-options">${q.options.map((o, i) => `<div class="q-opt">${!q.options.some(x => /^\([A-D]\)/.test(x)) ? `<span class="opt-label">${'ABCD'[i]}</span>` : ''}${mdInline(o)}</div>`).join('')}</div>`
        : '';
    const note = noteGet(qid);
    const hasNote = !!note.trim();
    const hasImg = /\[图:[a-z0-9]+\]/.test(note);
    // 编辑器：contenteditable 富文本，[图:id] 直接以内嵌图片呈现（不再显示占位文本）
    // 笔记格式工具条：字色 + 高亮 + 清除（作用于选区）
    const NOTE_COLORS = ['#e03131', '#e8590c', '#2f9e44', '#1971c2', '#9c36b5', '#495057'];
    const NOTE_HLS = ['#fff3bf', '#d3f9d8', '#d0ebff', '#ffe3e3', '#ffdcc4'];
    const NOTE_TOOLBAR = `<div class="q-note-toolbar" hidden>
        <span class="q-nt-lab">字色</span>
        ${NOTE_COLORS.map(c => `<button type="button" class="q-nt-c" style="color:${c}" onmousedown="event.preventDefault()" onclick="applyNoteFormat(this.closest('.q-note'),'foreColor','${c}')" title="字色 ${c}">A</button>`).join('')}
        <span class="q-nt-sep"></span>
        <span class="q-nt-lab">高亮</span>
        ${NOTE_HLS.map(c => `<button type="button" class="q-nt-h" style="background:${c}" onmousedown="event.preventDefault()" onclick="applyNoteFormat(this.closest('.q-note'),'hiliteColor','${c}')" title="高亮 ${c}"></button>`).join('')}
        <span class="q-nt-sep"></span>
        <button type="button" class="q-nt-b" onmousedown="event.preventDefault()" onclick="applyNoteFormat(this.closest('.q-note'),'bold')" title="加粗 (Ctrl+B)"><b>B</b></button>
        <button type="button" class="q-nt-i" onmousedown="event.preventDefault()" onclick="applyNoteFormat(this.closest('.q-note'),'italic')" title="斜体 (Ctrl+I)"><i>I</i></button>
        <button type="button" class="q-nt-h1" onmousedown="event.preventDefault()" onclick="applyNoteFormat(this.closest('.q-note'),'h1')" title="大标题">H1</button>
        <button type="button" class="q-nt-h2" onmousedown="event.preventDefault()" onclick="applyNoteFormat(this.closest('.q-note'),'h2')" title="中标题">H2</button>
        <span class="q-nt-sep"></span>
        <button type="button" class="q-nt-x" onmousedown="event.preventDefault()" onclick="applyNoteFormat(this.closest('.q-note'),'plain')" title="转为普通正文（去掉标题/字色/高亮）">正文</button>
    </div>`;
    const editorHtml = `<div class="q-note-input" contenteditable="true" spellcheck="false" data-qid="${qid}" data-placeholder="记下你的思路、易错点、类比题…（Ctrl+V 可贴图；选中文字可上色/高亮；用 $...$ 写公式会自动渲染）"></div>`;
    const noteHtml = hasNote
        ? `<div class="q-sec q-note${hasImg ? ' has-img' : ''}" data-qid="${qid}">
            ${NOTE_TOOLBAR}
            ${editorHtml.replace('<div class=', '<div style="display:none" class=')}
            <div class="q-note-preview">${mdBlockWithImg(note)}</div>
            <div class="q-note-hint"></div>
        </div>`
        : `<div class="q-sec q-note" hidden data-qid="${qid}">
            ${NOTE_TOOLBAR}
            ${editorHtml.replace('<div class=', '<div style="display:none" class=')}
            <div class="q-note-preview" hidden></div>
            <div class="q-note-hint"></div>
        </div>`;
    const ideaBtn = q.idea ? `<button class="q-op" data-act="idea" onclick="toggleQSec(this,'idea')">思路</button>` : '';
    const ideaHtml = q.idea ? `<div class="q-sec q-idea" data-copy-md="${copyMdAttr(q.idea)}" hidden>${mdBlock(q.idea)}</div>` : '';
    // 📌 点睛：本题专属 公式/易错/技巧/注意 四段块（数据来自源 md ::: 点睛）
    const TIP_META = [
        ['gs', '📌 公式', 'tip-gs'],
        ['yc', '⚠️ 易错', 'tip-yc'],
        ['jq', '💡 技巧', 'tip-jq'],
        ['zy', '🔍 注意', 'tip-zy'],
    ];
    let tipsHtml = '';
    if (q.tips) {
        const secs = TIP_META.filter(([k]) => q.tips[k])
            .map(([k, label, cls]) => `<div class="q-tip-sec ${cls}" data-copy-md="${copyMdAttr(q.tips[k])}" data-copy-key="${k}"><div class="q-tip-label">${label}</div><div class="q-tip-body">${mdBlock(q.tips[k])}</div></div>`).join('');
        if (secs) {
            const tipsJson = JSON.stringify(Object.fromEntries(Object.entries(q.tips).filter(([k]) => ['gs','yc','jq','zy'].includes(k) && q.tips[k])));
            tipsHtml = `<div class="q-sec q-tips" data-copy-tips="${copyMdAttr(tipsJson)}" hidden>${secs}</div>`;
        }
    }
    const tipsBtn = tipsHtml ? `<button class="q-op q-tips-btn" data-act="tips" onclick="toggleQSec(this,'tips')" title="本题专属公式/易错点/技巧/注意">📌 点睛</button>` : '';
    return `<div class="q-card" id="q-${qid}" data-qno="${q.no}">
        <div class="q-head">
            <span class="q-no">${q.no}</span>
            <span class="q-kind">${kindTag}</span>
            ${fav ? `<span class="q-mark-chip m-fav" title="已收藏">📥</span>` : ''}
            ${statusOf(qid) === 'mastered' ? '<span class="q-mark-chip m-mst" title="已掌握">🟢 掌握</span>' : ''}
            ${statusOf(qid) === 'unfamiliar' ? '<span class="q-mark-chip m-unfam" title="不熟">🟡 不熟</span>' : ''}
            ${statusOf(qid) === 'unknown' ? '<span class="q-mark-chip m-unk" title="不会">🔴 不会</span>' : ''}
            ${fav && favTime(qid) ? `<span class="q-fav-date" title="收藏于 ${fmtFavTime(favTime(qid))}">${fmtFavShort(favTime(qid))}</span>` : ''}
            ${examVideoBtnHtml(q)}
            <button class="q-fav${fav ? ' on' : ''}" onclick="toggleFav('${qid}', this)" title="${fav ? (favTime(qid) ? '收藏于 ' + fmtFavTime(favTime(qid)) : '已收藏') : '收藏此题'}">${fav ? '⭐' : '☆'}</button>
            <button class="q-copy-latex" onclick="copyQLatex(this)" title="复制本题 LaTeX 源码（题干+选项，含 $...$ 原始命令）">📋 LaTeX</button>
        </div>
        <div class="q-status-rail" data-qid="${qid}">
            <button class="q-st-btn q-st-mst${statusOf(qid) === 'mastered' ? ' on' : ''}" onclick="toggleQStatus(this,'${qid}','mastered')" title="标记为「掌握」（绿色；再点取消）">掌握</button>
            <button class="q-st-btn q-st-unfam${statusOf(qid) === 'unfamiliar' ? ' on' : ''}" onclick="toggleQStatus(this,'${qid}','unfamiliar')" title="标记为「不熟」（黄色；再点取消）">不熟</button>
            <button class="q-st-btn q-st-unk${statusOf(qid) === 'unknown' ? ' on' : ''}" onclick="toggleQStatus(this,'${qid}','unknown')" title="标记为「不会」（红色；再点取消）">不会</button>
            <button class="q-st-btn q-st-heart${isHeart(qid) ? ' on' : ''}" onclick="toggleHeart('${qid}',this)" title="${isHeart(qid) ? '已标记喜欢（再点取消，♥ 页汇总）' : '标记喜欢（♥ 页汇总）'}">${isHeart(qid) ? '♥' : '♡'}</button>
        </div>
        <div class="q-body">${stem}${figHtml}${options}</div>
        <div class="q-ops">
            <button class="q-op" data-act="answer" onclick="toggleQSec(this,'answer')">查看答案</button>
            ${ideaBtn}
            ${tipsBtn}
            <button class="q-op${hasNote ? ' has' : ''}" data-act="note" onclick="toggleQSec(this,'note')">笔记</button>
            <button class="q-op q-note-editbtn${hasNote ? ' saved' : ''}" onclick="toggleNoteEdit(this)" title="编辑笔记（编辑中点击保存）">✏️ 编辑</button>
        </div>
        ${ideaHtml}
        ${tipsHtml}
        ${noteHtml}
        <div class="q-sec q-answer" data-copy-md="${copyMdAttr(q.answer || '')}" data-copy-key="answer" hidden>${examAnsTabsHtml(q)}</div>
    </div>`;
}

/** 答案区：有原图时给「文字解析 / 原图解析」页签（与分类页 category.js ansTabsHtml 同源，作用域独立）。
 *  原图只在展开答案后才挂 src（preloadExamAnsImgs），避免首屏下载全部原图。 */
function examAnsTextMeaningful(t) {
    const s = String(t || '')
        .replace(/【答案与解析】完整过程见下方配图（[^）]*）。?/g, '')
        .replace(/完整过程见下方配图/g, '')
        .trim();
    return s.length >= 10;
}
function examAnsTabsHtml(q) {
    const imgs = Array.isArray(q.ansImg) ? q.ansImg : [];
    const textOk = examAnsTextMeaningful(q.answer);
    const tabs = imgs.length
        ? (textOk
            ? `<div class="ans-tabs">`
              + `<button class="ans-tab on" data-tab="text" onclick="switchExamAnsTab(this,'text')">文字解析</button>`
              + `<button class="ans-tab" data-tab="img" onclick="switchExamAnsTab(this,'img')">原图解析</button></div>`
            : `<div class="ans-tabs">`
              + `<button class="ans-tab on" data-tab="img" onclick="switchExamAnsTab(this,'img')">原图解析</button></div>`)
        : '';
    const textPane = `<div class="ans-pane ans-pane-text"${imgs.length && !textOk ? ' hidden' : ''}>`
        + `<div class="q-answer-body">${mdBlock(q.answer || '')}</div></div>`;
    const imgPane = imgs.length
        ? `<div class="ans-pane ans-pane-img"${textOk ? ' hidden' : ''}>`
          + imgs.map((p, i) => `<img class="q-ans-img" data-src="${esc(String(p)).replace(/"/g, '&quot;')}" alt="原图解析 ${i + 1}" onclick="zoomAnsImg(this)">`).join('')
          + `</div>`
        : '';
    return tabs + textPane + imgPane;
}
function preloadExamAnsImgs(root) {
    if (!root) return;
    root.querySelectorAll('img.q-ans-img[data-src]').forEach(img => {
        const src = img.getAttribute('data-src');
        if (!src) return;
        img.removeAttribute('data-src');
        img.loading = 'eager';
        img.src = src;
    });
}
function switchExamAnsTab(btn, which) {
    const box = btn.closest('.q-answer');
    if (!box) return;
    box.querySelectorAll('.ans-tab').forEach(b => b.classList.toggle('on', b === btn));
    const tp = box.querySelector('.ans-pane-text');
    const ip = box.querySelector('.ans-pane-img');
    if (tp) tp.hidden = which !== 'text';
    if (ip) ip.hidden = which !== 'img';
    if (which === 'text' && tp) renderMath(tp);
    if (which === 'img' && ip) preloadExamAnsImgs(ip);
}

// 复制文本到剪贴板（clipboard API，非安全上下文降级 execCommand），按钮短暂反馈
function copyTextToClipboard(text, btn, okMsg) {
    const flash = () => {
        const old = btn.textContent;
        btn.textContent = okMsg || '已复制 ✓';
        btn.classList.add('copied');
        setTimeout(() => { btn.textContent = old; btn.classList.remove('copied'); }, 1500);
    };
    const fallback = () => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); flash(); } catch (e) { btn.textContent = '复制失败'; }
        ta.remove();
    };
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(flash).catch(fallback);
    } else fallback();
}
    // 复制本题 LaTeX 源文（题干 + 选项，保留 $...$ 原始命令）——供外部 LaTeX 编辑器/笔记粘贴（只复制题目，不含答案）
    function copyQLatex(btn) {
        const card = btn.closest('.q-card');
        if (!card || !curPaper) return;
        const qid = card.id.replace(/^q-/, '');
        let q = null;
        for (const sec of curPaper.sections || []) {
            const hit = (sec.questions || []).find(x => qidOf(curPaper.id, x.no) === qid);
            if (hit) { q = hit; break; }
        }
        if (!q) return;
        // 与分类页 copyCatQLatex 保持同一格式：年份+题号 / 题干 / 选项（不含答案）
        let text = (curPaper.year ? curPaper.year + '年 题' + q.no + '\n' : '') + (q.stem || '');
        if (q.options && q.options.length) text += '\n' + q.options.join('\n');
        copyTextToClipboard(text, btn, '已复制 ✓');
    }
// 掌握度标记「不熟/不会」互斥切换（与收藏独立；同值再点取消）
function toggleQStatus(btn, qid, v) {
    const nv = toggleStatus(qid, v);
    const rail = btn.closest('.q-status-rail');
    if (rail) {
        rail.querySelector('.q-st-mst').classList.toggle('on', nv === 'mastered');
        rail.querySelector('.q-st-unfam').classList.toggle('on', nv === 'unfamiliar');
        rail.querySelector('.q-st-unk').classList.toggle('on', nv === 'unknown');
    }
    syncStatusChip(btn.closest('.q-card'), qid);   // 头部 chip（🟢掌握/🟡不熟/🔴不会）实时同步
    renderNav();   // 实时刷新悬浮题号标记（🟢掌握/🟡不熟/🔴不会 立即同步到题号球）
}
/** 状态 chip 实时同步（点标记按钮即刷新头部徽标，不必整卡重渲染） */
function syncStatusChip(card, qid) {
    if (!card) return;
    card.querySelectorAll('.q-mark-chip.m-mst,.q-mark-chip.m-unfam,.q-mark-chip.m-unk').forEach(x => x.remove());
    const st = statusOf(qid);
    let html = '';
    if (st === 'mastered') html = '<span class="q-mark-chip m-mst" title="已掌握">🟢 掌握</span>';
    else if (st === 'unfamiliar') html = '<span class="q-mark-chip m-unfam" title="不熟">🟡 不熟</span>';
    else if (st === 'unknown') html = '<span class="q-mark-chip m-unk" title="不会">🔴 不会</span>';
    if (!html) return;
    const head = card.querySelector('.q-head');
    if (!head) return;
    const anchor = head.querySelector('.q-fav-date, .q-year, .q-fav, .q-copy-latex');
    if (anchor) anchor.insertAdjacentHTML('beforebegin', html);
    else head.insertAdjacentHTML('beforeend', html);
}

// ============ 做题模式：隐藏答案/思路/点评入口，仅保留笔记可写 ============
let examMode = false;
function applyExamMode() {
    const el = document.getElementById('examMain');
    if (el) el.classList.toggle('exam-mode', examMode);
    const btn = document.getElementById('examModeBtn');
    if (btn) btn.classList.toggle('on', examMode);
    const allBtn = document.getElementById('examAllAnsBtn');
    if (allBtn) {
        allBtn.disabled = examMode;   // 做题模式下不允许一键展开答案
        if (examMode) { allBtn.textContent = '🔼 展开全部答案'; allBtn.classList.remove('on'); }
    }
    // 进入做题模式：把已展开的答案/思路/点睛全部收起（防考试中误翻到已看内容）
    if (el) {
        el.querySelectorAll('.q-answer, .q-idea, .q-tips').forEach(s => { s.hidden = true; });
        el.querySelectorAll('.q-op[data-act="answer"], .q-op[data-act="idea"]').forEach(b => {
            b.classList.remove('on');
            b.textContent = b.dataset.act === 'answer' ? '查看答案' : '查看思路';
        });
    }
    if (examMode) examAllAnsOpen = false;
}
function toggleExamMode(btn) {
    examMode = !examMode;
    try { localStorage.setItem('examMode', examMode ? '1' : '0'); } catch (e) { }
    applyExamMode();
    if (examMode) noteHintLocal('做题模式已开启：答案/思路/点评不可查看，可安心刷题（笔记照常可写）');
    else noteHintLocal('已退出做题模式');
}
// 轻量全局提示（做题模式状态反馈）
let _examModeHintT = null;
function noteHintLocal(msg) {
    let el = document.getElementById('examModeHint');
    if (!el) {
        el = document.createElement('div');
        el.id = 'examModeHint';
        el.className = 'exam-mode-hint';
        document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(_examModeHintT);
    _examModeHintT = setTimeout(() => el.classList.remove('show'), 2200);
}

function secTag(secIdx) {
    return ['一', '二', '三', '四', '五'][secIdx] || (secIdx + 1);
}

// 一键展开/收起当前卷所有题卡的答案
let examAllAnsOpen = false;
function examToggleAllAnswers(btn) {
    examAllAnsOpen = !examAllAnsOpen;
    const el = document.getElementById('examMain');
    if (!el) return;
    el.querySelectorAll('.q-card').forEach(card => {
        const sec = card.querySelector('.q-answer');
        const b = card.querySelector('.q-op[data-act="answer"]');
        if (sec) sec.hidden = !examAllAnsOpen;
        if (b) {
            b.classList.toggle('on', examAllAnsOpen);
            b.textContent = examAllAnsOpen ? '收起答案' : '查看答案';
        }
    });
    if (examAllAnsOpen) {
        renderMath(el);
        fillExamNoteImgs(el);
        preloadExamAnsImgs(el);
    }
    btn.classList.toggle('on', examAllAnsOpen);
    btn.textContent = examAllAnsOpen ? '🔽 收起全部答案' : '🔼 展开全部答案';
}

function renderCurrent() {
    examAllAnsOpen = false;   // 切卷/重绘时重置
    // 顶栏「展开全部答案」按钮状态同步（固定按钮不随 renderCurrent 重建）
    const allBtn = document.getElementById('examAllAnsBtn');
    if (allBtn) { allBtn.textContent = '🔼 展开全部答案'; allBtn.classList.remove('on'); }
    const el = document.getElementById('examMain');
    if (!curPaper) { el.innerHTML = '<div class="loading">请选择一套卷</div>'; return; }
    const review = reviewGet(curPaper.id);
    const reviewText = review.trim();
    let html = `<div class="paper-head">
        <div class="paper-head-top">
            <h1>${curPaper.title}</h1>
            <button class="review-btn${review.trim() ? ' has' : ''}" data-pid="${curPaper.id}" title="写试卷点评" onclick="openReviewPop('${curPaper.id}', this)">▦</button>
        </div>
        <div class="paper-meta">共 ${curPaper.sections.reduce((a, s) => a + s.questions.length, 0)} 题 · 满分 150 分</div>
        ${reviewText ? `<div class="paper-review-line">💬 ${esc(reviewText)}</div>` : ''}
    </div>`;
    let shown = 0, total = 0;
    curPaper.sections.forEach((sec, si) => {
        const secQs = sec.questions.filter(q => !favOnly || isFav(qidOf(curPaper.id, q.no)));
        total += sec.questions.length;
        shown += secQs.length;
        if (!secQs.length) return;
        html += `<div class="q-section">
            <div class="q-section-title">${sec.title}</div>`;
        secQs.forEach(q => { html += qCard(curPaper, sec, q, si); });
        html += '</div>';
    });
    if (favOnly && shown === 0) {
        html += '<div class="empty-tip">还没有收藏的题目，点击题目右上角 ☆ 收藏。</div>';
    }
    el.innerHTML = html + (favOnly ? `<div class="fav-count">收藏 ${shown}/${total} 题</div>` : '');
    renderMath(el);
    // 默认展开的笔记预览回填 [图:id] 贴图
    el.querySelectorAll('.q-note-preview:not([hidden])').forEach(pv => fillExamNoteImgs(pv));
    renderNav();
}

/** 右侧题号导航：显示当前套卷全部题号，点击跳转；滚动高亮当前题 */
function renderNav() {
    const el = document.getElementById('floatQNo');
    if (!el) return;
    const list = document.getElementById('floatQList');
    if (!curPaper) { el.textContent = '—'; if (list) list.innerHTML = ''; return; }
    const all = [];
    curPaper.sections.forEach((sec, si) => {
        sec.questions.forEach(q => all.push({ no: q.no, tag: secTag(si) }));
    });
    const favOnlyOn = favOnly;
    el.textContent = curPaper.year + '年';
    if (list) list.innerHTML = all.map(({ no, tag }) => {
        // 题号球上标出 🟡不熟 / 🔴不会（与题卡标记一致）
        const st = statusOf(qidOf(curPaper.id, no));
        const markCls = st ? (st === 'unknown' ? ' mark-unk' : st === 'mastered' ? ' mark-mst' : ' mark-unf') : '';
        const stTxt = st === 'unknown' ? '·🔴不会' : st === 'mastered' ? '·🟢掌握' : st === 'unfamiliar' ? '·🟡不熟' : '';
        return `<button class="nav-q${markCls}${favOnlyOn && !isFav(qidOf(curPaper.id, no)) ? ' hidden' : ''}"
            data-navq="${no}" title="${tag}${no} 题${stTxt}" onclick="jumpToQ(${no})">${no}</button>`;
    }).join('');
    highlightNav();
}

/** 滚动时高亮视口内当前题 */
function highlightNav() {
    const cards = Array.from(document.querySelectorAll('.q-card'));
    const btns = document.querySelectorAll('.nav-q');
    if (!cards.length || !btns.length) return;
    const half = window.innerHeight * 0.45;
    let cur = null;
    for (const c of cards) {
        const r = c.getBoundingClientRect();
        if (r.top <= half) cur = c; else break;
    }
    const curNo = cur ? cur.getAttribute('data-qno') : null;
    btns.forEach(b => b.classList.toggle('on', b.getAttribute('data-navq') === curNo));
}

/** 记录当前套卷 + 视口内题号（节流 + 退出时保存） */
function saveExamPos() {
    if (!curPaper) return;
    let no = null;
    const half = window.innerHeight * 0.45;
    for (const c of document.querySelectorAll('.q-card')) {
        if (c.getBoundingClientRect().top <= half) no = c.getAttribute('data-qno');
        else break;
    }
    try { localStorage.setItem(EXAM_POS_KEY, JSON.stringify({ paperId: curPaper.id, no })); }
    catch (e) { /* 忽略 */ }
}

function jumpToQ(no) {
    const el = document.getElementById('q-' + qidOf(curPaper.id, no));
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

let _qPosTimer = null;
window.addEventListener('scroll', () => {
    highlightNav();
    if (!_qPosTimer) _qPosTimer = setTimeout(() => { _qPosTimer = null; saveExamPos(); }, 600);
}, { passive: true });
window.addEventListener('resize', () => { highlightNav(); });
window.addEventListener('beforeunload', saveExamPos);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveExamPos(); });

function renderMath(root) {
    if (!window.katex || !root) return;
    try {
        renderMathInElement(root, {
            delimiters: [
                { left: '$$', right: '$$', display: true },
                { left: '\\[', right: '\\]', display: true },
                { left: '\\(', right: '\\)', display: false },
                { left: '$', right: '$', display: false },
            ],
            throwOnError: false,
        });
    } catch (e) { /* ignore */ }
}

function openPaper(id) {
    curPaper = papers.find(p => p.id === id);
    renderPaperList();
    renderCurrent();
    const sub = document.getElementById('examSub');
    if (sub && curPaper) sub.textContent = curPaper.title;
    const q = document.querySelector('.q-card');
    if (q) q.scrollIntoView();
}

async function init() {
    const [resp, cui6Resp, cuiFinalResp, mock26Resp, yt4Resp, zs4Resp, mock27Resp] = await Promise.all([
        fetch('data/exam.json'),
        fetch('data/mn27_cui6_papers.json').catch(() => null),
        fetch('data/mn27_cui_final_papers.json').catch(() => null),
        fetch('data/mn26_papers.json').catch(() => null),
        fetch('data/mn27_yt4_papers.json').catch(() => null),
        fetch('data/mn27_zs4_papers.json').catch(() => null),
        fetch('data/mn27_papers.json').catch(() => null)
    ]);
    if (!resp.ok) throw new Error('加载真题失败: ' + resp.status);
    papers = await resp.json();
    // 模拟卷是独立题源，加载失败不影响真题页可用（老缓存/离线时优雅降级）
    // 顺序：27 崔命六套卷（用户 2026-11-28 要求放最前）→ 27 小崔终极卷（2026-12-09 要求放崔5后）→ 26 押题王四套 → 27 押题王四套·第一套 → 27 张宇四套 → 原有 27 模拟卷
    for (const mr of [cui6Resp, cuiFinalResp, mock26Resp, yt4Resp, zs4Resp, mock27Resp]) {
        if (!mr || !mr.ok) continue;
        try {
            const mocks = await mr.json();
            if (Array.isArray(mocks) && mocks.length) papers = papers.concat(mocks);
        } catch (e) { console.warn('模拟卷数据解析失败', e); }
    }
    // 必须在模拟卷并入 papers 之后建映射：终极卷 20 道复用题沿用 core_bank/真题主键，
    // 笔记/收藏/掌握度与分类页、核心题库、真题页同源（新 qid 上的旧数据一次性搬迁）。
    examLink = {};
    for (const p of papers) {
        for (const s of (p.sections || [])) {
            for (const q of (s.questions || [])) {
                if (q.linkedQid) examLink[p.id + '-' + q.no] = String(q.linkedQid);
            }
        }
    }
    migrateMockLinkedKeys();
    const favBtn = document.getElementById('favOnly');
    if (favBtn) favBtn.classList.toggle('on', favOnly);
    // 悬浮导航初始状态
    const fq = document.getElementById('floatQ');
    if (fq) {
        fq.classList.toggle('collapsed', navCollapsed);
        fq.classList.toggle('expanded', !navCollapsed);
    }
    // 恢复上次浏览位置：套卷 + 题号
    let startPaper = papers[0] || null;
    let startNo = null;
    try {
        const pos = JSON.parse(localStorage.getItem(EXAM_POS_KEY));
        if (pos && pos.paperId) {
            const p = papers.find(x => x.id === pos.paperId);
            if (p) { startPaper = p; startNo = pos.no ? parseInt(pos.no, 10) : null; }
        }
    } catch (e) { }
    // 支持下钻：exam.html?paper=<套卷id> 定位到该套卷；?paper=<id>&no=<题号> 精确定位到某题（收藏汇总页跳回用）
    const up = new URLSearchParams(location.search);
    const wantPaper = up.get('paper');
    if (wantPaper) {
        const wp = papers.find(x => x.id === wantPaper);
        if (wp) { startPaper = wp; startNo = null; }
        const wantNo = parseInt(up.get('no'), 10);
        if (wp && Number.isFinite(wantNo)) { startNo = wantNo; }
    }
    curPaper = startPaper;
    renderPaperList();
    renderCurrent();
    const sub = document.getElementById('examSub');
    if (sub && curPaper) sub.textContent = curPaper.title;
    // 顶部栏整体折叠（恢复上次状态）+ 高度联动：必须放在定位之前，
    // 否则顶栏由折叠变展开会撑高文档、把刚定位好的题号顶偏。
    restoreTopBar();
    syncTopH();
    // 恢复做题模式状态（隐藏/禁用答案、思路、点评入口，仅保留笔记）
    examMode = localStorage.getItem('examMode') === '1';
    applyExamMode();
    // 滚动到上次题号（收藏过滤下该题可能被隐藏，找不到则留在顶部）
    if (startNo) {
        const qid = qidOf(curPaper.id, startNo);
        const go = () => {
            const el = document.getElementById('q-' + qid);
            if (el) el.scrollIntoView({ block: 'start' });
        };
        go();
        // 批注贴图从 IndexedDB 异步回填、KaTeX 渲染都会改变文档高度，稳定后再校准
        requestAnimationFrame(go);
        window.addEventListener('load', go, { once: true });
    }
    if (window.ResizeObserver) {
        new ResizeObserver(syncTopH).observe(document.getElementById('examTop'));
    } else {
        window.addEventListener('resize', syncTopH);
    }
}

init();

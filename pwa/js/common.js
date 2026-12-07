/* 数学记忆卡片 - 前端通用JS：夜间模式 + 今日学习计时器（改自 408 刷题 common.js） */

// ============ 夜间模式：尽早给 <html> 加 .dark，减少闪白 ============
function isDarkOn() {
    return localStorage.getItem('darkMode') === '1';
}

function applyDark() {
    document.documentElement.classList.toggle('dark', isDarkOn());
}

applyDark();

// ============ 接管浏览器的滚动恢复 ============
// 浏览器默认 scrollRestoration='auto'，刷新后会自行把页面滚回「刷新前的位置」，
// 与页面自己用 localStorage 做的定位（真题题号 / 笔记章节+滚动量）互相覆盖，表现为：
//   F5 普通刷新 → 浏览器的恢复后执行并赢，看不到跳转（甚至停在顶部）
//   Ctrl+Shift+R 强刷 → Chrome 硬性重载不做滚动恢复（重置到顶部），只剩 JS 定位生效 → 看到「自动跳转」
// 这里统一切成 manual，滚动位置完全交给各页面自己的逻辑，两种刷新行为一致。
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// ============ 今日学习计时器（按天累计，存localStorage，页面不可见时暂停） ============
(function () {
    const el = document.getElementById('navTimer');
    if (!el) return;

    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('studyTimerDate') !== today) {
        localStorage.setItem('studyTimerDate', today);
        localStorage.setItem('studyTimerSec', '0');
    }

    function fmt(sec) {
        const h = String(Math.floor(sec / 3600)).padStart(2, '0');
        const m = String(Math.floor(sec % 3600 / 60)).padStart(2, '0');
        const s = String(sec % 60).padStart(2, '0');
        return `${h}:${m}:${s}`;
    }

    function render() {
        el.textContent = '⏱ ' + fmt(parseInt(localStorage.getItem('studyTimerSec') || '0', 10));
    }

    render();
    setInterval(() => {
        if (document.hidden) return;  // 切走标签页/窗口时暂停计时
        const sec = parseInt(localStorage.getItem('studyTimerSec') || '0', 10) + 1;
        localStorage.setItem('studyTimerSec', String(sec));
        render();
    }, 1000);
})();

// ============ 夜间模式开关（样式全部由 CSS .dark 接管） ============
function renderDarkSwitch() {
    const btn = document.getElementById('darkSwitch');
    const state = document.getElementById('darkState');
    if (!btn || !state) return;
    const on = isDarkOn();
    btn.classList.toggle('on', on);
    state.textContent = on ? '开' : '关';
}

function toggleDark() {
    localStorage.setItem('darkMode', isDarkOn() ? '0' : '1');
    applyDark();
    renderDarkSwitch();
}

renderDarkSwitch();

// ============ Service Worker 注册 + 新版本自动刷新 ============
// 部署新版本后，旧 SW 仍控制当前页面；这里监听新 SW 激活并自动重载，
// 避免「强刷一次还是旧版」的困扰（SW 双刷新问题）。
(function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    let reloaded = false;
    // 仅当页面原本就已被 SW 控制（即部署前的旧版本）时，才在 controllerchange 后重载，
    // 避免「首次访问 SW 刚 claim」也触发一次多余刷新。
    const wasControlled = !!navigator.serviceWorker.controller;
    function showUpdateBanner(reg) {
        if (document.getElementById('swUpdateBanner')) return;
        const b = document.createElement('div');
        b.id = 'swUpdateBanner';
        b.innerHTML = '发现新版本，<a href="#" id="swUpdateReload">点击刷新</a>';
        b.setAttribute('style', 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;' +
            'background:var(--accent,#2b8a6b);color:#fff;padding:8px 14px;border-radius:8px;' +
            'cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25);font-size:14px');
        b.querySelector('#swUpdateReload').addEventListener('click', e => {
            e.preventDefault();
            if (reg && reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            location.reload();
        });
        document.body.appendChild(b);
    }
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').then(reg => {
            reg.addEventListener('updatefound', () => {
                const nw = reg.installing;
                if (!nw) return;
                nw.addEventListener('statechange', () => {
                    if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(reg);
                });
            });
            if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg);
        }).catch(err => console.warn('SW 注册失败（file:// 下属正常）:', err));
        // 新 SW 接管后自动重载一次，确保拿到最新资源（仅限原本已被控制的页面）
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (reloaded || !wasControlled) return;
            reloaded = true;
            location.reload();
        });
    });
})();

// ============ 思路/点睛 → 批注可粘贴格式（全局 copy 拦截） ============
// 需求：真题页「思路/点睛」手动框选复制到批注笔记时，希望少换行、公式可再渲染为图形。
// 实现：渲染侧 .q-idea / .q-tip-sec 挂 data-copy-md（源 md），.q-tips 挂 data-copy-tips（{段key:md}）。
//       用户在此类容器内复制（含整块跨段框选）时，改写剪贴板为「批注友好 HTML/纯文本」：
//         - **粗体** → <b>（批注保存后为 <b> 令牌，查看加粗）
//         - 每个逻辑行一个 <div>（批注序列化时每块单换行、无多余空行/大段留白）
//         - $...$ / $$...$$ 公式保留源码 —— 批注预览/查看即渲染成公式图形，且可再编辑
// 供各页渲染端挂 data-copy-md / data-copy-tips 用的属性转义（含双引号）
window.copyMdAttr = function (md) {
    return String(md).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
};
// 笔记图片令牌提取（[图:id] → id 数组）。放在 common.js 供真题页/分类页/收藏页共用——
// 原先只在 exam.js 定义，分类页 noteInput 落盘回调调用它会抛 ReferenceError，
// 导致自动保存整段中断（localStorage 不写入、预览不刷新）＝「连续粘贴图片看不到效果」。
window.examImgRefs = function (t) {
    return [...(t || '').matchAll(/\[图:([a-z0-9]+)\]/g)].map(m => m[1]);
};
// ============ 剪贴板图片提取（批注 / 做题笔记 / 易错本共用，2026-12-04）============
// 背景：焦点在标题框或格式按钮时按 Ctrl+V，paste 事件派发到那个元素，到不了编辑器——
// 用户表现为「没写正文时贴图插不进去」。各编辑器把监听提升到编辑容器后统一调这两个函数：
//   ① clipboardHasImage 同步判定（决定是否 preventDefault）
//   ② clipboardImageFiles 异步取图（image item + text/html 里的 data: / http(s) 图）
// 支持 http(s) URL 是为了兼容「从网页复制图片」——剪贴板只有 text/html 里的远程图地址。
window.clipboardHasImage = function (cd) {
    if (!cd) return false;
    const items = [...(cd.items || [])];
    if (items.some(i => i.type && i.type.indexOf('image/') === 0)) return true;
    let html = '';
    try { html = cd.getData && cd.getData('text/html') || ''; } catch (e) { }
    return /<img[^>]+src=["'](?:data:image\/|https?:\/\/)/i.test(html);
};
window.clipboardImageFiles = function (cd) {
    const items = [...((cd && cd.items) || [])];
    const files = items.filter(i => i.type && i.type.indexOf('image/') === 0)
        .map(i => { try { return i.getAsFile(); } catch (e) { return null; } }).filter(Boolean);
    let html = '';
    try { html = (cd && cd.getData && cd.getData('text/html')) || ''; } catch (e) { }
    if (!html) return Promise.resolve(files);
    const srcs = [...html.matchAll(/<img[^>]+src=["'](data:image\/[^"']+|https?:\/\/[^"']+)["']/gi)].map(m => m[1]);
    return Promise.all(srcs.map(src => {
        if (src.indexOf('data:') === 0) {
            try {
                const i = src.indexOf(','), meta = src.slice(5, i), b64 = atob(src.slice(i + 1));
                const arr = new Uint8Array(b64.length);
                for (let k = 0; k < b64.length; k++) arr[k] = b64.charCodeAt(k);
                return Promise.resolve(new File([arr], 'img.png', { type: meta.split(';')[0] || 'image/png' }));
            } catch (e) { return Promise.resolve(null); }
        }
        // http(s) 远程图：fetch 成 blob（跨域失败就跳过，不影响其它图）
        return fetch(src).then(r => r.ok ? r.blob() : null)
            .then(b => b && b.size ? new File([b], 'img.png', { type: b.type || 'image/png' }) : null)
            .catch(() => null);
    })).then(more => files.concat(more.filter(Boolean)));
};
(function () {
    var TIP_LABEL = { gs: '公式', yc: '易错', jq: '技巧', zy: '注意' };
    function escC(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    // 行内处理：转义 → 公式占位保护 → **加粗** → 还原公式
    function lineToAnnotHtml(line) {
        var h = escC(line);
        var math = [];
        h = h.replace(/(\$\$[\s\S]*?\$\$|\$[^$\n]*?\$)/g, function (m) {
            math.push(m);
            return '\u0000' + (math.length - 1) + '\u0000';
        });
        h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
        h = h.replace(/\u0000(\d+)\u0000/g, function (m, i) { return math[+i]; });
        return h;
    }
    // md → annotate 粘贴 HTML（每非空逻辑行一个 div；顺带在 md 里剥掉多余段落）
    function mdToAnnotHtml(md) {
        if (!md) return '';
        var divs = [];
        String(md).split('\n').forEach(function (raw) {
            var l = raw.trim();
            if (!l) return;
            divs.push('<div>' + lineToAnnotHtml(l) + '</div>');
        });
        return divs.join('');
    }
    // 找选区锚点/终点都落在的「最近批注源容器」
    function srcBox(sel) {
        var node = function (n) { return n && n.nodeType === 3 ? n.parentElement : n; };
        var a = node(sel.anchorNode), f = node(sel.focusNode);
        if (!a || !f) return null;
        var aBox = a.closest('[data-copy-md],[data-copy-tips]');
        var fBox = f.closest('[data-copy-md],[data-copy-tips]');
        if (!aBox || !fBox) return null;
        // 同一容器；或分处不同 q-tip-sec 但同属一个 .q-tips（整块点睛）→ 用 q-tips 容器
        if (aBox === fBox) return aBox;
        var aTips = aBox.closest('.q-tips'), fTips = fBox.closest('.q-tips');
        if (aTips && aTips === fTips) return aTips;
        return null;
    }
    // 组装该容器的批注 HTML：idea=单 md；tip-sec=label+单段；q-tips=整块各段
    function boxToAnnotHtml(box) {
        var tips = box.dataset ? box.dataset.copyTips : null;
        if (tips) {
            var obj = {};
            try { obj = JSON.parse(tips); } catch (e) { obj = {}; }
            var out = [];
            ['gs', 'yc', 'jq', 'zy'].forEach(function (k) {
                var md = obj[k];
                if (!md) return;
                out.push('<div><b>' + (TIP_LABEL[k] || k) + '</b>：</div>' + mdToAnnotHtml(md));
            });
            return out.join('');
        }
        if (box.dataset && box.dataset.copyKey) {   // 单段点睛（带标签）
            var label = TIP_LABEL[box.dataset.copyKey] || box.dataset.copyKey;
            return '<div><b>' + label + '</b>：</div>' + mdToAnnotHtml(box.dataset.copyMd || '');
        }
        return mdToAnnotHtml(box.dataset ? (box.dataset.copyMd || '') : '');
    }

    document.addEventListener('copy', function (e) {
        var sel = window.getSelection && window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        var box = srcBox(sel);
        if (!box) return;               // 思路/点睛外：保持系统默认复制
        // 全选（≥85%）→ 改写为「批注友好」格式；部分选择 → 提取选区内 LaTeX 源码
        // （KaTeX 渲染后的字形不含源码，直接复制粘贴到编辑面板无法再渲染；
        //   把选中的 .katex 还原为 $...$ / $$...$$，文字保持原样，让用户自由复制片段）
        var full = (box.textContent || '').replace(/\s+/g, ' ').trim();
        var part = (String(sel) || '').replace(/\s+/g, ' ').trim();
        if (full && part.length < full.length * 0.85) {
            e.preventDefault();
            var rng = sel.getRangeAt(0);
            // 选区边界落在公式内部时，扩展到完整 .katex（半个公式无法还原）
            function edgeKatex(node) {
                var el = node && node.nodeType === 3 ? node.parentElement : node;
                var k = el && el.closest ? el.closest('.katex') : null;
                return (k && box.contains(k)) ? k : null;
            }
            var sk = edgeKatex(rng.startContainer);
            if (sk) { try { rng.setStartBefore(sk); } catch (e2) { } }
            var ek = edgeKatex(rng.endContainer);
            if (ek) { try { rng.setEndAfter(ek); } catch (e2) { } }
            var tmp2 = document.createElement('div');
            tmp2.appendChild(rng.cloneContents());
            Array.prototype.forEach.call(tmp2.querySelectorAll('.katex'), function (k) {
                var ann = k.querySelector('annotation[encoding="application/x-tex"]');
                var tex = ann ? ann.textContent : '';
                if (!tex) return;
                var disp = !!k.closest('.katex-display');
                k.parentNode.replaceChild(document.createTextNode(disp ? '$$' + tex + '$$' : '$' + tex + '$'), k);
            });
            var text2 = (tmp2.textContent || '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
            try {
                if (e.clipboardData && e.clipboardData.setData) {
                    e.clipboardData.setData('text/plain', text2);
                    e.clipboardData.setData('text/html', tmp2.innerHTML);
                }
            } catch (err) { }
            return;
        }
        e.preventDefault();
        var html = boxToAnnotHtml(box);
        var tmp = document.createElement('div');
        tmp.innerHTML = html;
        // 纯文本按「行」拆分（div 间换行），避免长段落全粘在一起
        var parts = [];
        Array.prototype.forEach.call(tmp.querySelectorAll('div'), function (d) { parts.push(d.textContent); });
        if (!parts.length) parts.push(tmp.textContent || '');
        var plain = parts.join('\n').replace(/\n{3,}/g, '\n\n');
        try {
            e.clipboardData.setData('text/html', '<meta charset="utf-8">' + html);
            e.clipboardData.setData('text/plain', plain);
        } catch (err) { /* 个别浏览器只读剪贴板时静默 */ }
    });
})();

// ============ 右栏「本页目录」向左收起（笔记站 index.html） ============
// 过渡全部交给 CSS（.toc transform/opacity + .doc margin-right，均 .15s），
// 这里只切换 body 类与按钮状态，避免 JS 分阶段改样式造成动画抖动。
const TOC_COLLAPSED_KEY = 'notesTocCollapsed';
function applyTocCollapsed(collapsed) {
    const btn = document.getElementById('tocCollapse');
    if (!btn) return;   // 非笔记站页面：不做任何处理
    document.body.classList.toggle('toc-collapsed', collapsed);
    btn.textContent = collapsed ? '‹' : '›';
    btn.title = collapsed ? '展开目录' : '收起目录';
    btn.setAttribute('aria-label', collapsed ? '展开目录' : '收起目录');
}
function toggleTocCollapse() {
    const collapsed = !document.body.classList.contains('toc-collapsed');
    try { localStorage.setItem(TOC_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch (e) { }
    applyTocCollapsed(collapsed);
}
(function restoreTocCollapsed() {
    try {
        if (localStorage.getItem(TOC_COLLAPSED_KEY) === '1') applyTocCollapsed(true);
    } catch (e) { }
})();

// ============ 左栏「文件目录树」向左收起（笔记站 index.html） ============
// 同样只切 body 类，动画交给 CSS（.sidebar transform + .doc margin-left，均 .15s）
const SIDE_COLLAPSED_KEY = 'notesSideCollapsed';
function applySideCollapsed(collapsed) {
    const btn = document.getElementById('sideCollapse');
    if (!btn) return;
    document.body.classList.toggle('side-collapsed', collapsed);
    btn.textContent = collapsed ? '›' : '‹';
    btn.title = collapsed ? '展开目录' : '收起目录';
    btn.setAttribute('aria-label', collapsed ? '展开目录' : '收起目录');
}
function toggleSideCollapse() {
    const collapsed = !document.body.classList.contains('side-collapsed');
    try { localStorage.setItem(SIDE_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch (e) { }
    applySideCollapsed(collapsed);
}
(function restoreSideCollapsed() {
    try {
        if (localStorage.getItem(SIDE_COLLAPSED_KEY) === '1') applySideCollapsed(true);
    } catch (e) { }
})();

// ============ 每日做题数据（2026-10-14）============
// localStorage 'dailyMarks' = { 'YYYY-MM-DD': { qid: 'unknown'|'unfamiliar'|'cleared'|'fav'|'unfav' } }
// 用途：掌握地图置顶显示「每天做了多少题」的打卡数据。
// ⚠️ **只在用户主动操作路径调用**（各页的 toggleStatus / toggleFav）。
//    绝不能改成在 statusSave/favSave 里拦截 —— 那两个函数有 9 处调用，
//    其中 4 处是数据迁移（migrateXxx），会把「搬家」误记成「今天做了题」。
// ⚠️ 同一天同一题只占一条（后写覆盖先写）：计数口径 = 当天做过的**题数**（按 qid 去重）。
// ⚠️ 三处副本都要调用：category.js / exam.js / exam-shared.js 各有一份 toggleStatus·toggleFav。
const DAILY_KEY = 'dailyMarks';
const DAILY_KEEP = 120;               // 只保留最近 120 天，防 localStorage 膨胀

function dailyGet() {
    try { return JSON.parse(localStorage.getItem(DAILY_KEY)) || {}; } catch (e) { return {}; }
}
function dailySave(d) {
    try { localStorage.setItem(DAILY_KEY, JSON.stringify(d)); } catch (e) { }
}
/** 本地日期键 YYYY-MM-DD（用本地时区；别用 toISOString —— 那是 UTC，晚上会差一天） */
function dayKeyOf(ts) {
    const d = ts ? new Date(ts) : new Date();
    const p = n => (n < 10 ? '0' : '') + n;
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
/** 记一笔「今天动过这道题」。kind 仅用于细分展示，计数按 qid 去重。 */
function markDaily(qid, kind) {
    if (!qid) return;
    const d = dailyGet();
    const k = dayKeyOf();
    if (!d[k]) d[k] = {};
    d[k][qid] = kind;
    const keys = Object.keys(d).sort();
    if (keys.length > DAILY_KEEP) {
        for (const old of keys.slice(0, keys.length - DAILY_KEEP)) delete d[old];
    }
    dailySave(d);
}
/** 最近 n 天的每日题数（从旧到新，含今天）。返回 [{ day:'MM-DD', key:'YYYY-MM-DD', n, by:{unknown,unfamiliar,fav}}] */
function dailyRecent(n) {
    const d = dailyGet();
    const out = [];
    const today = new Date();
    for (let i = n - 1; i >= 0; i--) {
        const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        const key = dayKeyOf(dt);
        const rec = d[key] || {};
        const by = { unknown: 0, unfamiliar: 0, fav: 0 };
        let cnt = 0;
        for (const qid in rec) {
            cnt++;
            const v = rec[qid];
            if (v === 'unknown') by.unknown++;
            else if (v === 'unfamiliar') by.unfamiliar++;
            else if (v === 'fav') by.fav++;
        }
        const p = x => (x < 10 ? '0' : '') + x;
        out.push({ day: p(dt.getMonth() + 1) + '-' + p(dt.getDate()), key, n: cnt, by });
    }
    return out;
}
/** 连续打卡天数（从今天往前数，今天为 0 也能算「断签」前的连续段） */
function dailyStreak() {
    const d = dailyGet();
    const today = new Date();
    let streak = 0;
    for (let i = 0; i < 400; i++) {
        const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        const n = Object.keys(d[dayKeyOf(dt)] || {}).length;
        if (n > 0) streak++;
        else if (i > 0) break;      // 今天还没做不算断（从昨天继续数）
    }
    return streak;
}

// ============ 全量导出做题数据（2026-10-14）============
// 为什么**不做白名单**：键名散落在 10+ 个 js 文件里，且大量键是动态拼的
// （examNote-<qid>、selFav-<id>、selNote-<id>…），白名单必漏。
// 同源下 localStorage 里只有本 app 的数据，**全量导出最稳**。
// ⚠️ 不含 IndexedDB 里的图片（笔记贴图在 imgs store；标注/记忆卡另有各自的导出入口）。
async function exportAllData() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) data[k] = localStorage.getItem(k);
    }
    const cntKeys = (k) => { try { return Object.keys(JSON.parse(data[k] || '{}')).length; } catch (e) { return 0; } };
    const cntArr = (k) => { try { const a = JSON.parse(data[k] || '[]'); return Array.isArray(a) ? a.length : 0; } catch (e) { return 0; } };
    const cntPfx = (p) => Object.keys(data).filter(k => k.indexOf(p) === 0).length;

    // IndexedDB 全量（两个库都是「贴图」，Blob → dataURL 才能进 JSON）
    // notesAnnotImg = 笔记标注贴图 ｜ examNoteImg = 做题笔记贴图（category/exam/exam-shared 共用）｜ mistakeNoteImg = 易错本贴图
    const idb = {};
    try { idb['notesAnnotImg'] = await Promise.race([idbDump('notesAnnotImg', 'imgs'), new Promise(r => setTimeout(() => r({}), 4000))]); } catch (e) { }
    try { idb['examNoteImg'] = await Promise.race([idbDump('examNoteImg', 'imgs'), new Promise(r => setTimeout(() => r({}), 4000))]); } catch (e) { }
    try { idb['mistakeNoteImg'] = await Promise.race([idbDump('mistakeNoteImg', 'imgs'), new Promise(r => setTimeout(() => r({}), 4000))]); } catch (e) { }
    const imgN = Object.keys(idb['examNoteImg'] || {}).length + Object.keys(idb['notesAnnotImg'] || {}).length + Object.keys(idb['mistakeNoteImg'] || {}).length;

    const summary = {
        '收藏': cntKeys('examFav'),
        '不熟/不会标记': cntKeys('examStatus'),
        '做题笔记': cntPfx('examNote-'),
        '每日做题': cntKeys('dailyMarks') + ' 天',
        '历史拼卷': cntArr('paperList') + ' 份',
        '好题收藏': cntKeys('goodFav') + ' 题',
        '精选收藏': cntPfx('selFav-') + ' 条',
        '易错笔记': cntArr('mistakeNotes') + ' 条',
        '笔记批注': data['notesAnnot'] ? '有' : '无',
        '贴图': imgN + ' 张',
        'localStorage 键总数': Object.keys(data).length,
    };
    const payload = {
        app: 'math-note',
        v: 2,
        exportedAt: new Date().toISOString(),
        note: '设备迁移用全量快照：localStorage 全部键 + IndexedDB 贴图（dataURL）。'
            + '用「导入数据」一键恢复。标注/记忆卡如需单独备份另有各自入口。',
        summary, data, idb,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '做题数据-' + dayKeyOf() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    const lines = Object.keys(summary).map(k => k + '：' + summary[k]).join('\n');
    alert('已导出「做题数据-' + dayKeyOf() + '.json」（'
        + (blob.size / 1048576).toFixed(1) + ' MB）\n\n' + lines
        + '\n\n换新设备：index 页点「导入数据」选这个文件即可。');
}

/* ---------- IndexedDB 读取 / 恢复（导出导入用） ---------- */
/** 读整个 store：{ key: dataURL 或原值 }。库不存在 / 出错一律返回空对象，不阻塞导出。 */
function idbDump(dbName, storeName) {
    const race = new Promise((resolve) => {
        try {
            const rq = indexedDB.open(dbName);
            rq.onerror = () => resolve({});
            rq.onsuccess = () => {
                const db = rq.result;
                try {
                    const os = db.transaction(storeName).objectStore(storeName);
                    const keysRq = os.getAllKeys();
                    keysRq.onerror = () => { db.close(); resolve({}); };
                    keysRq.onsuccess = () => {
                        const keys = keysRq.result || [];
                        const out = {};
                        if (!keys.length) { db.close(); resolve(out); return; }
                        let done = 0;
                        const fin = () => { if (++done === keys.length) { db.close(); resolve(out); } };
                        keys.forEach(k => {
                            const g = os.get(k);
                            g.onsuccess = () => {
                                const v = g.result;
                                if (v instanceof Blob) {
                                    const fr = new FileReader();
                                    fr.onload = () => { out[k] = fr.result; fin(); };
                                    fr.onerror = () => { out[k] = null; fin(); };
                                    fr.readAsDataURL(v);
                                } else { out[k] = v; fin(); }
                            };
                            g.onerror = () => { out[k] = null; fin(); };
                        });
                    };
                } catch (e) { try { db.close(); } catch (x) { } resolve({}); }
            };
        } catch (e) { resolve({}); }
    });
    return Promise.race([race, new Promise(r => setTimeout(() => r({}), 3000))]);
}
/** 把 { key: dataURL } 写回 store（清空旧数据，覆盖式，配合迁移场景）。 */
function idbRestore(dbName, storeName, records) {
    return new Promise((resolve) => {
        try {
            const rq = indexedDB.open(dbName, 1);
            rq.onupgradeneeded = () => rq.result.createObjectStore(storeName);
            rq.onerror = () => resolve(false);
            rq.onsuccess = () => {
                const db = rq.result;
                try {
                    const tx = db.transaction(storeName, 'readwrite');
                    const os = tx.objectStore(storeName);
                    os.clear();
                    const ids = Object.keys(records || {});
                    if (!ids.length) { db.close(); resolve(true); return; }
                    let pend = ids.length, fin2 = false;
                    const doneOne = () => { if (--pend === 0 && fin2) { db.close(); resolve(true); } };
                    tx.oncomplete = () => { fin2 = true; if (pend === 0) { db.close(); resolve(true); } };
                    setTimeout(() => { fin2 = true; if (pend === 0) { db.close(); resolve(true); } }, 500);
                    ids.forEach(k => {
                        const v = records[k];
                        if (typeof v === 'string' && v.indexOf('data:') === 0) {
                            fetch(v).then(r => r.blob()).then(b => { os.put(b, k); doneOne(); })
                                .catch(() => { os.put(new Blob(), k); doneOne(); });
                        } else { os.put(v, k); doneOne(); }
                    });
                } catch (e) { try { db.close(); } catch (x) { } resolve(false); }
            };
        } catch (e) { resolve(false); }
    });
}
/** 导入：覆盖当前设备的做题数据（localStorage + 两个贴图库）。有确认弹窗。 */
async function importAllData(fileInput) {
    const f = fileInput && fileInput.files && fileInput.files[0];
    if (!f) return;
    let payload = null;
    try { payload = JSON.parse(await f.text()); } catch (e) { alert('文件不是合法 JSON，导入中止。'); return; }
    if (!payload || payload.app !== 'math-note' || !payload.data) {
        alert('这不是本站的导出文件（缺 app/data 字段），导入中止。'); return;
    }
    const s = payload.summary || {};
    const ok = confirm('将【覆盖】当前设备上的全部做题数据：\n\n'
        + '收藏：' + (s['收藏'] || '?') + '\n不熟/不会标记：' + (s['不熟/不会标记'] || '?')
        + '\n做题笔记：' + (s['做题笔记'] || '?') + '\n每日做题：' + (s['每日做题'] || '?')
        + '\n历史拼卷：' + (s['历史拼卷'] || '?') + '\n贴图：' + (s['贴图'] || '?')
        + '\n\n当前设备上的同名数据会被替换。建议先点「导出数据」留一份当前备份。\n\n确定导入？');
    if (!ok) return;
    localStorage.clear();
    for (const k in payload.data) localStorage.setItem(k, payload.data[k]);
    const idb = payload.idb || {};
    await idbRestore('notesAnnotImg', 'imgs', idb['notesAnnotImg'] || {});
    await idbRestore('examNoteImg', 'imgs', idb['examNoteImg'] || {});
    await idbRestore('mistakeNoteImg', 'imgs', idb['mistakeNoteImg'] || {});
    alert('导入完成！页面即将刷新。');
    setTimeout(() => location.reload(), 600);
}

// ============ 核心题库「收到核心题库」增补：导出 / 导入 ============
// 增补题存在 localStorage 的 coreExtraV1（分类题库页卡片上的 📥 按钮写入）。
// 导出给用户备份/换设备；导入按「题源+题干」去重合并。
function exportCoreExtra() {
    let items = [];
    try { items = JSON.parse(localStorage.getItem('coreExtraV1') || '[]') || []; } catch (e) { }
    if (!items.length) {
        alert('还没有收进核心题库的题。\n\n在「分类题库」页任意题目卡片上点「📥 收到核心题库」即可。');
        return;
    }
    const payload = { app: 'math-note', v: 1, kind: 'core-extra', exportedAt: new Date().toISOString(), items };
    const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '核心题库增补-' + dayKeyOf() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    alert('已导出 ' + items.length + ' 道核心增补题。\n\n如需永久并入线上核心题库，把这个文件发给我即可。');
}
function importCoreExtra(input) {
    const f = input && input.files && input.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
        try {
            const o = JSON.parse(rd.result);
            const items = Array.isArray(o) ? o : (o.items || []);
            let arr = [];
            try { arr = JSON.parse(localStorage.getItem('coreExtraV1') || '[]') || []; } catch (e) { }
            const sig = q => String(q.source || '').trim() + '||' +
                String(q.stem || '').replace(/\s+/g, '').slice(0, 120);
            const seen = new Set(arr.map(sig));
            let no = 9000;
            for (const x of arr) if ((x.no || 0) > no) no = x.no;
            let added = 0;
            for (const q of items) {
                if (!q || seen.has(sig(q))) continue;
                no++;
                arr.push(Object.assign({}, q, { no: no, custom: true }));
                seen.add(sig(q));
                added++;
            }
            localStorage.setItem('coreExtraV1', JSON.stringify(arr));
            alert('已导入 ' + added + ' 道（当前共 ' + arr.length + ' 道增补）。\n刷新「分类题库」页后生效。');
        } catch (e) {
            alert('导入失败：' + e.message);
        }
        input.value = '';
    };
    rd.readAsText(f);
}

/* ============ 笔记高亮配色助手（2026-10-27） ============
 * 笔记高亮令牌存的是淡色（#fff3bf / #d0ebff 这类），直接用这个淡色做下划线会"淡对淡"看不见，
 * 直接用这个淡色做背景又几乎等于实心。所以：
 *   hlBg(hex)   -> 同一个色相、降到 42% 不透明度，做底色
 *   hlLine(hex) -> 同一个色相、把饱和度拉高、亮度压到 0.52，做下划线（可见）
 * 颜色仍然是 #rrggbb，反向提取（rgbToHex）不受影响。 */
window.hlBg = function (hex) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
    if (!m) return hex;
    var n = parseInt(m[1], 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',.42)';
};
window.hlLine = function (hex) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
    if (!m) return hex;
    var n = parseInt(m[1], 16);
    var r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    var h = 0, s = 0;
    if (d) {
        s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
        h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? ((b - r) / d + 2) : ((r - g) / d + 4);
        h /= 6;
    }
    s = Math.min(0.58, Math.max(0.42, s * 0.6));
    var L = 0.56;
    var q = L < 0.5 ? L * (1 + s) : L + s - L * s, p = 2 * L - q;
    var f = function (t) {
        t = (t + 1) % 1;
        return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    };
    var to = function (v) { return Math.round(v * 255); };
    return 'rgb(' + to(f(h + 1 / 3)) + ',' + to(f(h)) + ',' + to(f(h - 1 / 3)) + ')';
};

/* ============ 图片放大遮罩（题目页通用，2026-10-30） ============
 * 与笔记页 #imgLightbox 同一套手感：滚轮缩放（以指针为中心，1x~6x）、放大后拖动、
 * 双击在 1x / 2.5x 之间切换、点大图本身 / 遮罩空白 / ✕ / Esc 关闭、左下角显示倍数。
 * 用法：window.zoomOverlayOpen(src)  —— category.js / exam-shared.js 的 zoomAnsImg 都转调它。 */

/* SVG 放大必须改真实宽高：CSS transform:scale 会把矢量栅格化成纹理，放大就糊。
   位图仍走 transform:scale（原始像素有限，不靠重绘）。返回 null 表示位图。 */
window.zoomMediaBase = function (img, src, cb) {
    var isSvg = /\.svg(?:[?#]|$)/i.test(src) || /^data:image\/svg\+xml/i.test(src);
    if (!isSvg) { cb(null); return; }
    function start() {
        var nw = img.naturalWidth || 0, nh = img.naturalHeight || 0;
        function readViewBox(text) {
            var m = text.match(/<svg[^>]*\bviewBox\s*=\s*["']([^"']+)["']/i);
            if (!m) return;
            var p = m[1].trim().split(/[\s,]+/);
            var w = parseFloat(p[2]), h = parseFloat(p[3]);
            if (w > 0 && h > 0) { nw = w; nh = h; }
        }
        function finish() {
            if (!(nw > 0 && nh > 0)) { cb(null); return; }
            var maxW = Math.max(200, window.innerWidth * 0.95);
            var maxH = Math.max(200, window.innerHeight * 0.95);
            var k = Math.min(1, maxW / nw, maxH / nh);
            cb({ w: nw * k, h: nh * k });
        }
        if (/^data:image\/svg\+xml/i.test(src)) {
            try { readViewBox(decodeURIComponent(src.slice(src.indexOf(',') + 1))); } catch (e) {}
            finish(); return;
        }
        // 没有 width/height 的 SVG：naturalWidth 常回落到 300，按 viewBox 补比例
        if ((nw === 300 || !nw) && !/^(https?:)?\/\//i.test(src)) {
            var done = false;
            var fallback = function () { if (!done) { done = true; finish(); } };
            try {
                fetch(src).then(function (r) { return r.text(); }).then(function (t) {
                    readViewBox(t); done = true; finish();
                }).catch(fallback);
                setTimeout(fallback, 1200);
            } catch (e) { fallback(); }
            return;
        }
        finish();
    }
    // 刚设 src 时 naturalWidth 可能还是 0，等图片真正加载完再取基准
    if (img.complete && (img.naturalWidth > 0 || img.naturalHeight > 0)) { start(); return; }
    var fired = false;
    var go = function () { if (fired) return; fired = true; start(); };
    img.addEventListener('load', go, { once: true });
    img.addEventListener('error', go, { once: true });
    setTimeout(go, 1200);
};

/* 位图放大锐化（2026-12-07）：页面里图是缩小显示（下采样）所以锐利；放大后一个源像素
   摊成多个屏幕像素（上采样）必然发虚。放大遮罩里先做一次 UnsharpMask 再交给 <img>，
   只作用于放大视图，不改源文件/数据。SVG 跳过（矢量重绘已锐利）；跨域取不到像素时
   降级返回原 src。结果按 src 缓存，LRU 32 条。 */
function _zoomClamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
function _zoomBoxBlur3(data, w, h) {
    var tmp = new Uint8ClampedArray(data.length), out = new Uint8ClampedArray(data.length);
    var x, y, i, a, b, off;
    for (y = 0; y < h; y++) {
        var row = y * w * 4;
        for (x = 0; x < w; x++) {
            i = row + x * 4;
            a = row + (x === 0 ? 0 : x - 1) * 4;
            b = row + (x === w - 1 ? w - 1 : x + 1) * 4;
            tmp[i]     = (data[a]     + 2 * data[i]     + data[b])     >> 2;
            tmp[i + 1] = (data[a + 1] + 2 * data[i + 1] + data[b + 1]) >> 2;
            tmp[i + 2] = (data[a + 2] + 2 * data[i + 2] + data[b + 2]) >> 2;
            tmp[i + 3] = data[i + 3];
        }
    }
    for (y = 0; y < h; y++) {
        var r0 = (y === 0 ? 0 : y - 1) * w * 4;
        var r1 = y * w * 4;
        var r2 = (y === h - 1 ? h - 1 : y + 1) * w * 4;
        for (x = 0; x < w; x++) {
            off = x * 4;
            out[r1 + off]     = (tmp[r0 + off]     + 2 * tmp[r1 + off]     + tmp[r2 + off])     >> 2;
            out[r1 + off + 1] = (tmp[r0 + off + 1] + 2 * tmp[r1 + off + 1] + tmp[r2 + off + 1]) >> 2;
            out[r1 + off + 2] = (tmp[r0 + off + 2] + 2 * tmp[r1 + off + 2] + tmp[r2 + off + 2]) >> 2;
            out[r1 + off + 3] = 255;
        }
    }
    return out;
}
window.zoomSharpenBitmap = function (src, cb) {
    var fired = false;
    function finish(u) { if (!fired) { fired = true; cb(u || src); } }
    if (/\.svg(?:[?#]|$)/i.test(src) || /^data:image\/svg\+xml/i.test(src)) { finish(src); return; }
    var cache = window._zoomSharpenCache || (window._zoomSharpenCache = new Map());
    if (cache.has(src)) { finish(cache.get(src)); return; }
    var pending = window._zoomSharpenPending || (window._zoomSharpenPending = new Map());
    if (pending.has(src)) { pending.get(src).push(finish); return; }
    pending.set(src, [finish]);
    function notify(u) {
        var list = pending.get(src) || [];
        pending.delete(src);
        cache.set(src, u);
        if (cache.size > 32) {
            var oldest = cache.keys().next().value;
            var oldUrl = cache.get(oldest);
            if (/^blob:/.test(oldUrl)) URL.revokeObjectURL(oldUrl);
            cache.delete(oldest);
        }
        list.forEach(function (f) { f(u); });
    }
    var img = new Image();
    img.onload = function () {
        try {
            var w = img.naturalWidth, h = img.naturalHeight;
            if (!(w > 0 && h > 0)) { notify(src); return; }
            var cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            var ctx = cv.getContext('2d', { willReadFrequently: true });
            if (!ctx) { notify(src); return; }
            ctx.drawImage(img, 0, 0);
            var im = ctx.getImageData(0, 0, w, h);
            var blur = _zoomBoxBlur3(im.data, w, h);
            var d = im.data, amount = 1.2;
            for (var i = 0; i < d.length; i += 4) {
                d[i]     = _zoomClamp255(d[i]     + amount * (d[i]     - blur[i]));
                d[i + 1] = _zoomClamp255(d[i + 1] + amount * (d[i + 1] - blur[i + 1]));
                d[i + 2] = _zoomClamp255(d[i + 2] + amount * (d[i + 2] - blur[i + 2]));
            }
            ctx.putImageData(im, 0, 0);
            if (!cv.toBlob) { notify(src); return; }
            cv.toBlob(function (blob) {
                notify(blob ? URL.createObjectURL(blob) : src);
            }, 'image/png');
        } catch (e) { notify(src); }
    };
    img.onerror = function () { notify(src); };
    img.src = src;
};

(function () {
    var st = { s: 1, x: 0, y: 0, drag: null, svg: false, bw: 0, bh: 0, seq: 0 };
    function box() { return document.getElementById('zoomOverlay'); }
    function apply() {
        var o = box(); if (!o) return;
        var img = o.querySelector('#zoomImg'); if (!img) return;
        if (st.svg && st.bw) {
            img.style.width = (st.bw * st.s) + 'px';
            img.style.height = (st.bh * st.s) + 'px';
            img.style.transform = 'translate(' + st.x + 'px,' + st.y + 'px)';
        } else {
            img.style.width = ''; img.style.height = '';
            img.style.transform = 'translate(' + st.x + 'px,' + st.y + 'px) scale(' + st.s + ')';
        }
        img.style.cursor = st.s > 1 ? (st.drag ? 'grabbing' : 'grab') : 'zoom-in';
        var p = o.querySelector('.zoom-pct');
        if (p) p.textContent = Math.round(st.s * 100) + '%';
    }
    function zoomAt(f, cx, cy) {
        var o = box(); var img = o && o.querySelector('#zoomImg'); if (!img) return;
        var next = Math.min(6, Math.max(1, st.s * f));
        if (Math.abs(next - st.s) < 1e-4) return;
        var r = img.getBoundingClientRect();
        var ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);
        var k = next / st.s;
        st.x -= ox * (k - 1); st.y -= oy * (k - 1); st.s = next;
        if (next === 1) { st.x = 0; st.y = 0; }
        apply();
    }
    function close() {
        var o = box(); if (!o) return;
        o.classList.remove('show');
        st.s = 1; st.x = 0; st.y = 0; st.drag = null;
        apply();
    }
    window.zoomOverlayClose = close;
    window.zoomOverlayOpen = function (src) {
        var o = box();
        if (!o) {
            o = document.createElement('div');
            o.id = 'zoomOverlay';
            o.className = 'zoom-overlay';
            o.innerHTML = '<img id="zoomImg" alt="放大图片">' +
                '<div class="zoom-pct" style="position:fixed;left:16px;bottom:14px;padding:3px 10px;' +
                'border-radius:999px;background:rgba(0,0,0,.5);color:#fff;font-size:12.5px;pointer-events:none">100%</div>' +
                '<button class="zoom-close" title="关闭（Esc）" style="position:fixed;right:14px;top:14px;width:34px;height:34px;' +
                'border:0;border-radius:50%;background:rgba(255,255,255,.14);color:#fff;font-size:15px;line-height:1;cursor:pointer">✕</button>';
            document.body.appendChild(o);

            var img = o.querySelector('#zoomImg');
            img.style.transformOrigin = 'center center';
            img.style.willChange = 'transform';
            var downPt = null, moved = false, clickTimer = null;
            o.addEventListener('wheel', function (e) {
                e.preventDefault();
                zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
            }, { passive: false });
            img.addEventListener('mousedown', function (e) {
                downPt = { x: e.clientX, y: e.clientY }; moved = false;
                if (st.s <= 1) return;
                e.preventDefault();
                st.drag = { x: e.clientX - st.x, y: e.clientY - st.y };
                apply();
            });
            window.addEventListener('mousemove', function (e) {
                if (downPt && Math.abs(e.clientX - downPt.x) + Math.abs(e.clientY - downPt.y) > 6) moved = true;
                if (!st.drag) return;
                st.x = e.clientX - st.drag.x; st.y = e.clientY - st.drag.y; apply();
            });
            window.addEventListener('mouseup', function () {
                if (!st.drag) return;
                st.drag = null; apply();
            });
            // 点大图本身关闭；短延时区分双击缩放，拖动过则不算点击
            img.addEventListener('click', function (e) {
                e.stopPropagation();
                if (moved) { moved = false; return; }
                if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; return; }
                clickTimer = setTimeout(function () { clickTimer = null; close(); }, 200);
            });
            img.addEventListener('dblclick', function (e) {
                e.preventDefault();
                if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
                if (st.s > 1.05) { st.s = 1; st.x = 0; st.y = 0; apply(); }
                else zoomAt(2.5, e.clientX, e.clientY);
            });
            o.addEventListener('click', function (e) {
                if (e.target === o || e.target.closest('.zoom-close')) close();
            });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape') close();
            });
        }
        var im = o.querySelector('#zoomImg');
        var seq = ++st.seq;
        st.s = 1; st.x = 0; st.y = 0; st.drag = null;
        st.svg = false; st.bw = 0; st.bh = 0;
        im.style.maxWidth = ''; im.style.maxHeight = '';
        im.src = src;
        apply();
        window.zoomMediaBase(im, src, function (base) {
            if (seq !== st.seq) return;
            st.svg = !!base; st.bw = base ? base.w : 0; st.bh = base ? base.h : 0;
            im.style.maxWidth = base ? 'none' : '';
            im.style.maxHeight = base ? 'none' : '';
            apply();
            // 位图换锐化版：只在放大视图生效，源图不变；换了 src 后基准宽高不变
            if (!base && window.zoomSharpenBitmap) {
                window.zoomSharpenBitmap(src, function (sharp) {
                    if (seq !== st.seq || sharp === src) return;
                    im.src = sharp;
                    apply();
                });
            }
        });
        o.classList.add('show');
    };
})();

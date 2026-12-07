/* 考研数学笔记 - 阅读器：notes.json 加载 + Markdown 渲染 + 目录树 + 页内导航 + 搜索 */

const SUBJECT_NAMES = { zy: '考前21记', gs: '高等数学', xd: '线性代数' };

let notes = [];            // 全部笔记（notes.json）
let cur = null;            // 当前笔记
let searchIndex = [];      // 扁平搜索索引 [{ni, ci, text}]
let lastHits = [];         // 最近一次搜索的结果（供点击精确定位）
let pendingLocate = null;  // 待定位的命中项（跨笔记跳转渲染完后消费）
const openFiles = {};      // 侧栏文件展开状态（用户点击控制）
const openGroups = JSON.parse(localStorage.getItem('openGroups') || '{}');  // 科目分组收缩状态（默认展开）

const SUBJ_FILTER_KEY = 'searchSubjFilter';   // 搜索学科过滤（localStorage 记忆）
let subjFilter = localStorage.getItem(SUBJ_FILTER_KEY) || '';
// 「考前21记」已从主站隐藏（数据过滤 + 入口删除）：历史残留的 zy 筛选回落为「全部」，
// 否则搜索会被一个不存在的学科过滤成空结果。
if (subjFilter === 'zy') {
    subjFilter = '';
    try { localStorage.setItem(SUBJ_FILTER_KEY, ''); } catch (e) { }
}

const POS_KEY = 'readerLastPos';   // 刷新恢复上次浏览位置：{id, ch, y}
let firstRoute = true;             // 首次路由标记（刷新恢复只做一次）

// ============ 收藏薄弱点 → 目录重点标记（fav_focus） ============
// 数据：pwa/data/fav_focus.json { v, levels:{hot,warm}, catNotes:{cid:[{note,ch,h3}]}, q2cat:{qid:cid} }
// 规则：某 L2 知识点的「已收藏 且 标为不会/不熟」题数 ≥hot → 很重点(⭐+加粗)；≥warm → 重点(加粗+主色)。
// 动态：每次路由/收藏变化都实时重算，无需重跑构建脚本（只要知识点已覆盖）。
let favFocus = null;               // null = 未加载/加载失败（静默降级，不显示任何标记）
const FOCUS_HOT_LABEL = '⭐';      // 很重点前缀（与笔记既有 ⭐ 语义一致）

/** 加载 fav_focus.json（失败静默降级） */
async function loadFavFocus() {
    try {
        const resp = await fetch('data/fav_focus.json');
        if (resp.ok) {
            favFocus = await resp.json();
            applyFavFocus();   // 数据可能晚于首屏 route 到达：补刷一次当前笔记的目录
        }
    } catch (e) { /* 离线/文件缺失：保持 null，功能停用不影响主站 */ }
}

/** 读 localStorage 里「已收藏 且 不会/不熟」的 qid 集合（与 exam-shared.js 的键/格式一致） */
function weakFavQids() {
    let fav, st;
    try { fav = JSON.parse(localStorage.getItem('examFav')) || {}; } catch (e) { fav = {}; }
    try { st = JSON.parse(localStorage.getItem('examStatus')) || {}; } catch (e) { st = {}; }
    const out = [];
    for (const qid in fav) {
        const v = st[qid];
        if (v === 'unknown' || v === 'unfamiliar') out.push(qid);
    }
    return out;
}

/** 计算 { "note|ch" : 'hot'|'warm' }，同一题命中多个知识点/多章时按题去重取最高级 */
function computeFocusLevels() {
    if (!favFocus || !favFocus.q2cat || !favFocus.catNotes) return {};
    const { hot, warm } = favFocus.levels || {};
    if (!hot || !warm) return {};
    const q2cat = favFocus.q2cat, catNotes = favFocus.catNotes;
    const cnt = {};                       // cid → 薄弱题数
    for (const qid of weakFavQids()) {
        const cid = q2cat[qid];
        if (cid) cnt[cid] = (cnt[cid] || 0) + 1;
    }
    const rank = { hot: 2, warm: 1 };
    const byCh = {};
    for (const cid in cnt) {
        const lv = cnt[cid] >= hot ? 'hot' : (cnt[cid] >= warm ? 'warm' : null);
        if (!lv || !catNotes[cid]) continue;
        for (const a of catNotes[cid]) {
            const key = a.note + '|' + a.ch;
            if (!byCh[key] || rank[lv] > rank[byCh[key]]) byCh[key] = lv;
        }
    }
    return byCh;
}

/** 给三处目录（左栏 #navTree + 右栏 #tocPane + 正文 doc-toc）的章链接加重点标记。
 *  ⚠️ 左栏 tree-ch 是跨笔记的纯文本锚点：用 data-note 组 key（不能用 cur.id），
 *     且没有 .toc-name 容器，⭐ 直接插到 link 首位。右栏/doc-toc 仍用当前笔记 id。 */
function applyFavFocus() {
    const levels = computeFocusLevels();
    const sel = '#navTree .tree-ch, #tocPane .toc-item, .doc-toc .doc-toc-item';
    document.querySelectorAll(sel).forEach(item => {
        const isTree = item.classList && item.classList.contains('tree-ch');
        const link = isTree ? item : item.querySelector(':scope > .toc-link');
        if (!link || link.dataset.ch == null) return;
        const note = link.dataset.note || (cur && cur.id);
        if (!note) return;
        const lv = levels[note + '|' + link.dataset.ch];
        link.classList.remove('ff-hot', 'ff-warm');
        // ⭐ 宿主：右栏/doc-toc 是 .toc-name；左栏 tree-ch 是纯文本锚点，宿主就是 link 自身
        const host = link.querySelector('.toc-name') || link;
        // 先清掉旧标记（避免重复路由/重建树后叠加）
        host.querySelectorAll('.ff-star').forEach(s => s.remove());
        if (lv === 'hot' || lv === 'warm') {
            link.classList.add(lv === 'hot' ? 'ff-hot' : 'ff-warm');
            if (lv === 'hot' && !host.querySelector('.ff-star')) {
                const star = document.createElement('span');
                star.className = 'ff-star';
                star.textContent = FOCUS_HOT_LABEL;
                host.insertBefore(star, host.firstChild);
            }
        }
    });
}

// ============ 初始化与路由 ============
async function init() {
    loadFavFocus();   // 并行加载重点标记数据，不阻塞笔记首屏
    const resp = await fetch('data/notes.json');
    if (!resp.ok) throw new Error('加载笔记数据失败: ' + resp.status);
    // 隐藏「考前21记」系列（id 以 21记 开头）：数据保留，仅主站不展示、不参与搜索
    notes = (await resp.json()).filter(n => !/^21记/.test(String(n.id || '')));
    buildSearchIndex();
    initSearchSubj();
    renderTree();
    window.addEventListener('hashchange', route);
    // 目录点击（右侧栏 + 正文顶部「本文目录」）：自己接管
    //  → 同 hash 也能定位；点小节会把它所在的章展开
    document.addEventListener('click', e => {
        const a = e.target.closest('#tocPane .toc-link, #tocPane .toc-sub-link, .doc-toc .toc-link, .doc-toc .toc-sub-link');
        if (!a) return;
        e.preventDefault();
        let ch = a.dataset.ch != null ? parseInt(a.dataset.ch, 10) : -1;
        if (ch < 0) {                        // 小节链接若没带 data-ch，从所属条目反推（否则会被当成章号）
            const box = a.closest('.toc-item, .doc-toc-item');
            const lk = box && box.querySelector('.toc-link');
            if (lk && lk.dataset.ch != null) ch = parseInt(lk.dataset.ch, 10);
        }
        tocJump(ch, a.dataset.h3 || '');
    });
    // 页内导航：点击「图形导航」锚点链接平滑滚动到对应 figure（不改动路由 hash）
    document.addEventListener('click', e => {
        const a = e.target.closest('a.jumplink');
        if (!a) return;
        e.preventDefault();
        const el = document.getElementById(a.getAttribute('href').slice(1));
        if (!el) return;
        for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.add('locate-flash');
        setTimeout(() => el.classList.remove('locate-flash'), 1800);
    });
    // 跨标签页收藏/标记变化：同域 storage 事件实时刷新目录重点（用户要求动态更新）
    window.addEventListener('storage', e => {
        if (e.key === 'examFav' || e.key === 'examStatus') applyFavFocus();
    });
    route();
}

/** hash 路由：#/笔记id 或 #/笔记id/章序号 或 #/笔记id/章序号/h3序号（定位到 ### 小节） */
function route() {
    const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
    const note = notes.find(n => n.id === parts[0]) || notes[0];
    const chIdx = parts[1] !== undefined ? parseInt(parts[1], 10) : -1;
    const h3No = parts[2] !== undefined ? parts[2] : '';
    if (note !== cur) {
        cur = note;
        openFiles[note.id] = true;
        renderDoc(note);
        renderToc(note);
        applyFavFocus();   // 收藏薄弱点重点标记（两处目录）；数据未加载时为空操作
        // ⚠️ 左侧树有 32 篇 × 全部章节（约 330 个节点），整棵重建实测 ~240ms，是切笔记卡顿的主因。
        //    这里只做「展开 + 高亮」的增量更新，并放到空闲时段，先让正文上屏。
        syncTreeActive();
        // 换笔记时旧标红已随 DOM 重建消失；但 pendingLocate 带来的新标红由 locateBlock 负责。
    }
    if (h3No && !pendingLocate) {
        jumpInPage(chIdx, h3No);            // 小节优先，顺带展开所在章与折叠块
    } else if (chIdx >= 0 && !pendingLocate) {
        jumpInPage(chIdx, '');
    } else if (!pendingLocate) {
        window.scrollTo(0, 0);
    }
    highlightToc();
    if (pendingLocate) {   // 搜索精确定位：盖过上面的章节级滚动
        if (notes[pendingLocate.ni] === cur) {
            locateBlock(pendingLocate);   // 正文定位到命中行并闪烁
            scrollNavTo(pendingLocate);   // 左侧导航树滚动定位到该笔记/章节
        }
        pendingLocate = null;
    }
    if (firstRoute) { firstRoute = false; restorePos(); }   // 首次加载：刷新后回到上次位置
}

// ============ 刷新重定位：记录/恢复上次浏览位置（笔记+章节+滚动） ============
function savePos() {
    if (!cur) return;
    let ch = -1;
    for (const h of document.querySelectorAll('.note-article h2')) {
        if (h.getBoundingClientRect().top <= 90) ch = parseInt(h.id.slice(3), 10);
        else break;
    }
    // 连小节一起记：刷新后能精确回到「章内的哪一小节」，而不只是章首
    let h3 = '';
    for (const h of document.querySelectorAll('.note-article h3')) {
        if (h.getBoundingClientRect().top <= 90) h3 = h.id.slice(3);
        else break;
    }
    try { localStorage.setItem(POS_KEY, JSON.stringify({ id: cur.id, ch, h3, y: window.scrollY })); }
    catch (e) { /* 配额满忽略 */ }
}

function restorePos() {
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem(POS_KEY)); } catch (e) { }
    if (!pos || !cur || pos.id !== cur.id) return;
    // 若 hash 无章节(默认笔记),直接用记录的笔记+章节(+小节)重建 hash
    const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
    if (parts[0] !== cur.id || (pos.ch >= 0 && parts[1] === undefined)) {
        location.hash = '#/' + cur.id + (pos.ch >= 0 ? '/' + pos.ch : '') + (pos.h3 ? '/' + pos.h3 : '');
        setTimeout(() => applyScroll(pos.y), 50);   // hashchange 渲染完成后恢复滚动
        return;
    }
    // KaTeX 已渲染(renderDoc 同步完成),直接恢复滚动
    applyScroll(pos.y);
}

/** 滚动到 y：图片/字体/批注贴图异步回填会改变文档高度把位置顶偏，故定位后再校准两轮 */
function applyScroll(y) {
    const fix = () => { if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y); };
    window.scrollTo(0, y);
    requestAnimationFrame(fix);
    if (document.readyState === 'complete') fix();
    else window.addEventListener('load', fix, { once: true });
}

// ============ Markdown 渲染（针对导图 md 的语法子集） ============
function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 行内格式：转义 → 图片、锚点链接、加粗、⭐高亮；$...$ 原样保留交给 KaTeX */
function inline(s) {
    return esc(s)
        .replace(/!\[(.*?)\]\((.+?)\)/g, '<img class="li-img" src="$2" alt="$1" loading="lazy">')
        .replace(/\[([^\]]+)\]\(#([A-Za-z0-9_\-]+)\)/g, '<a class="jumplink" href="#$2">$1</a>')
        .replace(/&lt;br\s*\/?&gt;/gi, '<br>')   // esc() 会把 <br> 转义成 &lt;br&gt;，这里还原（表格内换行依赖它）
        .replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>')   // 行内代码（笔记里用来引用其它篇名）
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/⭐+/g, '<span class="star">$&</span>');
}

/** 长条目分行：公式外的"；"后断行；含 ⇔ 等价链（≥2个）时逐条断行，⇔ 显示在下一行开头。
 *  文字原样保留只插 <br>，textContent 不变 → 已有批注/荧光锆点不失效 */
function breakLines(text) {
    // 先数公式外 ⇔ 个数，决定是否按等价链拆行
    let inM = false, iffN = 0;
    for (const ch of text) {
        if (ch === '$') inM = !inM;
        else if (ch === '⇔' && !inM) iffN++;
    }
    const cutIff = iffN >= 2;

    // ⚠️ 切点落在 **加粗** 跨度内时必须补 ** 闭合/续接：硬切会让两段各留落单 **，
    //    渲染成字面星号（且后半段会把后续的 **x** 错配成 <strong>）。
    //    补出来的 ** 会被 inline() 配对成 <strong>，textContent 不变 → 批注/荧光锚点不失效。
    const segs = [];
    let seg = '', inMath = false, inBold = false;
    const flush = () => { segs.push(inBold ? seg + '**' : seg); seg = inBold ? '**' : ''; };
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '$') inMath = !inMath;
        if (ch === '*' && text[i + 1] === '*' && !inMath) { inBold = !inBold; seg += '**'; i++; continue; }
        if (ch === '；' && !inMath) { flush(); continue; }
        if (cutIff && ch === '⇔' && !inMath) {
            if (seg.replace(/\*\*/g, '')) flush();
            seg = (inBold ? '**' : '') + '⇔ ';   // ⇔ 挪到下一行开头，形成箭头对齐的等价链
            continue;
        }
        seg += ch;
    }
    if (seg) segs.push(seg);
    if (segs.length > 1) {
        const first = segs[0];
        let iM = false, cut = -1;
        for (let i = 0; i < first.length; i++) {
            if (first[i] === '$') iM = !iM;
            else if (first[i] === '：' && !iM) { cut = i; break; }
        }
        if (cut >= 0 && cut < first.length - 1) {
            let a = first.slice(0, cut + 1), b = first.slice(cut + 1);
            if ((a.match(/\*\*/g) || []).length % 2 === 1) { a += '**'; b = '**' + b; }
            segs.splice(0, 1, a, b);
        }
    }
    return segs.map(inline).join('<br>');
}

/** 书上原有的批注行：md 里以「📝 批注：」开头（与 mdrender.js 保持一致） */
const ANN_SRC_RE = /^📝\s*批注[：:]/;

/** 列表项样式类：书上批注 / ⚠️ 易错 / 💡 技巧 / 例：例题；⭐ 叠加常考高亮 */
function liClass(text) {
    // 批注行单独成块，不再叠加易错/技巧/常考样式（否则几种底色打架）
    if (ANN_SRC_RE.test(text)) return ' class="li-embed-ann"';
    const cls = [];
    if (text.includes('⚠️')) cls.push('c-warn');
    else if (text.includes('💡')) cls.push('c-tip');
    else if (/^例[：（(]/.test(text.trim())) cls.push('c-example');
    if (text.includes('⭐')) cls.push('c-star');
    return cls.length ? ` class="${cls.join(' ')}"` : '';
}

/** 递归输出嵌套列表；items = [{level, text}] */
function emitList(items, start, level) {
    let html = '<ul>';
    let i = start;
    while (i < items.length && items[i].level >= level) {
        if (items[i].level > level) {
            // 跳级缩进（笔记里很常见：首项或某段整体多缩进）：必须以实际层级递归接管，
            // **不能 continue 丢弃** —— 丢弃会让整段列表内容在页面上凭空消失。
            const [subHtml, subNext] = emitList(items, i, items[i].level);
            html += subHtml; i = subNext; continue;
        }
        const embM = ANN_SRC_RE.exec(items[i].text);
        const isEmb = !!embM;
        const liCls = liClass(items[i].text);   // 批注行的 li-embed-ann 已由 liClass 给出
        const liRaw = isEmb ? ` data-raw="${esc(items[i].text.slice(embM[0].length)).replace(/"/g, '&quot;')}"` : '';
        const anc = items[i].anc ? `<span id="${items[i].anc}" class="anch"></span>` : '';
        // 批注前缀包一层标签 span：只加标签、不改文字 → textContent 不变，
        // 批注锚点与「定位到正文」用的 data-raw 都不受影响。
        let body = breakLines(items[i].text);
        if (isEmb) body = body.replace(/^(📝\s*批注[：:])/, '<span class="ann-src-lab">$1</span>');
        html += `<li${liCls}${liRaw}>` + anc + body;
        let j = i + 1;
        if (j < items.length && items[j].level > level) {
            const [childHtml, next] = emitList(items, j, items[j].level);
            html += childHtml;
            j = next;
        }
        html += '</li>';
        i = j;
    }
    return [html + '</ul>', i];
}

/** 表格行分列：忽略 $...$ 公式内部的 |（如 $\dfrac{|A|}{\lambda}$） */
function splitRow(line) {
    const s = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    const cells = [];
    let cell = '', inMath = false;
    for (const ch of s) {
        if (ch === '$') inMath = !inMath;
        if (ch === '|' && !inMath) { cells.push(cell.trim()); cell = ''; }
        else cell += ch;
    }
    cells.push(cell.trim());
    return cells;
}

function emitTable(rows) {
    let html = '<table>';
    rows.forEach((cells, r) => {
        if (r === 1) return;  // |---|---| 分隔行
        const tag = r === 0 ? 'th' : 'td';
        html += '<tr>' + cells.map(c => `<${tag}>${inline(c)}</${tag}>`).join('') + '</tr>';
    });
    // ⚠️ 必须包一层 .table-wrap：.note-article table 是 width:100% 且 overflow:hidden
    //    对 display:table 自身不生效，宽表（如 线代5 的 8 列表）在窄屏会撑破正文。
    //    .table-wrap 的 overflow-x:auto 早就写在 CSS 里了，只是渲染器一直没接线。
    return '<div class="table-wrap">' + html + '</table></div>';
}

/* ============ 📌 点睛块（::: 点睛 … :::）============
 * 与 js/mdrender.js 保持同步（两份渲染实现为独立副本，改一处必须改两处）。
 * 源 md 写法：::: 点睛 / - **公式**：… / - **易错**：… / - **技巧**：… / - **注意**：… / :::
 * 渲染为 <details class="fold tip-fold"> + 与真题页一致的 .q-tip-sec 四段块。 */
const TIP_SEC_META = [['公式', 'gs', '📌 公式'], ['易错', 'yc', '⚠️ 易错'],
['技巧', 'jq', '💡 技巧'], ['注意', 'zy', '🔍 注意']];

function renderTipsBlock(md) {
    const secs = new Map(), rest = [];
    let cur = null;
    for (const l of md.split('\n')) {
        const m = l.match(/^\s*[-*]\s*\*\*(公式|易错|技巧|注意)\*\*[：:]\s*([\s\S]*)$/);
        if (m) { cur = m[1]; secs.set(cur, [m[2]]); continue; }
        if (!l.trim()) continue;
        if (cur) secs.get(cur).push(l.trim()); else rest.push(l);
    }
    let inner = '';
    const tipsJson = {};
    for (const [key, cls, label] of TIP_SEC_META) {
        const arr = secs.get(key);
        if (!arr || !arr.join('').trim()) continue;
        const segMd = arr.join('\n');
        tipsJson[cls] = segMd;
        inner += `<div class="q-tip-sec tip-${cls}" data-copy-md="${copyMdAttr(segMd)}" data-copy-key="${cls}"><div class="q-tip-label">${label}</div>` +
            `<div class="q-tip-body">${mdToHtml(segMd)}</div></div>`;
    }
    // ⚠️ rest（四段标签之外的行）必须**追加**，而不是只在 inner 为空时才渲染：
    // 旧写法只要识别到任意一段（公式/易错/技巧/注意），rest 整段就被丢掉，内容在页面上凭空消失。
    if (rest.length) inner += `<div class="q-tip-body">${mdToHtml(rest.join('\n'))}</div>`;
    return `<details class="fold tip-fold"><summary>📌 点睛</summary><div class="fold-body q-tips" data-copy-tips="${copyMdAttr(JSON.stringify(tipsJson))}">${inner}</div></details>`;
}

function mdToHtml(md) {
    const lines = md.split('\n').map(l => l.replace(/<!--.*?-->/g, '').replace(/\s+$/, ''));
    const out = [];
    let chIdx = -1;
    let h3Idx = 0;       // h3 全局序号 → id="h3-<n>"，供右侧目录二级项精确跳转/高亮
    const blocks = [];   // 块栈:'fold' | 'nav'，用于正确闭合
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim() || line.startsWith('# ')) { i++; continue; }
        if (line.startsWith('## ')) {
            chIdx++;
            out.push(`<h2 id="ch-${chIdx}">${inline(line.slice(3).trim())}</h2>`);
            i++;
        } else if (line.startsWith('#### ')) {
            out.push(`<h4 class="md-h4">${inline(line.slice(5).trim())}</h4>`);
            i++;
        } else if (line.startsWith('### ')) {
            // 小节标题：不占 chapters（## 才是章），但右侧「本页目录」会把它列成二级项，
            // 所以也要给 id（h3-N 全局递增，避免与 ch-N 混在一起）。
            out.push(`<h3 class="md-h3" id="h3-${h3Idx++}">${inline(line.slice(4).trim())}</h3>`);
            i++;
        } else if (/^:::\s*fold\b/.test(line.trim())) {
            // 折叠块：::: fold 标题 … :::（答案/解析默认收起）
            const title = line.trim().replace(/^:::\s*fold\s*/, '') || '展开';
            out.push(`<details class="fold"><summary>${inline(title)}</summary><div class="fold-body">`);
            blocks.push('fold');
            i++;
        } else if (/^:::\s*nav\b/.test(line.trim())) {
            // 导航块：::: nav … :::（常驻可见，用于图形目录跳转）
            out.push('<div class="graph-nav">');
            blocks.push('nav');
            i++;
        } else if (/^:::\s*点睛/.test(line.trim())) {
            // 点睛块：::: 点睛 … :::（公式/易错/技巧/注意 四段，默认收起）
            const body = [];
            i++;
            while (i < lines.length && lines[i].trim() !== ':::') { body.push(lines[i]); i++; }
            i++;   // 跳过闭合 :::
            out.push(renderTipsBlock(body.join('\n')));
        } else if (line.trim() === ':::') {
            const top = blocks.pop();
            out.push(top === 'nav' ? '</div>' : '</div></details>');
            i++;
        } else if (/^\{#[A-Za-z0-9_\-]+\}$/.test(line.trim())) {
            // 行内锚点：独行 {#id} → 空 span（供::: nav 导航跳转到任意题型/小节）
            out.push(`<span id="${line.trim().slice(2, -1)}" class="anch"></span>`);
            i++;
        } else if (line.trim() === '$$') {
            // 独立公式块：$$ … $$（可跨多行）先合成**一个** div，再交给 KaTeX auto-render。
            // ⚠️ 不能退化成普通段落逐行出 <p>：auto-render 只在一个文本节点里配对 $$，
            //    跨元素必然配对失败，整块公式原样输出成文本（换元法章、双参数点火公式都踩过）。
            const buf = [];
            i++;
            while (i < lines.length && lines[i].trim() !== '$$') { buf.push(lines[i]); i++; }
            i++;   // 跳过收尾 $$
            out.push(`<div class="md-math">$$${esc(buf.join('\n'))}$$</div>`);
        } else if (/^!\[.*?\]\(.+?\)$/.test(line.trim())) {
            // 独行图片：![说明](路径) → figure + 图注；figure 带 id 供页内导航跳转
            const m = line.trim().match(/^!\[(.*?)\]\((.+?)\)$/);
            const fid = 'fig-' + m[2].replace(/^.*\//, '').replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_\-]/g, '_');
            out.push(`<figure class="md-img" id="${fid}"><img src="${esc(m[2])}" alt="${esc(m[1])}" loading="lazy">` +
                (m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : '') + '</figure>');
            i++;
        } else if (/^\s*>/.test(line)) {
            // 引用块：连续 > 行合并成一个 <blockquote>；块内空 > 行渲染成 <br> 保留分段
            const buf = [];
            while (i < lines.length && /^\s*>/.test(lines[i])) {
                buf.push(lines[i].replace(/^\s*>\s?/, ''));
                i++;
            }
            out.push('<blockquote class="md-quote">' +
                buf.map(t => (t.trim() ? breakLines(t.trim()) : '<br>')).join('<br>') + '</blockquote>');
        } else if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
            // 分隔线 --- / *** / ___
            out.push('<hr class="md-hr">');
            i++;
        } else if (/^\s*- /.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*- /.test(lines[i])) {
                const m = lines[i].match(/^(\s*)- (.*)$/);
                let t = m[2], anc = '';
                const am = t.match(/^\{#([A-Za-z0-9_\-]+)\}\s*/);   // 行内锚点 - {#id} 条目
                if (am) { anc = am[1]; t = t.slice(am[0].length); }
                items.push({ level: Math.floor(m[1].length / 2), text: t, anc });
                i++;
            }
            // ⚠️ 起点用「实际最小缩进层级」：写死 0 时，若这段列表整体缩进了 2 空格，
            // emitList 会命中「跳级缩进」容错分支把整段列表 continue 掉（内容凭空消失）。
            const minLv = items.reduce((m, it) => Math.min(m, it.level), 9);
            out.push(emitList(items, 0, minLv)[0]);
        } else if (line.trim().startsWith('|')) {
            const rows = [];
            while (i < lines.length && lines[i].trim().startsWith('|')) {
                rows.push(splitRow(lines[i]));
                i++;
            }
            out.push(emitTable(rows));
        } else {
            out.push(`<p>${breakLines(line.trim())}</p>`);
            i++;
        }
    }
    return out.join('\n');
}

/** 已渲染正文的缓存（含 KaTeX 输出）：同一篇再进来直接复用，省掉 mdToHtml + 全部公式排版（实测 ~70ms）。
 *  ⚠️ 快照必须在 fillDocToc / Annot.apply **之前**抓：目录里带 active 类、批注/荧光是用户态，不能进缓存。
 *  只留最近 4 篇，避免 32 篇正文（每篇 0.3~1MB HTML）把内存吃掉。 */
const _docCache = new Map();
const DOC_CACHE_MAX = 4;

function renderDoc(note) {
    closeMobileNav();   // 切换笔记（含搜索跳转）后收起移动端目录，避免它一直盖住正文
    const el = document.getElementById('docPane');
    // 正文顶部自动生成「本文目录」（章节 ≥ 2 时）。
    // ⚠️ 右栏 `.toc` 在 ≤1150px 被 `display:none` 隐藏，所以这里是窄屏/移动端**唯一**的目录入口，
    //    必须和右侧目录一样给出 ### 小节，否则小屏用户拿不到二级导航（曾经只有一级章）。
    //    小节的 id 要等 mdToHtml 渲染完才知道，所以先渲染正文、再回填目录。
    const cached = _docCache.get(note.id);
    if (cached) {
        el.innerHTML = cached;                 // 命中：省掉解析 md + 700 次 KaTeX
    } else {
        el.innerHTML = `<article class="note-article">
        <div class="doc-crumb">${SUBJECT_NAMES[note.subject]}</div>
        <h1>${inline(note.title)}</h1>
        <div id="docTocSlot"></div>
        ${mdToHtml(note.md)}
    </article>`;
        renderMath(el);                        // 公式渲染完才有缓存价值
        _docCache.set(note.id, el.innerHTML);
        if (_docCache.size > DOC_CACHE_MAX) _docCache.delete(_docCache.keys().next().value);
    }
    fillDocToc(note);
    // 正文里带 ⭐ 的小节标题也标成重点（与右侧目录的 is-key 一致）
    el.querySelectorAll('.note-article h3.md-h3').forEach(h => {
        if (h.textContent.indexOf('⭐') >= 0) h.classList.add('is-key');
    });
    document.title = note.name + ' - 考研数学笔记';
    if (window.Annot) Annot.apply(note.id);  // 恢复用户标注（缓存里不含批注层）
}

/** 回填正文顶部的「本文目录」：章 + 小节（与右侧目录同源，都用 tocItems()）。
 *  数据源必须是**渲染后的 DOM**，因为 h3 的 id 是 mdToHtml 按出现顺序分配的。 */
function fillDocToc(note) {
    const slot = document.getElementById('docTocSlot');
    if (!slot) return;
    const items = tocItems();
    if (items.length < 2) { slot.innerHTML = ''; return; }
    const total = items.reduce((a, c) => a + c.h3s.length, 0);
    const body = items.map((c, i) => {
        const num = `<span class="toc-num">${i + 1}</span>`;
        const kids = c.h3s.length
            ? `<div class="doc-toc-kids">` + c.h3s.map(h =>
                `<a class="toc-sub-link" data-ch="${c.ch}" data-h3="${h.id.slice(3)}" href="#/${note.id}/${c.ch}/${h.id.slice(3)}" title="${esc(h.name)}">${inline(h.name)}</a>`
              ).join('') + `</div>`
            : '';
        return `<div class="doc-toc-item">` +
            `<a class="toc-link" data-ch="${c.ch}" href="#/${note.id}/${c.ch}" title="${esc(c.raw)}">${num}<span class="toc-name">${inline(c.name)}</span></a>` +
            kids + `</div>`;
    }).join('');
    // 正文顶部目录默认**收起**：加了小节之后它会很长（线代4 是 10 章 31 小节），默认展开会把正文顶下去。
    // 记住用户手动展开的选择，下次进来仍保持（2026-10-30 用户要求"小节默认收起"）。
    const dtOpen = localStorage.getItem('docTocOpen') === '1' ? ' open' : '';
    slot.innerHTML = `<details class="doc-toc"${dtOpen}><summary>📑 本文目录（${items.length} 章` +
        (total ? ` · ${total} 小节` : '') + `）</summary><div class="doc-toc-body">${body}</div></details>`;
    const dtEl = slot.querySelector('.doc-toc');
    if (dtEl) dtEl.addEventListener('toggle', () =>
        localStorage.setItem('docTocOpen', dtEl.open ? '1' : '0'));
}

// ============ 左侧目录树 ============
function toggleFile(id) {
    openFiles[id] = !openFiles[id];
    renderTree();
}

function toggleGroup(key) {
    openGroups[key] = openGroups[key] === false;   // 默认展开（undefined 视为开）→ 点击在 false/true 间切换
    localStorage.setItem('openGroups', JSON.stringify(openGroups));
    renderTree();
}


/** 左侧树：只同步「当前笔记展开 + 高亮」，不重建 DOM（切换笔记时用，实测比 renderTree 快两个数量级）。
 *  树还没建过（首次）时才整棵渲染；渲染延后到空闲时段，避免和正文排版抢主线程。 */
let _treeBuilt = false;
function syncTreeActive() {
    const run = () => {
        const el = document.getElementById('navTree');
        if (!el || !_treeBuilt || !el.querySelector('.tree-file')) { renderTree(); return; }
        el.querySelectorAll('.tree-file').forEach(f => {
            const a = f.querySelector('.tree-file-row a');
            const id = a && a.dataset.note;
            const on = !!(cur && id === cur.id);
            f.classList.toggle('active', on);
            f.classList.toggle('open', !!openFiles[id]);
        });
    };
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 250 });
    else setTimeout(run, 0);
}

function renderTree() {
    const el = document.getElementById('navTree');
    const keep = el.scrollTop;
    let html = '';
    const fileHtml = (n) => {
        const active = cur && n.id === cur.id;
        const open = !!openFiles[n.id];
        return `<div class="tree-file ${open ? 'open' : ''} ${active ? 'active' : ''}">
                <div class="tree-file-row">
                    <span class="tree-arrow" onclick="toggleFile('${n.id}')">›</span>
                    <a href="#/${n.id}" data-note="${n.id}">${n.name}</a>
                </div>
                <div class="tree-chs">` +
            n.chapters.map((ch, i) =>
                `<a class="tree-ch" data-note="${n.id}" data-ch="${i}" href="#/${n.id}/${i}">${esc(ch)}</a>`
            ).join('') +
            `</div></div>`;
    };
    for (const key of Object.keys(SUBJECT_NAMES)) {
        const list = notes.filter(n => n.subject === key);
        if (list.length === 0) continue;
        const gOpen = openGroups[key] !== false;
        html += `<div class="tree-group ${gOpen ? 'open' : ''}" onclick="toggleGroup('${key}')">
            <span class="tree-arrow">›</span>${SUBJECT_NAMES[key]}</div>`;
        if (!gOpen) continue;
        for (const n of list) html += fileHtml(n);
    }
    el.innerHTML = html;
    el.scrollTop = keep;
    _treeBuilt = true;
    applyFavFocus();   // 树重建后重打重点标记（class + ⭐ 不会随 innerHTML 保留）
}

// ============ 右侧「本页目录」+ scrollspy ============
/** 章标题自带的编号前缀（「一、」「1.」「(3)」…）。目录左侧已用统一序号胶囊，
 *  若不剥掉会显示成「1一、极限与连续」这种重复编号。
 *  ⚠️ 只剥**显示文本**，绝不改章节 id / data-ch（它们是导航与搜索的键）。 */
function stripChNum(s) {
    return String(s || '')
        .replace(/^\s*[（(]?\d+[)）]?[、.．]\s*/, '')
        .replace(/^\s*[一二三四五六七八九十]+[、.．]\s*/, '')
        .trim() || String(s || '').trim();
}

/** 目录两级项：章（ch-N）+ 该章下的 ### 小节（h3-N）。
 *  ⚠️ 归属靠**文档顺序夹取**，不能按 hierarchy 猜：h3 可能出现在 ::: fold / ::: nav 内部，
 *  用「上一个 h2 的 id 序号」判定所属章在跨块时仍成立。 */
function tocItems() {
    const box = document.querySelector('.note-article');
    if (!box) return [];
    const out = [];
    let curCh = null;
    for (const el of box.querySelectorAll('h2, h3')) {
        if (el.tagName === 'H2') {
            const n = parseInt(el.id.slice(3), 10);
            curCh = { ch: n, name: stripChNum(el.textContent.trim()), raw: el.textContent.trim(), h3s: [] };
            out.push(curCh);
        } else if (el.tagName === 'H3' && curCh) {
            // 小节名里带 ⭐ 的算「重点小节」：目录里单独加重（用户：重点的打打重点）
            const nm = el.textContent.trim();
            curCh.h3s.push({ id: el.id, name: nm, key: nm.indexOf('⭐') >= 0 });
        }
    }
    return out;
}

function renderToc(note) {
    const el = document.getElementById('tocPane');
    const items = tocItems();
    const total = items.reduce((a, c) => a + c.h3s.length, 0);
    const head = `<div class="toc-title">本页目录` +
        `<span class="toc-sub">${items.length} 章${total ? ' · ' + total + ' 小节' : ''}</span></div>`;
    // 章数多时（如 高数1-极限 19 章）给个搜索框，省得来回滚
    const filter = items.length > 12
        ? `<div class="toc-filter"><input id="tocFilter" type="text" placeholder="筛选章节…" autocomplete="off"></div>`
        : '';
    const body = items.map((c, i) => {
        const num = `<span class="toc-num">${i + 1}</span>`;
        const kids = c.h3s.map(h => {
            const n = h.id.slice(3);
            const kc = h.key ? ' is-key' : '';
            return `<a class="toc-sub-link${kc}" data-ch="${c.ch}" data-h3="${n}" href="#/${note.id}/${c.ch}/${n}" title="${esc(h.name)}">${inline(h.name)}</a>`;
        }).join('');
        const cls = 'toc-item' + (c.h3s.length ? ' has-kids' : '');
        return `<div class="${cls}">` +
            `<a class="toc-link" data-ch="${c.ch}" href="#/${note.id}/${c.ch}" title="${esc(c.raw)}">${num}<span class="toc-name">${inline(c.name)}</span></a>` +
            (kids ? `<div class="toc-children">${kids}</div>` : '') +
            `</div>`;
    }).join('');
    el.innerHTML = head + filter + (body || '<div class="toc-empty">本篇暂无章节</div>');
    // 没有 h3 的笔记只有一级项，且不再需要「全部展开」按钮
    const hasSub = total > 0;
    el.classList.toggle('has-sub', hasSub);
    if (hasSub) {
        el.insertAdjacentHTML('afterbegin', `<button class="toc-sub-toggle" id="tocSubToggle" type="button">展开全部小节</button>`);
        document.getElementById('tocSubToggle').addEventListener('click', () => {
            const on = el.classList.toggle('expand-all');
            document.getElementById('tocSubToggle').textContent = on ? '收起全部小节' : '展开全部小节';
        });
    }
    // 章节筛选（只作用于本页目录，不影响正文/搜索）
    const fi = document.getElementById('tocFilter');
    if (fi) fi.addEventListener('input', () => {
        const q = fi.value.trim().toLowerCase();
        el.querySelectorAll('.toc-item').forEach(it => {
            const hit = !q || it.textContent.toLowerCase().includes(q);
            it.classList.toggle('toc-hide', !hit);
        });
    });
}

/** 大知识点（章）之间的分组：标出「已读到哪」的分界。
 *  基础间距由 CSS 的 `.toc-item + .toc-item` 统一给（所有相邻章都有，保证无小节笔记也看得清分界）；
 *  这里只额外标出**最强分界** —— 已滚过的章 与 其后的章之间，拉开更大间距 + 一条淡横线。
 *  刻意保守：只有一个档位，不做「按内容多少分三档」那种会把目录切碎的方案。
 *  ⚠️ 只加/去 class，不改 textContent → 不影响既有划词批注/高亮锚点。 */
function updateTocGroups(activeCh) {
    const el = document.getElementById('tocPane');
    if (!el) return;
    const items = [...el.querySelectorAll('.toc-item')];
    items.forEach(it => it.classList.remove('toc-gap-lg', 'done'));
    items.forEach((it, i) => {
        const link = it.querySelector('.toc-link');
        const ch = link ? parseInt(link.dataset.ch, 10) : -1;
        if (ch >= 0 && activeCh >= 0 && ch < activeCh) it.classList.add('done');
        // 分界画在「下一章」上：上一个已读 + 本章未读 → 这里是阅读进度的分界
        if (i > 0 && items[i - 1].classList.contains('done') && !it.classList.contains('done'))
            it.classList.add('toc-gap-lg');
    });
}

/* ---------- 页内定位（目录点击 / 路由跳转共用） ---------- */
/** 手动点目录后的一小段时间内，不让 scrollspy 改动章的展开状态——
 *  否则滚动途中 scrollspy 会把刚点开的章又收起来（用户看到的「点了小节不展开」）。 */
let tocLockUntil = 0;

/** 瞬时滚到元素：临时关掉 html{scroll-behavior:smooth}。
 *  长笔记里平滑滚动要 1s 以上，期间再点目录会像「点不动」，也会让 scrollspy 中途误判当前章。 */
function scrollToEl(el, pad) {
    if (!el) return;
    const y = el.getBoundingClientRect().top + (window.pageYOffset || 0) - (pad == null ? 16 : pad);
    const html = document.documentElement;
    const prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    // ⚠️ 先钉住当前位置：CSS 的 scroll-behavior:smooth 可能还有一次在途动画（上一步点目录/回顶），
    //    它会在我们跳完之后继续往旧目标跑，表现就是「点了定位不了 / 落点偏掉」。
    window.scrollTo(0, window.pageYOffset || 0);
    window.scrollTo(0, Math.max(0, y));
    requestAnimationFrame(() => { html.style.scrollBehavior = prev; });
    el.classList.add('locate-flash');
    setTimeout(() => el.classList.remove('locate-flash'), 1200);
}

/** 展开右侧目录里指定的章 */
function openTocChapter(ch) {
    const el = document.getElementById('tocPane');
    if (!el || ch < 0) return;
    el.querySelectorAll('.toc-item').forEach(it => {
        const a = it.querySelector('.toc-link');
        if (a && parseInt(a.dataset.ch, 10) === ch) it.classList.add('open');
    });
}

/** 在当前笔记里定位到「章」或「章 + 小节」（小节在 ::: fold 里也会先展开折叠块） */
function jumpInPage(ch, h3) {
    const el = (h3 !== '' && h3 != null)
        ? document.getElementById('h3-' + h3)
        : (ch >= 0 ? document.getElementById('ch-' + ch) : null);
    if (!el) return;
    for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    scrollToEl(el, 20);
    if (ch >= 0) openTocChapter(ch);
    highlightToc();
}

/** 目录点击：hash 没变时浏览器**不会**发 hashchange，必须手动定位
 *  —— 这就是「有时候点了没反应」的根因（点当前章、或重复点同一条）。 */
function tocJump(ch, h3) {
    if (!cur) return;
    const target = '#/' + cur.id + (ch >= 0 ? '/' + ch : '') + (h3 ? '/' + h3 : '');
    tocLockUntil = Date.now() + 1000;
    if (ch >= 0) openTocChapter(ch);
    const curHash = '#' + decodeURIComponent(location.hash.replace(/^#/, ''));
    if (curHash === '#' + decodeURIComponent(target.slice(1))) jumpInPage(ch, h3);
    else location.hash = target;
}

/** 滚动高亮：章 + 小节两级联动。小节命中时，其上方的章也保持 active。 */
function highlightToc() {
    if (!cur) return;
    // 折叠块（details 收起）里的标题 rect 全是 0 → top=0 恒 "≤90"，会被误判成当前项，
    // 把小节高亮/自动展开带到别的章去。这里统一跳过「没有盒子」的标题。
    const h2s = document.querySelectorAll('.note-article h2');
    let activeCh = -1;
    for (const h of h2s) {
        const r = h.getBoundingClientRect();
        if (!r.height && !r.width) continue;          // 不可见（折叠块内）→ 不参与定位
        if (r.top <= 90) activeCh = parseInt(h.id.slice(3), 10);
        else break;
    }
    // 小节：只在**当前章**范围内取（否则上一章最后一个 h3 会抢走高亮，导致刚点开的章又被收起）
    let activeH3 = '', h3Ch = -1;
    for (const h of document.querySelectorAll('.note-article h2, .note-article h3')) {
        if (h.tagName === 'H2') { h3Ch = parseInt(h.id.slice(3), 10); continue; }
        if (h3Ch !== activeCh) continue;
        const r = h.getBoundingClientRect();
        if (!r.height && !r.width) continue;
        if (r.top <= 90) activeH3 = h.id.slice(3);
        else break;
    }
    document.querySelectorAll('.toc-link').forEach(a => {
        const on = parseInt(a.dataset.ch, 10) === activeCh;
        a.classList.toggle('active', on);
        // 有 active 小节时，章本身弱化显示（避免与小节抢视觉）
        a.classList.toggle('active-parent', on && !!activeH3);
    });
    // ⚠️ 两处目录（右侧栏 + 正文顶部内嵌）共用 .toc-link / .toc-sub-link，
    //    上面用的是 document 级查询 → 两边会一起高亮，无需分别处理。
    document.querySelectorAll('.toc-sub-link').forEach(a =>
        a.classList.toggle('active', a.dataset.h3 === activeH3));
    updateTocGroups(activeCh);
    // 自动展开：**当前章一律展开**（用户 2026-10-31：滚到某章时它必须自动展开）。
    // 旧写法是 `hitSub || (hitCh && activeH3 === '')` —— 只要 activeH3 非空、
    // 而那个小节的链接又没被标成 active（定位抖动 / 点目录后的锁定期），整章就**不展开**，
    // 表现就是「滚到这儿了，目录里这一章还是收着的」。现在改成「命中章 or 命中章内小节 → 必开」。
    // 锁定期间（刚点过目录 1s 内）只加不减：既不把刚点开的章收起来，也不耽误新章展开。
    const el = document.getElementById('tocPane');
    if (el && !el.classList.contains('expand-all')) {
        const locked = Date.now() <= tocLockUntil;
        el.querySelectorAll('.toc-item').forEach(it => {
            const hitSub = !!it.querySelector('.toc-sub-link.active');
            const hitCh = !!it.querySelector('.toc-link.active');
            if (hitCh || hitSub) it.classList.add('open');
            else if (!locked) it.classList.remove('open');
        });
    }
    // 当前项滚进可视区（目录自身溢出时才有必要）
    const act = el && el.querySelector('.toc-sub-link.active, .toc-link.active');
    if (el && act && el.scrollHeight > el.clientHeight + 4) {
        const r = act.getBoundingClientRect(), er = el.getBoundingClientRect();
        if (r.top < er.top + 4 || r.bottom > er.bottom - 4)
            el.scrollTo({ top: el.scrollTop + (r.top - er.top) - 60, behavior: 'smooth' });
    }
}

let _spyTimer = null, _posTimer = null, _topTimer = null;
window.addEventListener('scroll', () => {
    if (!_spyTimer) _spyTimer = setTimeout(() => { _spyTimer = null; highlightToc(); }, 80);
    if (!_posTimer) _posTimer = setTimeout(() => { _posTimer = null; savePos(); }, 600);   // 节流记录位置
    if (!_topTimer) _topTimer = setTimeout(() => { _topTimer = null; updateToTop(); }, 40); // 回顶按钮 + 进度环
}, { passive: true });
window.addEventListener('beforeunload', savePos);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') savePos(); });

// ============ 回到顶部 + 阅读进度环 ============
const RING_LEN = 2 * Math.PI * 18;      // 与 CSS 的 stroke-dasharray 一致(r=18)
const TOP_SHOW_AT = 320;                // 滚动超过这个距离才显示，避免短笔记一闪一闪

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // 平滑滚动期间 scroll 事件会继续触发并逐步更新高亮；这里只兜底一次终态
    setTimeout(highlightToc, 300);
}

function updateToTop() {
    const btn = document.getElementById('toTop');
    if (!btn) return;
    const y = window.scrollY || window.pageYOffset || 0;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.min(1, Math.max(0, y / max));
    btn.classList.toggle('show', y > TOP_SHOW_AT);
    const ring = document.getElementById('toTopRing');
    if (ring) ring.style.strokeDashoffset = String(RING_LEN * (1 - pct));
    const pctEl = document.getElementById('toTopPct');
    if (pctEl) pctEl.textContent = Math.round(pct * 100) + '%';
}

// ============ 搜索（标题 + 章节 + 全文行 + 📝批注；知识点优先、好题靠后） ============
const SUBJECT_RANK = { zy: -1, gs: 0, xd: 1 };   // 考前21记/高数/线代（知识点）在前

function buildSearchIndex() {
    searchIndex = [];
    notes.forEach((n, ni) => {
        const r = SUBJECT_RANK[n.subject] ?? 3;
        searchIndex.push({ ni, ci: -1, text: n.title, r, w: 0 });   // 笔记标题
        let ci = -1;
        for (const raw of n.md.split('\n')) {
            const line = raw.replace(/<!--.*?-->/g, '').trim();
            if (!line || line.startsWith('# ') || line.startsWith(':::') || line.startsWith('{#')) continue;
            if (line.startsWith('## ')) { ci++; searchIndex.push({ ni, ci, text: line.slice(3).trim(), r, w: 1 }); continue; }
            const text = line.replace(/^[-|\s]+/, '').replace(/^\{#[A-Za-z0-9_\-]+\}\s*/, '').replace(/\*\*/g, '');
            if (text.startsWith('📝 批注：')) continue;  // 已固化为正文的批注行不重复入索引（由 localStorage 批注检索精确命中）
            if (text) searchIndex.push({ ni, ci, text, r, w: 2 });
        }
    });
}

/** 正则转义 */
function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** 搜索结果命中词标红：避开 $...$ 公式段，文本段转义后对命中标 <mark> */
function hlText(text, q) {
    if (!q) return esc(text);
    const re = new RegExp('(' + escapeRegex(esc(q)) + ')', 'ig');
    return text.split(/(\$[^$]*\$)/g).map(seg => {
        if (/^\$[^$]*\$$/.test(seg)) return esc(seg);   // 公式段仅转义
        return esc(seg).replace(re, '<mark>$1</mark>');  // 文本段转义+标红
    }).join('');
}

let _searchTimer = null;
function onSearchDebounced(v) {
    clearTimeout(_searchTimer);
    _searchTimer = setTimeout(() => doSearch(v), 180);
}
function onSearchFocus(v) {
    if (!v.trim()) showHistory();
    else doSearch(v);
}

/** 命中词上下文片段：以命中词为中心取前后窗口，保证高亮词一定显示 */
function snippet(text, q) {
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return text.slice(0, 80);
    const start = Math.max(0, i - 24);
    const end = Math.min(text.length, i + q.length + 30);
    return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

function doSearch(q) {
    const box = document.getElementById('searchResults');
    q = q.trim().toLowerCase();
    if (!q) {
        showHistory();
        return;
    }
    const hits = [];
    searchIndex.forEach((item, idx) => {
        if (subjFilter && notes[item.ni].subject !== subjFilter) return;  // 学科过滤
        if (item.text.toLowerCase().includes(q)) hits.push({ ...item, idx });
    });
    // 用户自己写的📝批注也可搜索，排最前
    let ann = {};
    try { ann = JSON.parse(localStorage.getItem('notesAnnot')) || {}; } catch (e) { }
    for (const [id, b] of Object.entries(ann)) {
        const ni = notes.findIndex(n => n.id === id);
        if (ni < 0) continue;
        if (subjFilter && notes[ni].subject !== subjFilter) continue;
        for (const t of Object.values(b.notes || {}))
            if (t.toLowerCase().includes(q))
                hits.push({ ni, ci: -1, text: '📝 ' + t, r: -1, w: 0, idx: -1 });
    }
    // 排序：科目（知识点在前、好题在后）→ 标题/章节/正文 → 原文顺序
    hits.sort((a, b) => a.r - b.r || a.w - b.w || a.idx - b.idx);
    const top = hits.slice(0, 100);
    lastHits = top;
    box.hidden = false;
    box.innerHTML = top.length === 0
        ? `<div class="sr-empty">无结果${subjFilter ? `（当前学科过滤：${SUBJECT_NAMES[subjFilter] || subjFilter}，可点上方 chips 切换）` : ''}</div>`
        : top.map((h, i) => {
            const n = notes[h.ni];
            const ch = h.ci >= 0 ? n.chapters[h.ci] : '';
            return `<a class="sr-item" href="#/${n.id}${h.ci >= 0 ? '/' + h.ci : ''}" onclick="return locateHit(${i})">
                <span class="sr-path"><span class="sr-tag ${n.subject}">${SUBJECT_NAMES[n.subject]}</span>${hlText(n.name, q)}${ch ? ' › ' + hlText(ch, q) : ''}</span>
                <span class="sr-text">${hlText(snippet(h.text, q), q)}</span></a>`;
        }).join('');
}

/** 学科过滤：点击 chips 切换（全部='' / zy / gs / xd / ht），记忆选择并即时重搜 */
function setSearchSubject(key, btn) {
    subjFilter = key;
    localStorage.setItem(SUBJ_FILTER_KEY, key);
    document.querySelectorAll('#searchChips button').forEach(b =>
        b.classList.toggle('on', b.dataset.subj === key));
    const box = document.getElementById('searchInput');
    doSearch(box.value);
}

/** 初始化：恢复上次记住的学科过滤（含高亮态） */
function initSearchSubj() {
    if (!subjFilter) return;
    document.querySelectorAll('#searchChips button').forEach(b =>
        b.classList.toggle('on', b.dataset.subj === subjFilter));
}

/** 点搜索结果：跳到对应笔记并精确定位到命中行 */
function locateHit(i) {
    const h = lastHits[i];
    if (!h) return false;
    const n = notes[h.ni];
    // ⚠️ 关键词必须在 clearSearch() 之前捕获：clearSearch 会清空输入框，
    //    而 locateBlock 是稍后由 route() 执行的，那时读输入框只剩空串。
    pendingLocate = Object.assign({}, h, { kw: document.getElementById('searchInput').value.trim() });
    saveHist(document.getElementById('searchInput').value);  // 点了结果才记入历史(证明是有效搜索)
    clearSearch();
    const target = '/' + n.id + (h.ci >= 0 ? '/' + h.ci : '');
    if (decodeURIComponent(location.hash.replace(/^#/, '')) === target) route();  // hash 不变时手动触发
    else location.hash = '#' + target;
    return false;
}

/** 点击搜索结果后：左侧导航树滚动定位到对应笔记/章节（正文已由 locateBlock 定位） */
function scrollNavTo(h) {
    const n = notes[h.ni];
    openFiles[n.id] = true;      // 展开该笔记
    renderTree();                // 重渲染确保展开生效、DOM 含最新条目
    const nav = document.getElementById('navTree');
    const el = h.ci >= 0
        ? nav.querySelector(`.tree-ch[data-note="${n.id}"][data-ch="${h.ci}"]`)
        : nav.querySelector(`.tree-file-row a[data-note="${n.id}"]`);
    if (!el) return;
    const nRect = nav.getBoundingClientRect();
    const fRect = el.getBoundingClientRect();
    nav.scrollTo({ top: nav.scrollTop + (fRect.top - nRect.top) - nav.clientHeight / 2, behavior: 'smooth' });
}

/** 在已渲染正文里找命中行：取行内最长的公式外文本段做锚，瞬时滚到屏幕中央并闪烁。
 *  用 setTimeout 延迟执行：确保盖过 route() 中章节级 scrollIntoView
 *  修正：排除「嵌入批注」行（避免偏移到内嵌重复子条）、优先命中最外层块（避免落进子条目造成偏移）、
 *       支持含公式的批注（用 .ann-text 的 data-raw 原始文本匹配）。 */
/** 在正文里把命中关键词标红并返回标红个数。
 *  三条硬约束（否则会破坏既有功能）：
 *  1. **不碰 KaTeX**：公式已渲染成带大量 span 的 DOM，在其中的文本节点再插 <mark> 会让公式错位，
 *     所以跳过 `.katex / .katex-display / annotation` 子树内的文本节点。
 *  2. **不动元素结构**：只在**文本节点内部**替换，用 <mark> 包裹命中词，
 *     不 replaceWith 整个元素 → 划词批注残留的文本锚点（按内容定位）不受影响。
 *  3. **必须可撤销**：mark 都带 `.search-hit`，unwrapSearchHits() 能还原成原始文本节点。
 *  参数 q 必传（见上方说明：不能读输入框）。 */
function markHitsInDoc(q) {
    unwrapSearchHits();
    const kw = String(q || '').trim();
    if (kw.length < 2) return 0;                      // 单字命中太泛，不标
    const root = document.querySelector('.note-article');
    if (!root) return 0;
    const lower = kw.toLowerCase();
    let n = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const targets = [];
    let node;
    while ((node = walker.nextNode())) {
        const p = node.parentNode;
        if (!p) continue;
        const tag = p.nodeName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'MARK') continue;
        if (p.closest('.katex, .katex-display, annotation, .search-hit')) continue;
        if (node.nodeValue && node.nodeValue.toLowerCase().includes(lower)) targets.push(node);
    }
    for (const t of targets) {
        const s = t.nodeValue;
        const frag = document.createDocumentFragment();
        let i = 0;
        while (i < s.length) {
            const at = s.toLowerCase().indexOf(lower, i);
            if (at < 0) { frag.appendChild(document.createTextNode(s.slice(i))); break; }
            if (at > i) frag.appendChild(document.createTextNode(s.slice(i, at)));
            const mk = document.createElement('mark');
            mk.className = 'search-hit';
            mk.textContent = s.slice(at, at + kw.length);
            frag.appendChild(mk);
            n++;
            i = at + kw.length;
        }
        t.parentNode.replaceChild(frag, t);
    }
    return n;
}

/** 撤销正文里的搜索标红，还原成原始文本节点 */
function unwrapSearchHits() {
    document.querySelectorAll('.note-article mark.search-hit').forEach(mk => {
        const parent = mk.parentNode;
        if (!parent) return;
        parent.replaceChild(document.createTextNode(mk.textContent), mk);
        parent.normalize();          // 合并相邻文本节点，避免留下碎片节点
    });
}

/** 命中数提示：独立轻量浮条，2.6s 自动消失。
 *  ⚠️ 不能挂在搜索结果框里 —— locateHit() 在定位前就 clearSearch() 把结果框 hidden 了，
 *     挂那里永远显示不出来（实测踩到）。浮条固定在正文顶部，与搜索状态解耦。 */
function toastHitCount(n) {
    let t = document.getElementById('hitToast');
    if (!t) {
        t = document.createElement('div');
        t.id = 'hitToast';
        document.body.appendChild(t);
    }
    t.textContent = `已定位 · 正文中 ${n} 处命中已标红`;
    t.classList.add('show');
    clearTimeout(toastHitCount._tm);
    toastHitCount._tm = setTimeout(() => t.classList.remove('show'), 2600);
}

function locateBlock(h) {
    // 命中词在整篇正文里标红。关键词**随 pendingLocate 传进来**（h.kw），
    // 不能读输入框 —— locateHit() 会先 clearSearch() 把输入框清空。
    // 放在定位前执行是安全的：下面的 matches 判定用**元素级包含**（b.textContent.includes），
    // 标红只切分文本节点、不改元素引用，所以不影响定位准确性。
    const hitN = h.kw ? markHitsInDoc(h.kw) : 0;
    // 提取文本锚：优先取公式外最长的有辨识度片段
    const segments = h.text.replace(/^📝 /, '').split(/\$[^$]*\$/)
        .map(s => s.replace(/\*\*/g, '').trim())
        .filter(s => s.length >= 2)
        .sort((a, b) => b.length - a.length);

    // 候选元素：排除嵌入批注行（正文里「📝 批注：…」是内容重复项，会制造偏移/误命中）
    const cand = [...document.querySelectorAll('.note-article li, .note-article p, .note-article h2, .note-article td, .note-article .ann-text')]
        .filter(b => !b.textContent.replace(/\s+/g, ' ').trim().startsWith('📝 批注：'));

    // 尝试多个候选锚（从长到短），提高命中率
    for (const plain of segments) {
        const matches = [];
        for (const b of cand) {
            const raw = b.dataset && b.dataset.raw;
            if (b.textContent.includes(plain) || (raw && raw.includes(plain))) matches.push(b);
        }
        if (matches.length) {
            // 只保留最外层匹配（不被其它匹配元素包含），避免偏移到内嵌批注/子条目
            const topmost = matches.filter(m => !matches.some(o => o !== m && m.contains(o)));
            const pool = topmost.length ? topmost : matches;
            const best = pool.reduce((a, b) => (a.textContent.length <= b.textContent.length ? a : b));
            for (let d = best.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
            setTimeout(() => {
                best.scrollIntoView({ block: 'center', behavior: 'instant' });
                best.classList.add('locate-flash');
                setTimeout(() => best.classList.remove('locate-flash'), 1800);
            }, 30);
            if (hitN) toastHitCount(hitN);
            return;
        }
    }
    // 回退：批注整体原始文本（含公式）直接匹配，可定位含公式的批注 / 已固化为正文的嵌入批注
    if (h.text.startsWith('📝 ')) {
        const norm = s => (s || '').replace(/\s+/g, ' ').trim();
        const q = norm(h.text.slice(2));
        const fm = [...cand, ...document.querySelectorAll('.note-article .li-embed-ann')]
            .find(b => b.dataset && b.dataset.raw && norm(b.dataset.raw).includes(q));
        if (fm) {
            for (let d = fm.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
            setTimeout(() => {
                fm.scrollIntoView({ block: 'center', behavior: 'instant' });
                fm.classList.add('locate-flash');
                setTimeout(() => fm.classList.remove('locate-flash'), 1800);
            }, 30);
            return;
        }
    }
    // 最终回退：至少滚动到对应章节
    if (h.ci >= 0) {
        const chEl = document.getElementById('ch-' + h.ci);
        if (chEl) setTimeout(() => chEl.scrollIntoView({ block: 'start', behavior: 'instant' }), 30);
    }
}

function clearSearch() {
    document.getElementById('searchInput').value = '';
    const box = document.getElementById('searchResults');
    box.hidden = true;
    box.innerHTML = '';
    // 注意：这里**不**撤销正文标红。locateHit() 会先 clearSearch() 再异步 route()，
    // 若在此撤销，紧接着 locateBlock 才刚标上的红会被前面这步清掉（实测踩到）。
    // 标红的撤销交给：下一次 markHitsInDoc（开头自带 unwrap）、以及显式退出搜索时。
    if (document.activeElement === document.getElementById('searchInput'))
        document.getElementById('searchInput').blur();
}

/** 显式退出搜索状态：清搜索框 + 撤掉正文标红（Esc 走这里） */
function exitSearch() {
    clearSearch();
    unwrapSearchHits();
}

// ============ 搜索历史（localStorage 最多 5 条，可单删/清空） ============
const HIST_KEY = 'searchHistory';
const getHist = () => { try { return JSON.parse(localStorage.getItem(HIST_KEY)) || []; } catch (e) { return []; } };

function saveHist(term) {
    term = term.trim();
    if (!term) return;
    const h = getHist().filter(t => t !== term);   // 去重后提到最前
    h.unshift(term);
    localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 5)));
}

/** 输入框为空时展示历史列表（聚焦/清空输入时触发） */
function showHistory() {
    const box = document.getElementById('searchResults');
    const h = getHist();
    if (!h.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = `<div class="sh-head">搜索历史<button class="sh-clear" onclick="clearHist()">清空</button></div>` +
        h.slice(0, 5).map((t, i) => `<div class="sh-item" onclick="useHist(${i})">
            <span class="sh-term">${esc(t)}</span>
            <button class="sh-del" onclick="delHist(event, ${i})" title="删除这条">×</button></div>`).join('');
}

function useHist(i) {
    const t = getHist()[i];
    if (!t) return;
    document.getElementById('searchInput').value = t;
    doSearch(t);
}

function delHist(e, i) {
    e.stopPropagation();   // 别触发整行的 useHist
    const h = getHist();
    h.splice(i, 1);
    localStorage.setItem(HIST_KEY, JSON.stringify(h));
    showHistory();
}

function clearHist() {
    localStorage.removeItem(HIST_KEY);
    const box = document.getElementById('searchResults');
    box.hidden = true;
    box.innerHTML = '';
}

// 点搜索区外部 → 收起下拉（历史/结果都适用）
document.addEventListener('click', e => {
    if (!e.target.closest('.search-box')) {
        const box = document.getElementById('searchResults');
        box.hidden = true;
    }
});

// ============ 图片放大预览（正文图 / 行内图 / 批注贴图通用） ============
// 支持：滚轮缩放（以指针为中心，1x~6x）、放大后拖动平移、双击在 1x 与 2.5x 之间切换、
//      点图片本身 / 背景 / ✕ / Esc 关闭（拖动与双击不误关）、右上角显示当前倍数。
const lbState = { scale: 1, x: 0, y: 0, drag: null, svg: false, bw: 0, bh: 0, seq: 0 };

function lbApply() {
    const lb = document.getElementById('imgLightbox');
    if (!lb) return;
    const img = lb.querySelector('img');
    if (!img) return;
    if (lbState.svg && lbState.bw) {
        img.style.width = (lbState.bw * lbState.scale) + 'px';
        img.style.height = (lbState.bh * lbState.scale) + 'px';
        img.style.transform = `translate(${lbState.x}px, ${lbState.y}px)`;
    } else {
        img.style.width = ''; img.style.height = '';
        img.style.transform = `translate(${lbState.x}px, ${lbState.y}px) scale(${lbState.scale})`;
    }
    img.style.cursor = lbState.scale > 1 ? (lbState.drag ? 'grabbing' : 'grab') : 'zoom-in';
    const pct = document.getElementById('lbPct');
    if (pct) pct.textContent = Math.round(lbState.scale * 100) + '%';
}

function lbReset() { lbState.scale = 1; lbState.x = 0; lbState.y = 0; lbApply(); }

/** 以 (cx,cy) 为不动点缩放；回到 1x 时自动复位偏移 */
function lbZoom(factor, cx, cy) {
    const lb = document.getElementById('imgLightbox');
    const img = lb && lb.querySelector('img');
    if (!img) return;
    const next = Math.min(6, Math.max(1, lbState.scale * factor));
    if (Math.abs(next - lbState.scale) < 1e-4) return;
    const r = img.getBoundingClientRect();
    const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);
    const k = next / lbState.scale;
    lbState.x -= ox * (k - 1);
    lbState.y -= oy * (k - 1);
    lbState.scale = next;
    if (next === 1) { lbState.x = 0; lbState.y = 0; }
    lbApply();
}

function lbClose() {
    const lb = document.getElementById('imgLightbox');
    if (!lb) return;
    lb.classList.remove('show');
    document.body.classList.remove('lb-open');
    lbReset();
}

function openLightbox(src) {
    let lb = document.getElementById('imgLightbox');
    if (!lb) {
        lb = document.createElement('div');
        lb.id = 'imgLightbox';
        lb.innerHTML = '<img alt="放大预览" draggable="false">' +
            '<div class="lb-pct" id="lbPct">100%</div>' +
            '<button class="lb-close" id="lbClose" title="关闭（Esc）" aria-label="关闭">✕</button>';
        document.body.appendChild(lb);

        const img = lb.querySelector('img');
        lb.addEventListener('wheel', e => {
            e.preventDefault();
            lbZoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
        }, { passive: false });

        let downPt = null, moved = false, clickTimer = null;

        // 拖动平移（仅放大后）
        img.addEventListener('mousedown', e => {
            downPt = { x: e.clientX, y: e.clientY }; moved = false;
            if (lbState.scale <= 1) return;
            e.preventDefault();
            lbState.drag = { x: e.clientX - lbState.x, y: e.clientY - lbState.y };
            lbApply();
        });
        window.addEventListener('mousemove', e => {
            if (downPt && Math.abs(e.clientX - downPt.x) + Math.abs(e.clientY - downPt.y) > 6) moved = true;
            if (!lbState.drag) return;
            lbState.x = e.clientX - lbState.drag.x;
            lbState.y = e.clientY - lbState.drag.y;
            lbApply();
        });
        window.addEventListener('mouseup', () => {
            if (!lbState.drag) return;
            lbState.drag = null;
            lbApply();
        });

        // 点大图本身关闭；短延时区分双击，拖动过则不算点击
        img.addEventListener('click', e => {
            e.stopPropagation();
            if (moved) { moved = false; return; }
            if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; return; }
            clickTimer = setTimeout(() => { clickTimer = null; lbClose(); }, 200);
        });

        // 双击：1x ↔ 2.5x（以指针为中心）
        img.addEventListener('dblclick', e => {
            e.preventDefault();
            if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
            if (lbState.scale > 1.05) lbReset();
            else lbZoom(2.5, e.clientX, e.clientY);
        });

        // 点背景 / ✕ 关闭
        lb.addEventListener('click', e => {
            if (e.target === lb || e.target.closest('#lbClose')) lbClose();
        });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') lbClose();
        });
    }
    const img = lb.querySelector('img');
    const seq = ++lbState.seq;
    lbState.scale = 1; lbState.x = 0; lbState.y = 0; lbState.drag = null;
    lbState.svg = false; lbState.bw = 0; lbState.bh = 0;
    img.style.maxWidth = ''; img.style.maxHeight = '';
    img.src = src;
    lbApply();
    const mediaBase = window.zoomMediaBase || function (i, s, cb) { cb(null); };
    mediaBase(img, src, base => {
        if (seq !== lbState.seq) return;
        lbState.svg = !!base; lbState.bw = base ? base.w : 0; lbState.bh = base ? base.h : 0;
        img.style.maxWidth = base ? 'none' : '';
        img.style.maxHeight = base ? 'none' : '';
        lbApply();
        // 位图换锐化版：只作用于放大视图，SVG 走矢量重绘不动
        if (!base && window.zoomSharpenBitmap) {
            window.zoomSharpenBitmap(src, sharp => {
                if (seq !== lbState.seq || sharp === src) return;
                img.src = sharp;
                lbApply();
            });
        }
    });
    lb.classList.add('show');
    document.body.classList.add('lb-open');
}

document.addEventListener('click', e => {
    const img = e.target.closest('.md-img img, img.li-img, img.ann-img');
    if (img && img.src) { e.stopPropagation(); openLightbox(img.src); }
});

// ============ KaTeX ============
function renderMath(el) {
    if (typeof renderMathInElement !== 'function') return;  // vendor 缺失时降级为原文
    renderMathInElement(el, {
        delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
        ],
        throwOnError: false,
    });
}

// ============ Service Worker ============
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(err => {
            console.warn('SW 注册失败（file:// 下属正常，请用 start.bat 启动）:', err);
        });
    });
}

// ============ 阅读站快捷键 ============
/* 只处理「不在输入态」的按键；任何输入框/可编辑区域聚焦时全部让路。
   已占用的键：Escape（关 lightbox，见 openLightbox 内）——这里额外负责退出搜索。 */
document.addEventListener('keydown', e => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

    if (e.key === 'Escape') {
        if (typing) { t.blur(); return; }
        const box = document.getElementById('searchResults');
        if (box && !box.hidden) { exitSearch(); return; }
        return;
    }
    if (typing) return;

    // `/` 或 Ctrl/Cmd+K → 聚焦搜索框（窄屏侧栏被收起时先展开，否则输入框看不见）
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))) {
        e.preventDefault();
        const side = document.getElementById('sidebar');
        if (side && !side.classList.contains('show') && window.innerWidth <= 900) side.classList.add('show');
        const si = document.getElementById('searchInput');
        if (si) { si.focus(); si.select(); }
        return;
    }
    // T → 回到顶部
    if ((e.key === 't' || e.key === 'T') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        scrollToTop();
    }
});

/* ============ 移动端目录（≤900px）开合逻辑 ============
 * ☰ 以前只做 classList.toggle('show')：展开后点正文、按 Esc、或点目录切到另一篇笔记，
 * 侧栏都不会收起，一直盖着正文，必须再点一次 ☰。这里补齐收起路径，并同步 body.nav-open
 * 供 CSS 画遮罩（点遮罩也会落到下面的 document click 里）。
 * ⚠️ click 监听放在冒泡阶段：☰ 的 inline onclick 先执行，此时 target 命中 .menu-btn →
 *    直接 return，不会把刚展开的目录又关掉。 */
function closeMobileNav() {
    const sb = document.getElementById('sidebar');
    if (sb) sb.classList.remove('show');
    document.body.classList.remove('nav-open');
}
window.closeMobileNav = closeMobileNav;
window.toggleMobileNav = function () {
    const sb = document.getElementById('sidebar');
    if (!sb) return;
    const open = !sb.classList.contains('show');
    sb.classList.toggle('show', open);
    document.body.classList.toggle('nav-open', open);
};
document.addEventListener('click', e => {
    const sb = document.getElementById('sidebar');
    if (!sb || !sb.classList.contains('show')) return;
    if (sb.contains(e.target) || (e.target.closest && e.target.closest('.menu-btn'))) return;
    closeMobileNav();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMobileNav(); });
window.addEventListener('resize', () => { if (window.innerWidth > 900) closeMobileNav(); });

init().catch(e => {
    // ⚠️ 失败时左右两栏都要给出交代：只写 docPane 会让左栏永远停在「加载中...」，
    //    用户以为还在加载、不会想到去重试。
    const msg = `<div class="error">加载失败：${esc(e.message)}<br>请用 start.bat 启动后访问 http://localhost:8409` +
        `<br><button class="retry-btn" onclick="location.reload()">重新加载</button></div>`;
    document.getElementById('docPane').innerHTML = msg;
    const nav = document.getElementById('navTree');
    if (nav) nav.innerHTML = '<div class="error error-side">笔记列表加载失败<br>' +
        '<button class="retry-btn" onclick="location.reload()">重试</button></div>';
});

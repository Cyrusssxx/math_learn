# math-note 长期记忆（2026-12-09 精简；完整原文 archive/MEMORY_2026-12-09_full.md，细节见当日日志）

## 0 协作纪律
- 默认 commit+push 到 Cyrusssxx/math_learn，**只 stage 指定路径**；交付含审计/commit hash/`git ls-remote` 远程 HEAD/CACHE_VER/push 五项。
- 大改动先复述需求+指明信息缺失；修一个错误主动扫同类；小数据手动优先；报错先查缓存/源数据；UI 真机复现。新断言必须反向验证；变异测试用新对象。`node` 用系统 PATH（`E:/workbuddy-data/...` runner 已失效）。

## 1 构建/测试环境
- 新数据文件加 `pwa/sw.js` 的 `PRECACHE`；pre-commit 自动跑 `build_assets_ver.py`+`build_sw.py` 并 `git add`。
- **hidden 铁律**：带 `hidden` 的元素 CSS 不能声明 `display`，需同级 `[hidden]{display:none}`。
- jsdom：`D:/ai code/408-quiz/node_modules/jsdom`；外链 CSS 不加载、无 UA hidden、不解析 CSS 变量（用 `.matches(sel)`+CSS 源正则）；脚本必须 `process.exit()`；逐篇渲染 30+ 篇卡死。
- CSS 变量白名单：`--bg --bg-side --bg-hover --bg-active --text --text-dim --text-faint --accent --strong --border --shadow --mk-* --hl-*`；无 `--bg-card`。
- 真实浏览器：agent-browser 在 Windows 已彻底卡死，改用 Playwright（Python `D:/python/python.exe`，chromium `E:/deps_cache/ms-playwright`，持久 profile `E:/deps_cache/browser-profiles/cxymath_pw`）。静态服务器后台起，curl 加 `--noproxy '*'`。
- PDF 转写：`D:\python\python.exe`+PyMuPDF；KaTeX 字体缺 ToUnicode → 必须渲染 PNG 看图；D 盘 Python 无 `/tmp`，用 `C:\Users\cjx\AppData\Local\Temp\`。

## 2 数据资产（pwa/data/）
- `exam.json` 数二真题 27 卷 607 题；`core_bank.json` 1114；`dgy_items.json` 1479；`bank_questions.json` 827；`ys27_items.json` 37（qid `ys27-N`，L0=50000，后 18 题超纲待决策）；`notes.json` 32 篇；`exam_categories.json` 129 节点；`fav_focus.json` 55 知识点·88 章锚点·3042 qid；`practice.json` 死数据。
- 模拟卷：`mn27_papers.json` 10 套 220 题、`mn26_papers.json` 88、`mn27_zs4_papers.json` 88、`mn27_yt4_papers.json` 22、`mn27_cui6_papers.json` 5 套 110、`mn27_cui_final_papers.json` 22（16 选择+6 解答，20 题复用 core_bank，Q10/Q21 手工转写，`mn27-cui-final` 位于崔5后）。复用 core 的模拟卷题必须带 `linkedQid`（终极卷 20 + 26押题王第二套 Q22→`core-1171`，共 21 个），否则 exam.js 笔记/收藏/标记不同步；详见 §8。
- 写回格式：`exam.json` 单行紧凑+`newline=''`；`core_bank.json` indent=1 无尾换行；`notes.json` indent=2 无尾换行。**禁止 inline `python -c` 改 JSON/反斜杠**，必须 .py 脚本+独立 .py 全量验证；单反斜杠会被吃掉（`\frac`→U+000C，`_audit_syllabus.py` 扫 C0）。
- qid=`<卷id>-<题号>`；`qidOf()` 经 `linkedQid` 重定向（category.js 已实现；exam.js 原本未实现，终极卷复用题因此笔记不同步）。双份数据不保证一致，改一处互核。四态：不会>不熟>已掌握>未刷。localStorage：`examFav`、`examStatus`、`examNote-<qid>`、`catSrcMode`、`qDraw`、`qDrawBF`、`paperList`、`dailyMarks`、`ppHeart`、`examGroupOpen`、`examLastPos`、`mistakeNotes`。
- `bank_questions.categoryIds` 全字符串，其余题库数字（渲染器 `String()` 兜）。
- **题目视频**：core_bank `q.videos=[{url,label,status}]`（前端只读 url+label）。数据源 = 大观园正式站 `math.cxyonly.fans` 登录后 `GET /api/v1/questions/{site_qid}/videos`；鉴权 header 由页面 JS 动态生成，须 Playwright 持久化 profile 登录后拦截 `/api/questions` 取 header 再 `ctx.request.get`（requests 带 cookie 401）。匹配用题干归一化 `SequenceMatcher`≥0.85 + label 年份/题号核对，错配排除。详见 2026-11-21 日志。
- 校验：`_deep_validate.py`/`_audit_latex.py`/`_scan_unpaired.py`/`_audit_ys27.py`/`_audit_mn27.py`/`_mn27_check.py`；JS `_test_pp_counter.js`(51)`_test_notes_hl.js`(182)`_test_cat_search.js`(44)`_test_pp_heart.js`(34)`_test_mistake.js`(146)`_test_cards_v4.js`(49)。
- exam.json 已知缺陷：2003 数二第 11 题选项 D 应为 `$1>I_2>I_1$`。资料：线代答案册 `D:/cjx/下载/QQ FileRecv/线性代数_真题+重点题_答案册（含目录与页码）.pdf`；大观园源库 `assets/questions.json`（5952 题）。

## 3 笔记页（index.html / reader.js）
- `chapters[i]` ↔ 正文第 i 个 `##` 必须镜像，差异以 `##` 为准（改 `##` 毁批注锚点）。目录两级（章 `ch-N`→小节 `h3-N`），`tocItems()` 按文档顺序夹取。
- ⚠️ `##`/`###` 标题不得写 `$...$`（目录取 textContent→KaTeX 双副本长串），护栏 `_verify_varlimit.py`。加内容只能追加 `md` 末尾（批注 sid=笔记id#块序号），断言「原 md 是新 md 严格前缀」+`notesAnnot` 注入回归。
- `mdToHtml`：`##`/`###`/`####`｜`::: fold/nav/点睛`｜独行 `{#id}`｜独行 `![..](..)`→figure｜`>`｜`---`｜`-` 列表｜`|` 表格｜其余 `<p>`；`inline()` 支持 `**bold**`、`![img]`、`[text](#anchor)`、`` `code` ``、`⭐`。新语法补 CSS。
- ⚠️ `reader.js` 与 `mdrender.js` 两份副本，改渲染必须同步；链路 `emitList→breakLines→inline`，`emitList` 跳级缩进丢整段列表；KaTeX 输出前 `isBalanced()`+`stripLoneDollar()`。
- 高亮：黄淡杏 `#ffe8b8`（`--mk-y`/`.ab-y`/`ANN_HLS[0]`；深色 `#6b5c33`），按 `y` 键；`.ann-text mark` 加 `:not(.note-hl)`，`.katex.fml-hl-*` padding 2px 4px+圆角 6px。断言 `_test_notes_hl.js`。
- 移动端目录（≤900px）：`body.nav-open`+`::before` 遮罩（z25<sidebar z26<☰ z30），展开 `.side-head` padding-top:60px，收起统一 `closeMobileNav()`；`stripChNum()` 只剥显示编号，绝不动 `data-ch`/id。
- fav_focus：按「已收藏∩(不会∪不熟)」题数分级（≥10 `ff-hot`+⭐，4–9 `ff-warm`），`applyFavFocus()` 标 `#navTree .tree-ch`、`#tocPane .toc-item`、`.doc-toc`；左栏跨笔记 key 用 `data-note|ch`，纯文本锚点无 `.toc-name`，⭐插首位，`renderTree()` 后补刷；CSS 写在 `:hover` 后并补 `.ff-*:hover`。构建 `tools/_build_fav_focus.py`（显式 RULES，跳过隐藏 21记），测试 `_test_fav_focus{,_dom,_tree,_css}.js`。

## 4 跨页副本与笔记编辑器
- `exam.js` ↔ `category.js` 同步副本：`mdBlockWithImg`/`fillExamNoteImgs`/`mdBlock`/`qCard`vs`catCard`/`.q-note` 双框/`copyQLatex`vs`copyCatQLatex`。
- ⚠️ `zoomAnsImg` 已收敛到 `common.js` 的 `window.zoomOverlayOpen`（exam/category/exam-shared/selected/selected_ans/mistake 全转调）；放大锐化 `zoomSharpenBitmap()`（3×3 模糊+UnsharpMask amount 1.2，32 条缓存，SVG 跳过）也在 common.js。
- 答案/思路初始 hidden，展开后补 `renderMath`+`fillExamNoteImgs`；`mdBlock` 独占一行 `$$` 要放行开块。题卡 `mdBlock` 不支持 `- ` 列表（答案分步用 `**① …**`）。
- ⚠️ `copyCatQLatex` 必须走 `catFindByQid()`（拼卷/复测先 `ppOfQid`，分类页 `allEntries`→`allEntriesAllSources` 兜底），只查 allEntries 会让 15% 静默失效。
- 编辑器 DOM 即数据载体；贴图后 blob 异步压缩，保存前 `await waitPendingImgs()`。⚠️ 编辑态取不到 blob 绝不 `replaceWith` 文本（丢 `[图:id]`→孤图清理→永久丢图），只标 `.img-fail`。三条保存路径：`saveNoteBtn`/`toggleNoteEdit` 完成分支/`saveNoteFromOps`。令牌 `[图:id]`/`<c:#hex>`/`<h:#hex>`/`<b>/<i>`/`<h1>/<h2>` 在 `editorToNote`/`noteToEditor`/`mdBlock` 三处识别。H1/H2 手改 DOM `setBlockTag`，不用 `execCommand('formatBlock')`。Chrome 连续空格写 `&nbsp;` → 统一 `white-space:pre-wrap`，`editorToNote` 还原普通空格；`promoteLiteralHeadings` 提升手打字面标题；`mdBlock` 跨行标题缓冲收旧笔记为单一 `<h4>`。真机脚本 `tools/_pw_mistake_fix.py`。

## 5 易错本（mistake.js / mistake.css）
- 侧栏入口条 → 正文独立视图（`body.mb-open` 隐藏 #docPane 显示 #mbView，左栏目录树+右栏保留不全屏），状态存 `mistakeView`。数据 localStorage `mistakeNotes`，贴图独立 IndexedDB `mistakeNoteImg`（id `mb` 前缀），与做题/批注贴图隔离；全量备份/恢复已接入。
- 编辑器 token 与 exam.js 同源但独立实现（复制隔离）。Ctrl+V 多图先同步登记节点再压缩写库；保存前 `await waitPendingImgs()`。
- ⚠️ 视图退出绝不能监听 hashchange（reader.js 首次异步写 hash → 刷新误判退出）；改为 document 捕获阶段点击 `#navTree a, #searchResults a`。卡片摘要 `plain()` 截断前把 `$...$`/`$$...$$` 抽占位符再还原。预设标签 15 个硬编码 `PRESET_TAGS`。回归 `tools/_test_mistake.js`(146)。

## 6 分类页 / 拼卷 / ♥
- 双数据源 `#srcToggle`→`applySrcMode()`，存 `catSrcMode`（exam/core 默认 exam）；`buildEntries()` 按 `qid#catId` 去重；`compareEntries()` 排序。URL `?cid=<id>`；`?review=1` 复测、`?paper=1` 拼卷、`?heart=1` ♥ 页。
- **新增独立大分类（ys27 模式）改 category.js 7 处**：全局 `ysItems`、`buildEntries()` 末尾 push、`ppScanPool()`、`allEntriesAllSources()`、`ppOfQid()` 的 `_ppIdx`、`catCard()` 的 `yearHtml`、`init()` fetch；新 L0 `ord=60000`。`fav.html`/`analysis.js` 只读 exam.json。
- 搜索归一化：`normFont`→`searchTokens`（空白切词 AND）→`searchBlob`（LaTeX 去反斜杠、结构符分隔、公式内容保留）→`entrySearchBlob`（挂 `e._sb`）。**改词必须走 `setCatSearchKw()`**（三处赋值点）。2026-12-08 起搜索纳入现读笔记文字（不缓存，避免旧词命中）。
- 「掌握地图」mastery.js/css 必须在 category.js 后；advice.js 两套口径，`advJump` 先切 core。去重 `normStem()` 只去 LaTeX 结构符号+bigram Jaccard；别放宽 source 正则（误藏 563 道改写题）。
- 拼卷：池=`ppScanPool()` 三源；入池=已收藏且未掌握；`qDraw[qid].d>0` 永久排除；`doAt=max(dailyMarks 最后动过,收藏时间)`；层级优先、层内按 `ageDays` 7 天分档；历史卷回填 `qDrawBF`。`ppNote-<卷id>` ⚠️不复用 `applyNoteFormat/noteInput`（会写 `examNote-undefined`）。题号只把「不会」标红：`ppNavStates()` 按 `.pp-item` DOM 顺序取实时 `statusGet()`，`ppRefreshNavMarks()` 只 toggle `mark-unk`。
- ♥：`ppHeart={qid:{t}}`，`heartGet/heartSave/isHeart/toggleHeart`。`catCard` 第 4 按钮 `.q-st-heart` 只在 `PAPER_MODE||HEART_MODE` 渲染；`?heart=1` 独立页（分页 40、状态筛选、可取消、storage 同步）。⚠️ 全站不出现「我喜欢」文字；汇总页首屏 `await loadExamSources()` 后渲染（否则 core 重定向题号 109/524 错乱+漏题）；`renderNav()` 用 heartList/rvList 题号+状态着色；exam.html/category.html 顶栏入口。`mn27-*` 不在 category.js 数据源，不进 ♥ 页。2026-11-28 起 exam.js 模拟卷题卡也有 ♡/♥（读写 ppHeart）；2026-12-08 category.js 加载 `mn27_cui6_papers.json` 只喂 ♥/复测。
- `pdfNo` 按章节编号 ≠ PDF 35 天计划编号；用户口径**只刷核心题库**。

## 7 记忆卡（cards.html）
- `notes.json` 按 `##` 拆卡→超 `SOFT_LIMIT=440` 二次拆→行内 `$...$` 候选≥`CLOZE_MIN=2` 为背诵卡。拆卡须 `stripCmt` 剥 HTML 注释；改 id 会让旧进度失配→`legacyCardId` 迁移。
- `applyCloze` 按 `clozeScore` 取前 N（`DEF_CLOZE=3`/`MAX_CLOZE=6`），必须在 `renderMath` **之前**。读用 `peekOf(id)` 不写 ST.cards，写才 `stOf(id)`；卡片 id 绝不拼进内联 onclick。测试只用 `_test_cards_v4.js`(49)。

## 8 真题页（exam.html / exam.js）
- 左栏 `#paperList`：`curPaper`+`qidOf(p.id,q.no)` 驱动收藏/标记/笔记/试卷点评（`examReview-<卷id>`）/做题模式/悬浮题号导航，下钻 `?paper=<id>&no=<题号>`；题干容器 `.q-body`。2026-12-09 修：exam.js 新增 `examLink`，`qidOf` 按 `linkedQid` 重定向（与 category.js 同源），映射必须在模拟卷并入 `papers` 后建；`migrateMockLinkedKeys()` 只把新 qid 上的存量笔记/收藏/标记搬到统一主键，目标非空不覆盖、旧键保留；题卡 DOM id 也随之变为 `q-<统一主键>`。校验 `_verify_mock_linked.py`/`_verify_cui_final_linked.py`，真机 `_pw_cui_final_note_sync.py`/`_pw_mn26_note_sync.py`。
- `init()` 并行 fetch 真题+各模拟卷（失败静默降级），顺序：崔6→终极卷→26押题王→27押题王→张宇四套→27精选；`paperGroups()` 按 `p.group==='mock'` 两级分组，折叠态 `examGroupOpen`，显隐用 `.collapsed` 不用 hidden；模拟卷不显示 `p.year`；顶栏「🎲 拼卷」入口。
- `mn27_papers.json` 构建：草稿 `tools/mn27_ans/qXX_{stem,ans}.md`→`_build_mn27.py`→`_mn27_check.py`（草稿）+`_audit_mn27.py`（产物）。题本文字层破损须看 PNG；01/02 答案公式以图为准（01-Q1 分子 `$2x^{2n}-1$`），03–10 共 86 页零文字层，可多套并行 subagent。⚠️ `_build_mn27.py` 的 `field()` 靠 `【tag】` 定位：草稿正文不得出现 `【答案】/【解】/【思路】/【易错】` 字面。护栏 `_audit_mn27_consistency.py`（解析≥60 字）；审校 `_katex_mn27.js`(7336)`_katex_exam.js`(24312) 0 失败。
- 数二大纲合规：不考概率统计、无穷级数/傅里叶、三重积分与线面积分、空间解析几何、方向导数梯度、差分方程、伯努利/全微分/欧拉方程（考点名称）、「数一/数三/考纲/超纲」元话语。替换为倒数换元、凑全微分、有限阶麦克劳林、弧长微元定积分、等比有限和+数列极限；别把黎曼和误判级数。`_audit_syllabus.py`（`--selftest`）+`_fix_syllabus.py`+`_verify_syllabus.py`。⚠️ `ys27_items.json` 后 18 题、`core_bank.json` 约 6 题、`dgy_items.json` 3 题为整题超纲，**待用户确认后再删**。
- 十套卷原卷固有瑕疵（已核 PDF，别反复改）：02-Q4 条件矛盾；05-Q1 在 $f(0)=0$ 下 (B)(D) 同真；06-Q6 第二式代 $x=1$ 不自洽；04-Q22 答案册缺 (II)，已补 $B=2E-J/3$。
- 崔6：答案图 3x 渲染 1786px（原 2x 1191px 糊）；卷五按【答案】/【解析】/【证明】重切去题干去空白（`_recut_cui6_v5_ans.py`）。终极卷图片 35 张 `mn27cuifinal-*.png`（`_cut_cui_final_ans.py`）。

## 9 历史教训
- HTML 引用死链→公式全不渲染。测试按 HTML 真实 `<script src>` 顺序拼成**一个函数体**执行。「条件不足/待核」往往是题面抄错，先核真题原貌。

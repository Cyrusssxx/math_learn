"""批注 H1/H2 三态样式一致性真机验证（笔记页）。
绕过 Service Worker 缓存，直接验证磁盘上的 CSS。"""
import json, sys, time
from playwright.sync_api import sync_playwright

NOTE = '线代5-特征值与相似'
SID = NOTE + '#67'
RAW = ('只有实对称矩阵才存在正交阵！！！！！\n'
       '线性无关 ⇒ 可对角化；\n'
       '实对称矩阵多项式 f (A) 依然实对称\n'
       'f (A) 的特征向量与 A 完全相同，不用重新算')

passed = failed = 0
def ck(name, cond, extra=None):
    global passed, failed
    if cond: passed += 1; print('OK   ' + name)
    else: failed += 1; print('FAIL ' + name + ('  ' + repr(extra) if extra is not None else ''))

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(service_workers='block')
    pg = ctx.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    # 绕过 SW + HTTP 缓存，确保验的是磁盘上的新 CSS
    pg.route('**/css/notes.css*', lambda r: r.continue_(url=r.request.url.split('?')[0] + '?v=' + str(time.time())))
    data = {NOTE: {'hl': {}, 'notes': {SID: RAW}, 'marks': []}}
    pg.add_init_script('localStorage.setItem("notesAnnot",' + json.dumps(json.dumps(data, ensure_ascii=False)) + ');location.hash="#/' + NOTE + '";')
    pg.goto('http://127.0.0.1:8766/index.html', wait_until='domcontentloaded')
    pg.wait_for_timeout(3000)

    ck('批注渲染', pg.eval_on_selector_all('.ann-box', 'e=>e.length') == 1)
    rules = pg.evaluate("""() => {
      let n=0;
      for (const ss of document.styleSheets) {
        try { for (const r of ss.cssRules) {
          if (r.selectorText && r.selectorText.includes('ann-edit h2')) n++;
        }} catch(e){}
      }
      return n;
    }""")
    ck('CSS 新规则已加载', rules >= 1, rules)

    def style(sel):
        return pg.evaluate("""(s) => {
          const e=document.querySelector(s);
          if (!e) return null;
          const c=getComputedStyle(e);
          return {fontSize:c.fontSize, fontWeight:c.fontWeight, marginTop:c.marginTop,
                  lineHeight:c.lineHeight};
        }""", sel)

    # 进编辑态：真实点 H2 + 红字色
    pg.eval_on_selector('.ann-box .ann-ops button', 'e=>e.click()')
    pg.wait_for_timeout(400)
    picked = pg.evaluate("""() => {
      const ed=document.querySelector('.ann-edit');
      const w=document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
      let n;
      while ((n=w.nextNode())) if (n.nodeValue.includes('实对称矩阵多项式')) {
        const r=document.createRange(); r.selectNodeContents(n.parentElement);
        const s=getSelection(); s.removeAllRanges(); s.addRange(r);
        return true;
      }
      return false;
    }""")
    ck('选中目标行', picked)
    pg.eval_on_selector('.ann-toolbar .ann-nt-c', 'e=>e.click()')
    pg.wait_for_timeout(200)
    pg.eval_on_selector('.ann-nt-h2', 'e=>e.click()')
    pg.wait_for_timeout(900)

    edit = style('.ann-edit h2')
    pv = style('.ann-preview h2')
    ck('编辑态 H2 出现在 DOM', edit is not None, edit)
    ck('实时预览 H2 出现在 DOM', pv is not None, pv)
    ck('编辑态字号 ≈ 16px（非浏览器默认 22px）', edit and float(edit['fontSize'][:-2]) < 19, edit)
    ck('预览态字号 ≈ 16px（非浏览器默认 22px）', pv and float(pv['fontSize'][:-2]) < 19, pv)
    ck('编辑/预览字号一致', edit and pv and edit['fontSize'] == pv['fontSize'], (edit, pv))
    ck('编辑/预览上边距一致', edit and pv and edit['marginTop'] == pv['marginTop'], (edit, pv))

    # 保存后渲染态
    pg.eval_on_selector('.ann-box .ann-ops button', 'e=>e.click()')
    pg.wait_for_timeout(500)
    render = style('.ann-text h2')
    ck('渲染态 H2 出现在 DOM', render is not None, render)
    ck('编辑/渲染字号一致（所见即所得）', edit and render and edit['fontSize'] == render['fontSize'], (edit, render))
    ck('编辑/渲染上边距一致', edit and render and edit['marginTop'] == render['marginTop'], (edit, render))
    raw = pg.eval_on_selector('.ann-text', 'e=>e.dataset.raw')
    ck('H2 令牌正确落盘且字色保留', '<h2>' in raw and '<c:#e03131>' in raw, raw)
    ck('0 console error', not errs, errs[:5])
    b.close()

print('\n批注 H 样式：%d 通过 / %d 失败' % (passed, failed))
sys.exit(1 if failed else 0)

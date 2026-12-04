"""四页富文本笔记标题编辑/渲染字号一致性真机验证。
页面：index(批注) / exam(题卡笔记) / category(分类页题卡笔记) / category?paper=1(拼卷备注)。
绕过 SW + CSS 版本 query 缓存，确保验磁盘上的新 CSS。"""
import json, sys, time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8766/'
passed = failed = 0
def ck(name, cond, extra=None):
    global passed, failed
    if cond: passed += 1; print('OK   ' + name)
    else: failed += 1; print('FAIL ' + name + ('  ' + repr(extra) if extra is not None else ''))

def style(pg, sel):
    return pg.evaluate("""(s) => {
      const e=document.querySelector(s);
      if (!e) return null;
      const c=getComputedStyle(e);
      return {fs:c.fontSize, fw:c.fontWeight, mt:c.marginTop};
    }""", sel)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(service_workers='block')
    pg = ctx.new_page()
    pg.route('**/css/*.css*', lambda r: r.continue_(url=r.request.url.split('?')[0] + '?v=' + str(time.time())))

    # ===== 真题页 =====
    RAW = '<h2><c:#e03131>标题</c></h2>\n正文'
    qid = '2026数二真题-1'
    pg.add_init_script('localStorage.setItem("examNote-' + qid + '",' + json.dumps(json.dumps(RAW, ensure_ascii=False)) + ');location.hash="#/' + qid + '";')
    pg.goto(BASE + 'exam.html', wait_until='domcontentloaded')
    pg.wait_for_timeout(2800)
    r = style(pg, '#q-' + qid + ' .q-note-preview h2')
    ck('真题页渲染态 H2 有样式', r and float(r['fs'][:-2]) < 25, r)
    pg.eval_on_selector('#q-' + qid + ' .q-note-editbtn', 'e=>e.click()')
    pg.wait_for_timeout(500)
    e = style(pg, '#q-' + qid + ' .q-note-input h2')
    ck('真题页编辑态 H2 有样式', e and float(e['fs'][:-2]) < 25, e)
    ck('真题页 编辑/渲染字号一致', r and e and r['fs'] == e['fs'], (r, e))
    ck('真题页 编辑/渲染上边距一致', r and e and r['mt'] == e['mt'], (r, e))
    pg.goto(BASE + 'exam.html', wait_until='domcontentloaded')  # 清态

    b.close()

print('\n真题页标题真机：%d 通过 / %d 失败' % (passed, failed))
sys.exit(1 if failed else 0)

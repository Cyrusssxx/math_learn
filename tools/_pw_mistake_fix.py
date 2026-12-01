"""易错本修复真机验证：H2 / nbsp / 字面标题 / 格式刷 / 块公式。"""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8766/index.html"
OUT = Path(r"E:/deps_cache/temp/mistake_fix_verify.txt")
lines, fails = [], []


def check(name, cond, extra=""):
    lines.append(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond:
        fails.append(name)


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL, wait_until="load")
    page.wait_for_function("typeof window.Mistake !== 'undefined'")
    page.evaluate("localStorage.clear()")
    page.reload(wait_until="load")
    page.wait_for_function("typeof window.Mistake !== 'undefined'")
    page.click("#mbEntry")

    def new_note():
        page.click('button[onclick="Mistake.openEditor()"]')
        page.fill("#mbTitle", "验证")
        page.locator("#mbEditor").click()

    # 1. 正常 H2
    new_note()
    page.keyboard.type("正常标题")
    page.click('button[onclick="Mistake.applyFmt(\'h2\')"]')
    check("H2 按钮把正文包成 h2", page.eval_on_selector("#mbEditor", "e => e.innerHTML") == "<h2>正常标题</h2>")
    page.click('button[onclick="Mistake.saveEditor()"]')
    page.wait_for_timeout(200)
    body = page.evaluate("JSON.parse(localStorage.getItem('mistakeNotes'))[0].body")
    check("H2 写回 token", body == "<h2>正常标题</h2>", body)
    check("卡片渲染 h4 标题", "<h4 class=\"mb-doc-h2\">正常标题</h4>" in page.eval_on_selector("#mbList", "e => e.innerHTML"))

    # 2. 正文失焦时点 H2
    new_note()
    page.keyboard.type("失焦标题")
    page.focus("#mbTitle")
    page.click('button[onclick="Mistake.applyFmt(\'h2\')"]')
    check("正文失焦时 H2 仍生效", page.eval_on_selector("#mbEditor", "e => e.innerHTML").startswith("<h2>"), page.eval_on_selector("#mbEditor", "e => e.innerHTML"))

    # 3. 连续空格
    page.click('button[onclick="Mistake.saveEditor()"]')
    page.wait_for_timeout(200)
    new_note()
    page.keyboard.type("甲 乙  丙")
    html = page.eval_on_selector("#mbEditor", "e => e.innerHTML")
    check("编辑器不再生成 &nbsp;", "&nbsp;" not in html, html)
    check("编辑器保留普通空格", html == "甲 乙  丙", repr(html))
    page.click('button[onclick="Mistake.saveEditor()"]')
    page.wait_for_timeout(200)
    body = page.evaluate("JSON.parse(localStorage.getItem('mistakeNotes'))[0].body")
    check("保存正文无 NBSP", "\xa0" not in body and body == "甲 乙  丙", repr(body))

    # 4. 手打字面 <h2>
    new_note()
    page.keyboard.type("<h2>正交</h2>")
    page.click('button[onclick="Mistake.saveEditor()"]')
    page.wait_for_timeout(200)
    body = page.evaluate("JSON.parse(localStorage.getItem('mistakeNotes'))[0].body")
    check("手打字面标题提升为 token", body == "<h2>正交</h2>", body)
    page.click('button[onclick="Mistake.openEditor(\'' + page.evaluate("JSON.parse(localStorage.getItem('mistakeNotes'))[0].id") + '\')"]')
    check("重新打开显示真标题节点", page.eval_on_selector("#mbEditor", "e => !!e.querySelector('h2') && !e.textContent.includes('<h2>')"))

    # 5. 旧笔记跨行字面标题
    page.evaluate("""() => {
      localStorage.setItem('mistakeNotes', JSON.stringify([{id:'mbold',title:'旧',tags:[],body:'<h2>正交!!!!别忘了要三者正交再单位化!!!\\n幂等矩阵一定可对角化 </h2>',created:1,updated:1,pinned:false}]));
    }""")
    page.reload(wait_until="load")
    page.wait_for_function("typeof window.Mistake !== 'undefined'")
    page.evaluate("if (!document.body.classList.contains('mb-open')) Mistake.open()")
    card = page.eval_on_selector(".mb-card-body", "e => e.innerHTML")
    check("跨行字面标题收成单一 h4", card.count("<h4") == 1 and "<br>" in card and "<h4" in card, card)
    check("跨行标题无非法 <p> 嵌套", "<p>" not in card.split("</h4>")[0], card)

    # 6. 格式刷 H1 -> H2
    page.click('button[onclick="Mistake.openEditor()"]')
    page.fill("#mbTitle", "格式刷")
    page.evaluate("""() => {
      const ed = document.getElementById('mbEditor');
      ed.innerHTML = '<h1><b style="color:#c0392b">源</b></h1><h2><b>目标</b></h2>';
      const r = document.createRange(); r.selectNodeContents(ed.querySelector('h1 b').firstChild);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }""")
    page.click("#mbFmtBrush")
    page.evaluate("""() => {
      const ed = document.getElementById('mbEditor');
      const r = document.createRange(); r.selectNodeContents(ed.querySelector('h2 b').firstChild);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      ed.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));
    }""")
    page.wait_for_timeout(100)
    check("格式刷把 H2 目标改成 H1", page.eval_on_selector("#mbEditor", "e => e.querySelectorAll('h1').length === 2 && e.querySelectorAll('h2').length === 0"), page.eval_on_selector("#mbEditor", "e => e.innerHTML"))

    # 7. 块公式按钮（pre-wrap 后换行可见）
    page.evaluate("""() => {
      const ed = document.getElementById('mbEditor'); ed.innerHTML = '前置';
      const r = document.createRange(); r.setStart(ed.firstChild, 2); r.collapse(true);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }""")
    page.click('button[onclick="Mistake.insertFormula(\'block\')"]')
    check("块公式骨架保留换行文本", "\\n$$" in repr(page.eval_on_selector("#mbEditor", "e => e.textContent")), repr(page.eval_on_selector("#mbEditor", "e => e.textContent")))

    check("页面无 JS 报错", not errors, errors)
    page.screenshot(path=r"E:/deps_cache/temp/mistake_fix_final.png")
    OUT.write_text("\n".join(lines), encoding="utf-8")
    browser.close()

print(OUT.read_text(encoding="utf-8"))
print("FAILED=" + str(len(fails)))

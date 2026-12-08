"""真机验证：分类页 / ♥ 页搜索能命中题目笔记文字，且改笔记立即生效。
用法：PLAYWRIGHT_BROWSERS_PATH=E:/deps_cache/ms-playwright D:/python/python.exe tools/_pw_cat_search_note.py
"""
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8793/category.html'
OLD = '紫砂壶暗号词'
NEW = '青铜鼎暗号词'


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        errs = []
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errs.append(str(e)))

        page.goto(BASE, wait_until='load')
        page.wait_for_function("() => typeof papers !== 'undefined' && papers.length > 0", timeout=30000)
        qid = page.evaluate("() => qidOf(papers[0].id, papers[0].sections[0].questions[0].no)")
        print('题目 qid:', qid)

        # 1) 写笔记 → 搜旧词命中
        page.evaluate("([q, v]) => localStorage.setItem('examNote-' + q, v)", [qid, OLD])
        page.evaluate("(kw) => onCatSearch(kw)", OLD)
        page.wait_for_timeout(1200)
        st1 = page.evaluate("""(q) => ({
            hit: !!document.getElementById('q-' + q),
            cards: document.querySelectorAll('#catMain .q-card').length,
            headline: (document.querySelector('#catMain .paper-head h1') || {}).textContent || '',
        })""", qid)
        print('旧词命中:', st1)
        assert st1['hit'], '分类页搜不到笔记里的旧词'
        assert OLD in st1['headline'], st1

        # 2) 改笔记 → 旧词失效，新词命中（同一 entry，_sbDoc 已缓存）
        page.evaluate("([q, v]) => localStorage.setItem('examNote-' + q, v)", [qid, NEW])
        page.evaluate("(kw) => onCatSearch(kw)", OLD)
        page.wait_for_timeout(800)
        st2 = page.evaluate("(q) => !!document.getElementById('q-' + q)", qid)
        assert not st2, '改完笔记后旧词仍命中（笔记被缓存了）'

        page.evaluate("(kw) => onCatSearch(kw)", NEW)
        page.wait_for_timeout(1200)
        st3 = page.evaluate("(q) => !!document.getElementById('q-' + q)", qid)
        print('新词命中:', st3)
        assert st3, '改完笔记后新词搜不到'

        # 3) ♥ 页同样能搜到笔记
        page.evaluate("([q]) => { const h = JSON.parse(localStorage.getItem('ppHeart') || '{}'); h[q] = 1; localStorage.setItem('ppHeart', JSON.stringify(h)); }", [qid])
        page.goto(BASE + '?heart=1', wait_until='load')
        page.wait_for_function("() => typeof papers !== 'undefined' && papers.length > 0", timeout=30000)
        page.wait_for_timeout(1500)
        page.evaluate("(kw) => onCatSearch(kw)", NEW)
        page.wait_for_timeout(1500)
        st4 = page.evaluate("""(q) => ({
            hit: !!document.getElementById('q-' + q),
            cards: document.querySelectorAll('#catMain .q-card').length,
        })""", qid)
        print('♥ 页命中:', st4)
        assert st4['hit'], '♥ 页搜不到笔记文字'

        assert not errs, 'console 报错: ' + str(errs[:5])
        print('真机验证通过：分类页 / ♥ 页均可搜到题目笔记，改笔记即时生效，无 console 报错')
        browser.close()


if __name__ == '__main__':
    main()

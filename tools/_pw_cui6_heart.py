# -*- coding: utf-8 -*-
"""真机验证：真题页崔6题卡标 ♥ → ♥ 汇总页可见且左栏知识点分类正确。"""
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8791/'
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))

    # 1. 真题页：崔6题卡上有 ♥ 按钮
    page.goto(BASE + 'exam.html?paper=mn27-cui6-1&no=1', wait_until='load')
    page.wait_for_timeout(2200)
    st = page.evaluate("""() => {
        const c = document.querySelector('#q-mn27-cui6-1-1');
        const h = c && c.querySelector('.q-st-heart');
        return {card: !!c, heart: !!h, txt: h && h.textContent.trim(),
                cls: h && h.className, title: document.title};
    }""")
    print('exam card:', st)
    assert st['card'] and st['heart'], '题卡/♥按钮缺失'
    assert st['txt'] == '♡', '初始应为空心 ♡'
    assert '数学' in st['title'] or '真题' in st['title'], '端口连错服务: ' + st['title']

    # 2. 标两题：Q1（导数概念/连续）、Q22（正定/规范形）
    for no in (1, 22):
        page.goto(BASE + 'exam.html?paper=mn27-cui6-1&no=%d' % no, wait_until='load')
        page.wait_for_timeout(1400)
        page.evaluate("""(no) => document.querySelector('#q-mn27-cui6-1-' + no + ' .q-st-heart').click()""", no)
        page.wait_for_timeout(150)
    h = page.evaluate("() => JSON.parse(localStorage.getItem('ppHeart') || '{}')")
    print('ppHeart:', {k: h[k] for k in h if k.startswith('mn27-cui6')})
    assert h.get('mn27-cui6-1-1') and h.get('mn27-cui6-1-22'), '♥ 未写入 ppHeart'

    # 3. 状态按钮不碰 ♥（回归）
    page.evaluate("""() => document.querySelector('#q-mn27-cui6-1-22 .q-st-unk').click()""")
    page.wait_for_timeout(150)
    on = page.evaluate("""() => document.querySelector('#q-mn27-cui6-1-22 .q-st-heart').classList.contains('on')""")
    assert on, '切换掌握度把 ♥ 高亮抹掉了'

    # 4. ♥ 汇总页：两题都在，左栏对应知识点有计数
    page.goto(BASE + 'category.html?heart=1', wait_until='load')
    page.wait_for_timeout(3200)
    st2 = page.evaluate("""() => {
        const cards = [...document.querySelectorAll('#catMain .q-card')].map(c => c.id);
        const leaves = [...document.querySelectorAll('#catSide .cat-leaf, #sideTree .cat-leaf, .cat-leaf')]
            .map(e => e.textContent.replace(/\\s+/g, ' ').trim())
            .filter(t => /导数概念|连续|正定|规范形/.test(t));
        return {n: cards.length, cui: cards.filter(x => x.indexOf('mn27-cui6') >= 0),
                h1: document.querySelector('h1') && document.querySelector('h1').textContent.trim(),
                leaves: leaves.slice(0, 12), total: document.querySelectorAll('.cat-leaf').length};
    }""")
    print('heart page:', st2)
    assert 'q-mn27-cui6-1-1' in st2['cui'], '♥ 页缺 Q1'
    assert 'q-mn27-cui6-1-22' in st2['cui'], '♥ 页缺 Q22'
    assert any('导数概念' in t for t in st2['leaves']), '左栏缺「导数概念」分类'
    assert any('正定' in t for t in st2['leaves']) or any('规范形' in t for t in st2['leaves']), '左栏缺二次型分类'

    assert not errors, 'console errors: ' + str(errors[:5])
    browser.close()
    print('playwright cui6 heart ok')

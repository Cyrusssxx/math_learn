# -*- coding: utf-8 -*-
"""真机验证：♥ 页切「不会」后左栏分类树计数跟着变。"""
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8799/category.html?heart=1'

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.goto(URL, wait_until='load')

    # 4 道 ♥：2 道不会、1 道不熟、1 道无状态
    pg.evaluate("""() => {
        localStorage.setItem('ppHeart', JSON.stringify({
            '2026数二真题-1': {t:4}, '2025数二真题-1': {t:3},
            '2026数二真题-2': {t:2}, '2025数二真题-2': {t:1}
        }));
        localStorage.setItem('examStatus', JSON.stringify({
            '2026数二真题-1': 'unknown', '2025数二真题-1': 'unknown',
            '2026数二真题-2': 'unfamiliar'
        }));
    }""")
    pg.reload(wait_until='load')
    pg.wait_for_selector('.heart-all', timeout=30000)
    pg.wait_for_timeout(1000)

    def snap():
        return pg.evaluate("""() => ({
            allCount: document.querySelector('.heart-all .cat-count')?.textContent.trim(),
            filters: [...document.querySelectorAll('.hf-filter .cat-mark')].map(b => b.textContent.trim()),
            listCards: document.querySelectorAll('#hfList .q-card').length,
            active: document.querySelector('.hf-filter .cat-mark.on')?.dataset.hf,
            subjects: [...document.querySelectorAll('#catTree .paper-group-head')].map(e => e.textContent.trim().replace(/\\s+/g, ' ')),
            chapters: [...document.querySelectorAll('#catTree .cat-chapter-head')].map(e => e.textContent.trim().replace(/\\s+/g, ' '))
        })""")

    s0 = snap()
    print('全部', s0)
    assert s0['allCount'] == '4', '初始 ♥ 全部应为 4'
    assert s0['active'] == 'all'
    assert any('高等数学 4' in x for x in s0['subjects']), '学科计数应 4'

    # 点「不会」：左栏总数必须 4 -> 2，右侧列表也只 2 题
    pg.evaluate("() => document.querySelector('.hf-filter [data-hf=\"unknown\"]').click()")
    pg.wait_for_timeout(700)
    s1 = snap()
    print('不会', s1)
    assert s1['active'] == 'unknown', '筛选按钮未激活'
    assert s1['allCount'] == '2', '左栏 ♥ 全部应随筛选变成 2'
    assert s1['listCards'] == 2, '右侧题表应 2 题'
    assert any('不会 2' in x for x in s1['filters']), '右侧筛选按钮计数应 2'
    assert any('高等数学 2' in x for x in s1['subjects']), '学科计数应随筛选变 2'
    assert not any('一元微分' in x for x in s1['chapters']), '无「不会」题的章节应从左栏消失'

    # 切回全部恢复
    pg.evaluate("() => document.querySelector('.hf-filter [data-hf=\"all\"]').click()")
    pg.wait_for_timeout(700)
    s2 = snap()
    print('恢复', s2)
    assert s2['allCount'] == '4', '切回全部应恢复 4'

    assert not errs, 'console错误: ' + str(errs[:5])
    print('PASS: 左栏计数随状态筛选切换、无报错')
    b.close()

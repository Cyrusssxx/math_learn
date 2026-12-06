# -*- coding: utf-8 -*-
"""真机验证：反推链表格在笔记页正确渲染，公式正常，批注锚点未被挤动。"""
from urllib.parse import quote
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8791/index.html#/' + quote('线代5-特征值与相似')
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.goto(URL, wait_until='load')
    page.wait_for_timeout(3000)

    st = page.evaluate("""() => {
        const h = [...document.querySelectorAll('#docPane h3')]
            .find(e => e.textContent.includes('不可对角化判据三条'));
        if (!h) return {h: false};
        let wrap = null, n = h.nextElementSibling;
        while (n && !wrap) {
            if (n.classList && n.classList.contains('table-wrap')) wrap = n;
            n = n.nextElementSibling;
        }
        const tb = wrap && wrap.querySelector('table');
        let after = wrap && wrap.nextElementSibling;
        while (after && after.tagName !== 'H3') after = after.nextElementSibling;
        return {
            h: true,
            rows: tb ? tb.querySelectorAll('tr').length : 0,
            liInTable: tb ? tb.querySelectorAll('li,p').length : -1,
            txt: tb ? tb.textContent.replace(/\\s+/g, ' ').trim().slice(0, 220) : '',
            nextH3: after ? after.textContent.trim() : null,
            katex: document.querySelectorAll('#docPane .katex').length,
            katexErr: document.querySelectorAll('#docPane .katex-error').length,
        };
    }""")
    print('state:', st)
    if not st['h']:
        print('debug:', page.evaluate("""() => ({
            hash: location.hash,
            doc: document.getElementById('docPane')?.innerHTML.slice(0, 600),
            h3: [...document.querySelectorAll('#docPane h3')].map(e => e.textContent.trim()).slice(0, 20),
            title: document.title
        })"""))
    assert st['h'], '未找到「不可对角化判据三条」小节'
    assert st['rows'] == 5, '渲染后应 5 行（表头+4 数据；分隔行被 emitTable 跳过）'
    assert st['liInTable'] == 0, '表格内不应产生 li/p（会挤走批注锚点）'
    assert '必然出现重根' in st['txt'], '反推链结论缺失'
    assert st['katex'] > 0 and st['katexErr'] == 0, '公式渲染异常'
    assert st['nextH3'] and '两大考点' in st['nextH3'], '表格落位错误'

    assert not errors, 'console errors: ' + str(errors[:5])
    browser.close()
    print('playwright diag reason ok')

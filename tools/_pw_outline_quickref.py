# -*- coding: utf-8 -*-
"""真机验证：新增「考试大纲要点 · 速查合订」表格与公式正常、不挤批注锚点。"""
from urllib.parse import quote
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8798/index.html#/' + quote('高数1-极限')

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.goto(URL, wait_until='load')
    pg.wait_for_timeout(3000)
    st = pg.evaluate("""() => {
        const h = [...document.querySelectorAll('#docPane h2')]
            .find(e => e.textContent.includes('考试大纲要点 · 速查合订'));
        if (!h) return {h:false};
        const part = [];
        let n = h.nextElementSibling;
        while (n && !(n.tagName === 'H2' && !n.textContent.includes('速查合订'))) {
            if (n.tagName === 'H3') part.push({h3:n.textContent.trim(), tables:0, rows:0, li:0});
            const tb = n.tagName === 'TABLE' ? n : (n.classList && n.classList.contains('table-wrap') ? n.querySelector('table') : null);
            if (tb) {
                const t = part[part.length-1];
                if (t) { t.tables++; t.rows += tb.querySelectorAll('tr').length; t.li += tb.querySelectorAll('li,p').length; }
            }
            n = n.nextElementSibling;
        }
        return {h:true, part, txt:document.getElementById('docPane').textContent.replace(/\\s+/g,' '),
                katex:document.querySelectorAll('#docPane .katex').length,
                katexErr:document.querySelectorAll('#docPane .katex-error').length};
    }""")
    print('section:', st.get('part'))
    assert st['h'], '未找到新增小节'
    assert len(st['part']) == 4, '应有 4 个小标题'
    assert all(x['li'] == 0 for x in st['part']), '表格内不应产生 li/p（会挤走批注锚点）'
    assert sum(x['rows'] for x in st['part']) >= 14, '三张表至少 14 行'
    for k in ['全奇则奇', '有偶则偶', '奇±偶', '存在 ± 不存在', '单调有界', '介值定理']:
        assert k in st['txt'], '缺内容: ' + k
    assert st['katex'] > 0 and st['katexErr'] == 0, '公式渲染异常'
    assert not errs, 'console错误: ' + str(errs[:5])
    print('PASS: 速查节渲染/表格/公式/锚点安全/无报错')
    b.close()

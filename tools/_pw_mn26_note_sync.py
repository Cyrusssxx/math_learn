# -*- coding: utf-8 -*-
"""真机验证：26押题王第二套 Q22 的旧笔记与 core_bank #1171 同步。"""
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8797/exam.html'

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    pg = ctx.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL, wait_until='load')
    pg.evaluate("() => localStorage.setItem('examNote-core-1171', '【core旧笔记】实对称矩阵同题')")
    pg.goto(URL + '?paper=mn26-2&no=22', wait_until='load')
    pg.wait_for_selector('#q-core-1171', timeout=30000)
    pg.wait_for_timeout(900)
    st = pg.evaluate("""() => ({
        qid: document.querySelector('#q-core-1171 .q-note-input')?.dataset.qid,
        preview: document.querySelector('#q-core-1171 .q-note-preview')?.textContent || ''
    })""")
    print('mn26-2 Q22', st)
    assert st['qid'] == 'core-1171', '未重定向到 core 主键'
    assert 'core旧笔记' in st['preview'], '旧笔记未同步'
    assert not errs, 'console错误: ' + str(errs[:3])
    print('PASS: 26押题王 Q22 笔记同步、无报错')
    b.close()

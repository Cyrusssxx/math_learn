# -*- coding: utf-8 -*-
"""真机验证：终极卷复用题的笔记/收藏/标记与原题库主键双向同步。"""
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8796/exam.html'

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    pg = ctx.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)

    # 预置三条旧笔记：core 主键、linked 真题主键、以及终极卷新 qid 上的存量笔记
    pg.goto(URL, wait_until='load')
    pg.evaluate("""() => {
        localStorage.setItem('examNote-core-225', '【core旧笔记】拐点判定');
        localStorage.setItem('examNote-2022数二真题-6', '【真题旧笔记】夹逼准则');
        localStorage.setItem('examNote-mn27-cui-final-1', '【终极卷旧笔记】待迁移');
        localStorage.setItem('examFav', JSON.stringify({'core-225':{t:1}, 'mn27-cui-final-1':{t:2}}));
        localStorage.setItem('examStatus', JSON.stringify({'core-225':'unknown', 'mn27-cui-final-1':'unfamiliar'}));
    }""")

    # Q1 -> core-225；迁移只填目标空键，旧键保留
    pg.goto(URL + '?paper=mn27-cui-final&no=1', wait_until='load')
    pg.wait_for_selector('#q-core-225', timeout=30000)
    pg.wait_for_timeout(900)
    st = pg.evaluate("""() => ({
        note: localStorage.getItem('examNote-core-225'),
        preview: document.querySelector('#q-core-225 .q-note-preview')?.textContent || '',
        qid: document.querySelector('#q-core-225 .q-note-input')?.dataset.qid,
        fav: document.querySelector('#q-core-225 .q-fav')?.classList.contains('on'),
        oldKept: localStorage.getItem('examNote-mn27-cui-final-1')
    })""")
    print('Q1', st)
    assert st['qid'] == 'core-225', 'qid 未重定向到 core 主键'
    assert 'core旧笔记' in st['note'] and 'core旧笔记' in st['preview'], '旧笔记没同步到终极卷'
    assert st['oldKept'] == '【终极卷旧笔记】待迁移', '冲突时旧键应保留不覆盖'
    assert st['fav'], '收藏未同步'

    # Q4 -> 2022数二真题-6（带 linkedQid 的 core 题）
    pg.goto(URL + '?paper=mn27-cui-final&no=4', wait_until='load')
    pg.wait_for_selector('#q-2022数二真题-6', timeout=30000)
    pg.wait_for_timeout(900)
    st4 = pg.evaluate("""() => ({
        qid: document.querySelector('#q-2022数二真题-6 .q-note-input')?.dataset.qid,
        preview: document.querySelector('#q-2022数二真题-6 .q-note-preview')?.textContent || '',
        mark: !!document.querySelector('#q-2022数二真题-6 .q-status-btn.on')
    })""")
    print('Q4', st4)
    assert st4['qid'] == '2022数二真题-6', 'linked 真题主键未生效'
    assert '真题旧笔记' in st4['preview'], '真题旧笔记没同步到终极卷'

    # 在终极卷写新笔记 -> 落到 core 主键（不是 mn27-cui-final-N）
    pg.goto(URL + '?paper=mn27-cui-final&no=2', wait_until='load')
    pg.wait_for_selector('#q-core-70', timeout=30000)
    pg.wait_for_timeout(900)
    pg.evaluate("""() => {
        const card = document.querySelector('#q-core-70');
        const btn = card.querySelector('[data-act="note"]');
        if (btn && !card.querySelector('.q-note').classList.contains('open')) btn.click();
        const ta = card.querySelector('.q-note-input');
        ta.innerHTML = '【终极卷新写】反例构造';
        ta.dispatchEvent(new Event('input', {bubbles:true}));
    }""")
    pg.wait_for_timeout(1900)
    st2 = pg.evaluate("""() => ({
        core: localStorage.getItem('examNote-core-70'),
        new: localStorage.getItem('examNote-mn27-cui-final-2')
    })""")
    print('Q2 write', st2)
    assert '终极卷新写' in (st2['core'] or ''), '新笔记未写入 core 主键'
    assert not st2['new'], '不应写进终极卷自己的 qid'

    assert not errs, 'console错误: ' + str(errs[:3])
    print('PASS: 旧笔记同步 / linked真题重定向 / 新笔记写回原主键 / 收藏同步 / 无报错')
    b.close()

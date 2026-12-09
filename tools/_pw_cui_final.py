# -*- coding: utf-8 -*-
"""真机验证终极卷：出现在模拟卷崔5后、22题可打开、答案图加载、放大交互。"""
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8795/exam.html'

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    pg = ctx.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL, wait_until='load')
    pg.wait_for_selector('.paper-item', timeout=30000)
    pg.wait_for_timeout(800)

    st = pg.evaluate("""() => ({titles: [...document.querySelectorAll('.paper-item')].map(b=>b.textContent.trim())})""")
    assert any('终极模拟卷' in t for t in st['titles']), '终极卷未出现在试卷列表'
    idx = [i for i,t in enumerate(st['titles']) if '终极模拟卷' in t][0]
    print('终极卷位置', idx, '后紧邻', st['titles'][idx+1:idx+3])
    # 崔6五套必须在前
    cui = [i for i,t in enumerate(st['titles']) if '崔命六套卷' in t]
    assert cui and max(cui) < idx, '崔6五套应在终极卷之前'

    pg.evaluate("openPaper('mn27-cui-final')")
    pg.wait_for_timeout(1000)
    st2 = pg.evaluate("""() => ({n: document.querySelectorAll('.q-card').length,
        opts: [...document.querySelectorAll('.q-card')].slice(0,16).map(c=>c.querySelectorAll('.q-opt,.option').length)})""")
    print('题卡数', st2['n'], '前16题选项', st2['opts'])
    assert st2['n'] == 22
    assert all(x == 4 for x in st2['opts']), '16道选择题必须各4选项'

    # 下钻 Q1 / Q10 / Q21 / Q22，展开答案→原图，检查图加载
    for no in (10, 21, 22, 1):
        pg.goto(URL + '?paper=mn27-cui-final&no=%d' % no, wait_until='load')
        pg.wait_for_timeout(1100)
        pg.evaluate("""(no) => {
            const c = document.querySelector('#q-mn27-cui-final-' + no + ' [data-act="answer"]');
            if (c) c.click();
            const t = [...document.querySelectorAll('#q-mn27-cui-final-' + no + ' .q-answer .ans-tab')]
                .find(b => b.textContent.includes('原图'));
            if (t) t.click();
        }""", no)
        pg.wait_for_timeout(500)
        imgs = pg.evaluate("""(no) => [...document.querySelectorAll('#q-mn27-cui-final-' + no + ' .q-answer img.q-ans-img')]
            .map(i => ({src:i.getAttribute('src'), w:i.naturalWidth, h:i.naturalHeight}))""", no)
        print('Q%d imgs'%no, imgs)
        assert imgs and all(i['w'] > 0 for i in imgs), 'Q%d 答案图未加载' % no
        assert all('mn27cuifinal-%d_' % no in i['src'] for i in imgs), 'Q%d 答案图命名错' % no

    # 放大 + 点大图关闭（JS 触发，避免滚动/可见性干扰）
    pg.evaluate("""() => { const i=document.querySelector('#q-mn27-cui-final-1 .q-answer img.q-ans-img'); if(i) i.click(); }""")
    pg.wait_for_timeout(500)
    z = pg.evaluate("""() => { const o=document.getElementById('zoomOverlay');
        return {show:o?.classList.contains('show'), src:o?.querySelector('#zoomImg')?.getAttribute('src'),
                nw:o?.querySelector('#zoomImg')?.naturalWidth}; }""")
    print('zoom', z)
    assert z['show'] and z['nw'] > 1000, '放大遮罩应打开且图清晰'
    pg.evaluate("() => { const i=document.getElementById('zoomImg'); if(i) i.click(); }")
    pg.wait_for_timeout(300)
    assert not pg.evaluate("() => document.getElementById('zoomOverlay').classList.contains('show')"), '点图应关闭'

    assert not errs, 'console错误: ' + str(errs[:3])
    print('PASS: 位置/22题/4选项/答案图/放大关闭/无报错')
    b.close()

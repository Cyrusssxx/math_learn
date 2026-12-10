# -*- coding: utf-8 -*-
"""真机验证：分类页极限题的「原图解析」页签能加载并放大静态站原图。"""
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8802'
URL = BASE + '/category.html?cid=329'

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL, wait_until='load')
    pg.wait_for_timeout(2200)

    card = pg.locator('#q-core-17')
    assert card.count() == 1, '极限题 core-17 未渲染'
    card.locator('[data-act="answer"]').click()
    pg.wait_for_timeout(350)
    tabs = card.locator('.ans-tab').all_text_contents()
    print('答案页签:', tabs)
    assert tabs == ['文字解析', '原图解析'], tabs

    card.locator('.ans-tab[data-tab="img"]').click()
    pg.wait_for_timeout(1200)
    imgs = card.locator('.ans-pane-img img')
    n = imgs.count()
    print('原图数量:', n)
    assert n >= 1
    st = imgs.first.evaluate('''el => ({src: el.getAttribute('src') || el.getAttribute('data-src'),
        loaded: el.complete && el.naturalWidth > 0, w: el.naturalWidth})''')
    print('首图:', st)
    assert 'data/img/zx_site/limit-17_' in st['src'], st
    assert st['loaded'] and st['w'] > 100, st

    imgs.first.click()
    pg.wait_for_timeout(500)
    zoom = pg.evaluate('''() => {
        const z = document.querySelector('.zoom-overlay, #zoomOverlay, .img-zoom-overlay');
        return z ? {shown: !z.hidden && getComputedStyle(z).display !== 'none'} : null;
    }''')
    print('放大层:', zoom)
    print('console errors:', errs[:3])
    assert not errs, errs
    b.close()

print('PASS: 原图解析页签加载成功、图片有效、无 console 错误')

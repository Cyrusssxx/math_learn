"""真机验证：位图放大走锐化版，SVG 仍走矢量重绘，缩放/关闭交互不回归。
用法：PLAYWRIGHT_BROWSERS_PATH=E:/deps_cache/ms-playwright python tools/_pw_zoom_sharpen.py
"""
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8792/index.html'
PNG = 'data/img/zx_site/mn27cui6pdf-1-17_0.png'
SVG = 'data/img/closed_region_max.svg'

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={'width': 1280, 'height': 900})
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(URL, wait_until='load')
    page.wait_for_timeout(1200)

    # 位图：openLightbox 后应换成 blob: 锐化版
    page.evaluate("""(src) => {
        const i = document.createElement('img');
        i.className = 'li-img'; i.id = 'testBitmap'; i.src = src;
        document.body.appendChild(i); i.click();
    }""", PNG)
    page.wait_for_timeout(1400)
    st = page.evaluate("""() => {
        const i = document.querySelector('#imgLightbox img');
        return {src: i.getAttribute('src'), nw: i.naturalWidth, nh: i.naturalHeight,
                pct: document.getElementById('lbPct').textContent,
                cache: window._zoomSharpenCache ? window._zoomSharpenCache.size : -1};
    }""")
    print('bitmap:', st)
    assert st['src'].startswith('blob:'), '位图未换锐化版'
    assert st['nw'] > 0 and st['nh'] > 0, '锐化版未加载'
    assert st['cache'] >= 1, '锐化缓存未写入'
    base_nw = st['nw']

    page.mouse.move(640, 450)
    page.mouse.wheel(0, -120)
    page.wait_for_timeout(150)
    z = page.evaluate("""() => {
        const i = document.querySelector('#imgLightbox img');
        return {t: i.style.transform, pct: document.getElementById('lbPct').textContent};
    }""")
    print('zoom:', z)
    assert 'scale(1.15)' in z['t'] or z['pct'] == '115%', '滚轮缩放失效'

    page.evaluate("() => document.querySelector('#imgLightbox img').click()")
    page.wait_for_timeout(300)
    assert not page.evaluate("() => document.getElementById('imgLightbox').classList.contains('show')"), '点大图未关闭'

    # SVG：仍走宽高重绘，src 不被替换
    page.evaluate("""(src) => {
        const i = document.createElement('img');
        i.className = 'li-img'; i.id = 'testSvg2'; i.src = src;
        document.body.appendChild(i); i.click();
    }""", SVG)
    page.wait_for_timeout(900)
    sv = page.evaluate("""() => {
        const i = document.querySelector('#imgLightbox img');
        return {src: i.getAttribute('src'), w: i.style.width, mw: i.style.maxWidth};
    }""")
    print('svg:', sv)
    assert sv['src'].endswith(SVG) and not sv['src'].startswith('blob:'), 'SVG 不应被锐化'
    assert sv['w'] and sv['mw'] == 'none', 'SVG 未走宽高重绘'

    # 同一 src 二次打开：缓存命中，src 立即是 blob
    page.evaluate("""() => document.getElementById('imgLightbox').classList.contains('show') && document.getElementById('lbClose').click()""")
    page.wait_for_timeout(250)
    page.evaluate("""(src) => {
        const i = document.getElementById('testBitmap'); i.click();
    }""", PNG)
    page.wait_for_timeout(400)
    st2 = page.evaluate("() => document.querySelector('#imgLightbox img').getAttribute('src')")
    print('cache-hit:', st2[:20])
    assert st2.startswith('blob:'), '缓存未命中'

    assert not errs, 'console 报错: ' + ' | '.join(errs)
    browser.close()
    print('playwright zoom sharpen ok')

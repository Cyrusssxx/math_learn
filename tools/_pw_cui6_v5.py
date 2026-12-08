"""真机验证卷五重切后的答案图：题6（用户示例）图尺寸、放大、无报错。
用法：PLAYWRIGHT_BROWSERS_PATH=E:/deps_cache/ms-playwright D:/python/python.exe tools/_pw_cui6_v5.py
"""
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8794/exam.html?paper=mn27-cui6-5&no=6'


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        pg = b.new_page(viewport={'width': 1440, 'height': 900})
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(URL, wait_until='load')
        pg.wait_for_selector('.q-card', timeout=30000)
        pg.wait_for_timeout(1200)
        pg.evaluate("""() => {
            const c = document.querySelector('#q-mn27-cui6-5-6 [data-act="answer"]');
            if (c) c.click();
            const t = [...document.querySelectorAll('#q-mn27-cui6-5-6 .q-answer .ans-tab')]
                .find(b => b.textContent.includes('原图'));
            if (t) t.click();
        }""")
        pg.wait_for_timeout(800)

        st = pg.evaluate("""() => {
            const imgs = [...document.querySelectorAll('#q-mn27-cui6-5-6 .q-answer img.q-ans-img')];
            return imgs.map(i => ({src: i.getAttribute('src'), nw: i.naturalWidth, nh: i.naturalHeight}));
        }""")
        print('卷五题6答案图:', st)
        assert st and st[0]['nw'] == 1786, '未加载 3x 重切图'
        assert 900 < st[0]['nh'] < 1200, '图高异常'

        pg.evaluate("""() => zoomOverlayOpen('data/img/zx_site/mn27cui6pdf-5-6_0.png')""")
        pg.wait_for_timeout(1400)
        z = pg.evaluate("""() => {
            const i = document.querySelector('#zoomImg');
            return {src: i.getAttribute('src'), nw: i.naturalWidth, nh: i.naturalHeight,
                    shown: document.querySelector('#zoomOverlay').classList.contains('show')};
        }""")
        print('放大视图:', z)
        assert z['shown'], '放大遮罩未显示'
        assert z['src'].startswith('blob:'), '放大图未换锐化版'
        assert not errs, 'console 报错: ' + str(errs[:5])
        print('真机验证通过')
        b.close()


if __name__ == '__main__':
    main()

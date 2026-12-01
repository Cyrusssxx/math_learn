# -*- coding: utf-8 -*-
"""真机验证线代2新章：左栏/右栏/正文目录标重点、表格与SVG渲染、图片放大关闭。"""
import json, sys
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8766/index.html'
SNAP = r'D:/cjx/下载/download/做题数据-2026-11-16.json'
CH = '幂等 / 对合 / 幂零：三类特殊矩阵对比'
fails, passes = [], []


def check(name, cond, extra=''):
    print(('OK  ' if cond else 'FAIL') + ' ' + name + (('  ' + str(extra)) if extra else ''))
    (passes if cond else fails).append(name)


d = json.load(open(SNAP, encoding='utf-8'))['data']
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        user_data_dir=r'E:/deps_cache/browser-profiles/cxymath_pw',
        headless=True, viewport={'width': 1440, 'height': 1000})
    page = ctx.new_page()
    errs = []
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_function("typeof window.applyFavFocus !== 'undefined' || typeof renderTree !== 'undefined'", timeout=20000)
    # 注入快照：收藏/状态/批注
    page.evaluate("""d => {
      localStorage.setItem('examFav', d.examFav);
      localStorage.setItem('examStatus', d.examStatus);
    }""", d)
    page.reload(wait_until='domcontentloaded')
    page.wait_for_timeout(1500)
    # 跳到线代2
    page.evaluate("location.hash = '#/' + encodeURIComponent('线代2-矩阵')")
    page.wait_for_timeout(2000)
    page.wait_for_function("!!document.querySelector('.note-article [data-sid]')", timeout=20000)

    # 1 正文新章存在
    h2s = page.eval_on_selector_all('.note-article h2', 'els => els.map(e => e.textContent.trim())')
    check('正文含新章标题', CH in h2s, h2s[-4:])

    # 2 左右栏 + doc-toc 新章都有 ff-hot + ⭐
    for sel, label in [('#navTree .tree-ch', '左栏'), ('#tocPane .toc-item', '右栏'),
                       ('.doc-toc .doc-toc-item', '正文目录')]:
        items = page.eval_on_selector_all(sel, """els => els.map(e => {
          const a = e.classList.contains('tree-ch') ? e : e.querySelector(':scope > .toc-link');
          return {t: (a ? a.textContent : '').replace(/\\s+/g,' ').trim(),
                  hot: !!(a && a.classList.contains('ff-hot')),
                  warm: !!(a && a.classList.contains('ff-warm')),
                  star: !!(a && a.querySelector('.ff-star')),
                  ch: a ? a.dataset.ch : null};
        })""")
        hit = [x for x in items if CH in x['t']]
        check(label + ' 新章条目存在', len(hit) == 1, hit)
        if hit:
            check(label + ' 新章 ff-hot', hit[0]['hot'])
            check(label + ' 新章 ⭐', hit[0]['star'])
            check(label + ' 新章 data-ch=16', hit[0]['ch'] == '16', hit[0]['ch'])

    # 3 表格和 SVG 渲染
    tbl = page.eval_on_selector_all('.note-article table', 'els => els.map(e => e.querySelectorAll("tr").length)')
    check('新章表格渲染（6 行）', any(x == 6 for x in tbl), tbl)
    imgs = page.eval_on_selector_all('.note-article img',
                                     'els => els.filter(e => e.src.includes("matrix_three_types")).map(e => e.getBoundingClientRect().top)')
    check('SVG img 节点存在', len(imgs) == 1, imgs)
    if imgs:
        page.eval_on_selector('.note-article img[src*="matrix_three_types"]',
                              'e => e.scrollIntoView({block:"center"})')
        page.wait_for_timeout(1200)
    img = page.eval_on_selector_all('.note-article img',
                                    'els => els.filter(e => e.src.includes("matrix_three_types")).map(e => ({w:e.naturalWidth,h:e.naturalHeight}))')
    check('SVG 加载成功', len(img) == 1 and img[0]['w'] > 0, img)

    # 4 点图放大 + 再点关闭
    page.eval_on_selector('.note-article img[src*="matrix_three_types"]', 'e => e.click()')
    page.wait_for_timeout(400)
    opened = page.evaluate("!!document.querySelector('#imgLightbox.show') && document.body.classList.contains('lb-open')")
    check('点图放大打开', opened)
    if opened:
        page.eval_on_selector('#imgLightbox img', 'e => e.click()')
        page.wait_for_timeout(400)
        closed = page.evaluate("!document.querySelector('#imgLightbox.show') && !document.body.classList.contains('lb-open')")
        check('再点大图关闭', closed)

    check('0 console error', not errs, errs[:5])
    ctx.close()

print('\n真机结果：%d 通过 / %d 失败' % (len(passes), len(fails)))
print('失败项:', fails if fails else '无')
sys.exit(1 if fails else 0)

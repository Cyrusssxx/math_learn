# -*- coding: utf-8 -*-
"""崔6原图切图验证：每张首图必须落在解析册(跳过 p0 考生须知)对应题号上。
不依赖 OCR（公式题号 OCR 会漏识），直接查 PDF 文本层。
"""
import json, io, os, sys
import fitz

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _cut_cui6_pdfimg import find_pdf, locate_with_fix, segments, Y_TOP, PREFIX

ROOT = r'D:/ai code/math-note'
DATA = os.path.join(ROOT, 'pwa/data/mn27_cui6_papers.json')
BAN = ('考生', '交卷', '考场', '答题卡', '填涂部分')

d = json.load(io.open(DATA, encoding='utf-8'))
fails = []
checked = 0

for vol in range(1, 6):
    doc = fitz.open(find_pdf(vol))
    anchors = locate_with_fix(doc, vol)
    segs = segments(doc, anchors)
    if len(anchors) != 22:
        fails.append('卷%d 锚点数 %d != 22' % (vol, len(anchors)))
    paper = d[vol - 1]
    for sec in paper['sections']:
        for q in sec['questions']:
            no = q['no']
            imgs = [x for x in (q.get('ansImg') or []) if PREFIX in x]
            if not imgs:
                fails.append('卷%d Q%d 无 PDF 原图' % (vol, no))
                continue
            # 首图文件名必须是 _0
            if not imgs[0].endswith('_%d.png' % 0):
                fails.append('卷%d Q%d 首图非 _0: %s' % (vol, no, imgs[0]))
                continue
            seg = (segs.get(no) or [None])[0]
            if seg is None:
                fails.append('卷%d Q%d 无切图区间' % (vol, no))
                continue
            pi, a, b = seg
            if pi < 1:
                fails.append('卷%d Q%d 首图落在试卷首页(考生须知) p%d' % (vol, no, pi))
                continue
            txt = doc[pi].get_text(clip=fitz.Rect(0, a, doc[pi].rect.width, b))
            flat = txt.replace(' ', '').replace('\n', '')
            key = '（%d）' % no
            key2 = '(%d)' % no
            if key not in flat and key2 not in flat:
                fails.append('卷%d Q%d 首图文本层无题号: %r' % (vol, no, flat[:60]))
            if any(w in flat for w in BAN):
                fails.append('卷%d Q%d 首图混入考生须知: %r' % (vol, no, flat[:80]))
            for im in imgs:
                p = os.path.join(ROOT, 'pwa', im)
                if not os.path.exists(p) or os.path.getsize(p) < 500:
                    fails.append('图缺失或过小: %s' % im)
            checked += 1
    doc.close()

print('检查 %d 题，失败 %d' % (checked, len(fails)))
for x in fails:
    print('FAIL', x)
sys.exit(1 if fails else 0)

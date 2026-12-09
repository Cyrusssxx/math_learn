# -*- coding: utf-8 -*-
"""校验终极卷答案图：22题都有图、文件名↔ansImg一一对应、1786宽、无二维码、底部留白合理。"""
import json, io, os, glob, re, sys
from PIL import Image

PWA = r'D:/ai code/math-note/pwa/'
BASE = PWA + 'data/'
IMG = BASE + 'img/zx_site/'
fail = []
def bad(m): fail.append(m); print('FAIL', m)

data = json.load(io.open(BASE + 'mn27_cui_final_papers.json', encoding='utf-8'))
allq = [q for s in data[0]['sections'] for q in s['questions']]
disk = sorted(os.path.basename(f) for f in glob.glob(IMG + 'mn27cuifinal-*.png'))

# 一一对应
ref = []
for q in allq:
    for p in (q.get('ansImg') or []):
        ref.append(os.path.basename(p))
        if not os.path.exists(PWA + p): bad('ansImg 文件不存在: ' + p)
if sorted(ref) != disk:
    bad('文件名集合不一致: json %d / disk %d' % (len(ref), len(disk)))
for q in allq:
    if not q.get('ansImg'): bad('Q%d 无答案图' % q['no'])

# 尺寸 / 二维码 / 留白
for fn in disk:
    im = Image.open(IMG + fn).convert('RGB')
    w, h = im.size
    if w != 1786: bad('%s 宽度不是1786 (%d)' % (fn, w))
    # 右下角二维码区：黄色/黑块特征（x>0.75w, y>0.88h）
    tail = im.crop((int(w * .74), int(h * .86), w, h))
    yellow = sum(1 for r, g, b in tail.getdata() if r > 200 and g > 170 and b < 90)
    if yellow > 300: bad('%s 底部含二维码黄块 (%d)' % (fn, yellow))
    # 底部最后10%应有正文像素
    tail2 = im.crop((0, int(h * .90), w, h))
    dark = sum(1 for r, g, b in tail2.getdata() if r < 225 and g < 225 and b < 225)
    if dark < 60 and h > 200: bad('%s 底部大片空白 (dark=%d)' % (fn, dark))

if fail:
    print('\n失败 %d 项' % len(fail)); sys.exit(1)
print('通过：22题全部有图 / 文件名一一对应 / 1786宽 / 无二维码 / 无大片空白 (%d张)' % len(disk))

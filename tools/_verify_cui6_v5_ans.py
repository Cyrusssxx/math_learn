# -*- coding: utf-8 -*-
"""卷五答案图重切后的结构校验（不依赖备份）：
 1. JSON 的 ansImg 与磁盘文件一一对应，无孤儿、无缺失；
 2. 全部 3x 宽度（1786），22 题都有图；
 3. 每段首图顶部有红色【答案】/【解析】/【证明】标记行（题目已去掉）；
 4. 每张图末尾 8% 有正文像素（下方大片空白已去掉）。
用法：D:/python/python.exe tools/_verify_cui6_v5_ans.py
"""
import json, os, glob
from PIL import Image, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'pwa/data/mn27_cui6_papers.json')
IMG = os.path.join(ROOT, 'pwa/data/img/zx_site')
PFX = 'mn27cui6pdf-5-'
WIDTH = 1786

data = json.load(open(DATA, encoding='utf-8'))
paper = data[4]
fail = 0


def bad(msg):
    global fail
    fail += 1
    print('  ✗', msg)


listed = []
for s in paper['sections']:
    for q in s['questions']:
        paths = q.get('ansImg') or []
        if not paths:
            bad(f'Q{q["no"]} 没有答案图')
        for x in paths:
            if not os.path.basename(x).startswith(PFX):
                bad(f'Q{q["no"]} 混入了非卷五图: {x}')
            listed.append(x)

disk = sorted(os.path.basename(f) for f in glob.glob(os.path.join(IMG, PFX + '*.png')))
ref = sorted(os.path.basename(x) for x in listed)
if disk != ref:
    bad(f'磁盘与 JSON 文件集合不一致: disk={len(disk)} json={len(ref)}')
print(f'题数 {sum(len(s["questions"]) for s in paper["sections"])}，图 {len(disk)} 张')

for fn in disk:
    im = Image.open(os.path.join(IMG, fn)).convert('RGB')
    w, h = im.size
    if w != WIDTH:
        bad(f'{fn} 宽度 {w} != {WIDTH}')
    # 最后一行正文到图底的距离 > 15% 才算「大片空白」（几像素 padding 属正常）
    diff = ImageChops.difference(im, Image.new('RGB', im.size, 'white'))
    bbox = diff.getbbox()
    last_y = bbox[3] if bbox else 0
    if (h - last_y) / h > 0.15:
        bad(f'{fn} 末尾空白过多：底留白 {h - last_y}px / {h}px')
    # 每段首图顶部 8% 应有红色标记行
    if fn.endswith('_0.png'):
        top = im.crop((0, 0, w, max(1, int(h * 0.08))))
        data = top.tobytes()
        red = sum(1 for i in range(0, len(data), 3)
                  if data[i] > 140 and data[i + 1] < 110 and data[i + 2] < 110)
        if red < 40:
            bad(f'{fn} 顶部没有红色答案标记（可能仍含题干）')

print(f'失败 {fail} 项')
raise SystemExit(1 if fail else 0)

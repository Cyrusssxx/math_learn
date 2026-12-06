# -*- coding: utf-8 -*-
"""独立验证：反推链表格已落位，且批注锚点（li/p 块序）一个没动。"""
import io
import json
import sys

NEW_PATH = r'D:/ai code/math-note/pwa/data/notes.json'
BAK_PATH = r'C:/Users/cjx/AppData/Local/Temp/notes_json_bak_20261206.json'
NOTE_ID = '线代5-特征值与相似'

new = json.load(io.open(NEW_PATH, encoding='utf-8'))
old = json.load(io.open(BAK_PATH, encoding='utf-8'))
fails = []

if len(new) != len(old):
    fails.append('笔记数 %d != %d' % (len(new), len(old)))
else:
    for n, b in zip(new, old):
        if n != b and n['id'] != NOTE_ID:
            fails.append('意外改动笔记: %s' % n['id'])

nb = next(n for n in new if n['id'] == NOTE_ID)['md']
ob = next(n for n in old if n['id'] == NOTE_ID)['md']

start = nb.find('\n\n| 反推链')
end_marker = '\n### ⭐ 两大考点：满足二次方程'
end = nb.find(end_marker, start)
if start < 0 or end < 0:
    fails.append('表格未找到或插入位置错误')
else:
    inserted = nb[start:end + 1]
    if nb.replace(inserted, '\n', 1) != ob:
        fails.append('删掉新增段后不等于原文（存在其他改动）')
    meaningful = [l for l in inserted.split('\n') if l.strip()]
    if not all(l.lstrip().startswith('|') for l in meaningful):
        fails.append('新增段含非表格行 → 会产生 li/p 挤走批注锚点')
    if len(meaningful) != 6:
        fails.append('表格行数 %d != 6（表头+分隔+4 行）' % len(meaningful))
    if inserted.count('$') % 2:
        fails.append('新增表格内 $ 不成对')

head = lambda s: [l for l in s.split('\n') if l.startswith('## ') or l.startswith('### ')]
if head(nb) != head(ob):
    fails.append('##/### 标题序列变了')
if next(n for n in new if n['id'] == NOTE_ID)['chapters'] != \
   next(n for n in old if n['id'] == NOTE_ID)['chapters']:
    fails.append('chapters 数组变了')

print('验证：失败 %d' % len(fails))
for f in fails:
    print('FAIL', f)
sys.exit(1 if fails else 0)

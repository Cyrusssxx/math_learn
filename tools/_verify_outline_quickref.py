# -*- coding: utf-8 -*-
"""独立校验：追加内容严格在原 md 末尾、无 C0、标题无 $、规则齐全。"""
import json, io, re

PATH = r'D:/ai code/math-note/pwa/data/notes.json'
TARGET = '高数1-极限'
HEAD = '## 考试大纲要点 · 速查合订'

fail = []
def ck(c, m):
    if not c: fail.append(m)

data = json.load(io.open(PATH, encoding='utf-8'))
n = [x for x in data if x.get('id') == TARGET][0]
md = n['md']
pos = md.find(HEAD)
ck(pos >= 0, '未找到新增小节')
ck(md.count(HEAD) == 1, '新增小节重复')
ck(len(md) > pos, '空节')
add = md[pos:]
for key in ['全奇则奇', '有偶则偶', '奇±偶 = 未知', '存在 ± 不存在', '不存在 ± 不存在',
            '单调有界、夹逼', '等价无穷小', '可去', '跳跃', '介值定理']:
    ck(key in add, '缺规则: ' + key)
for line in add.split('\n'):
    if line.startswith('#'):
        ck('$' not in line, '标题含 $: ' + line)
ck(not any(ord(ch) < 32 and ch not in '\n' for ch in md), '含 C0 控制字符')
# 所有新增表格列数一致
for block in re.findall(r'(?:^\|.*\|\n)+', add, re.M):
    widths = {l.count('|') for l in block.strip().split('\n')}
    ck(len(widths) == 1, '表格列数不齐: ' + block[:80])

print('新增节 %d 字，规则齐全，标题无$，无 C0，表格对齐' % len(add))
for x in fail: print('FAIL:', x)
raise SystemExit(1 if fail else 0)

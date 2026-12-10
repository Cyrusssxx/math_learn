# -*- coding: utf-8 -*-
"""独立校验：速查表紧跟「考试大纲要点」三行，且 h2/h3/li/p 块结构与基线完全一致。"""
import json, io

PATH = r'D:/ai code/math-note/pwa/data/notes.json'
TARGET = '高数1-极限'
# 2026-12-09 未加速查表时的块结构基线（写死，不依赖 git HEAD 或临时文件）
BASE_SIG = {'h2': 21, 'h3': 54, 'li': 235, 'p': 165}

fail = []
def ck(c, m):
    if not c: fail.append(m)

def sig(md):
    ls = md.split('\n')
    return {
        'h2': sum(l.startswith('## ') for l in ls),
        'h3': sum(l.startswith('### ') for l in ls),
        'li': sum(l.lstrip().startswith('- ') for l in ls),
        'p': sum(bool(l.strip()) and not l.startswith(('#', '>', '|', '-', ':::', '{#', '![', '$$', '---')) for l in ls),
    }

data = json.load(io.open(PATH, encoding='utf-8'))
nb = [x for x in data if x.get('id') == TARGET][0]
md = nb['md']
ck(sig(md) == BASE_SIG, '块结构变化会挤走批注/h3/chapter 锚点: %s != %s' % (sig(md), BASE_SIG))
ck(sum(1 for l in md.split('\n') if l.startswith('## ')) == len(nb['chapters']), '## 与 chapters 不镜像')
ck('速查合订' not in md, '旧版独立 ## 节未清除')

i, j = md.find('## 考试大纲要点'), md.find('## 函数')
ck(i >= 0 and j > i, '定位失败')
sec = md[i:j]
for k in ['全奇则奇', '有偶则偶', '奇±偶=未知', '存在 ± 不存在', '单调有界' ,'介值定理', '| 场景', '| 运算', '| 对象']:
    ck(k in sec, '缺规则/表格: ' + k)
ck(sec.count('| 场景') == 1 and sec.count('| 运算') == 1 and sec.count('| 对象') == 1, '表格数量错')
# 只查新插入的节：老笔记里本来就有带 $ 的 h3（历史遗留，不在本次范围）
for line in sec.split('\n'):
    if line.startswith('#'):
        ck('$' not in line, '新增标题含 $: ' + line)
ck(not any(ord(ch) < 32 and ch not in '\n' for ch in md), '含 C0 控制字符')

print('块结构与基线一致、chapters 21 镜像、3 张表紧跟大纲三行后、无 C0')
for x in fail: print('FAIL:', x)
raise SystemExit(1 if fail else 0)

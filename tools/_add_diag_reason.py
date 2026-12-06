# -*- coding: utf-8 -*-
"""在 线代5-特征值与相似 / 不可对角化判据三条 后插入「反推链」表格。

⚠️ 只插表格：mdToHtml 把 | 表格渲染成 <table>，不产生 li/p，
   该小节的批注锚点（sid=笔记id#块序号）一个都不后移。
   新增 li 或裸文本 p 都会挤掉后面「两大考点」的批注位置，禁止。
"""
import io
import json
import os

PATH = r'D:/ai code/math-note/pwa/data/notes.json'
NOTE_ID = '线代5-特征值与相似'

OLD = r'''  - ③ $r(A)=1$ 且 $\operatorname{tr}(A)=0$（见线代2秩 1 专题）
### ⭐ 两大考点：满足二次方程'''

NEW = r'''  - ③ $r(A)=1$ 且 $\operatorname{tr}(A)=0$（见线代2秩 1 专题）

| 反推链 | 结论 |
|---|---|
| 单根 | 重数 $=1$ ⇒ 几何重数**自动** $=1$，必给 **1 个**特征向量；不同特征值的特征向量天然无关 |
| 全单根 | $n$ 个互异 ⇒ $n$ 个无关特征向量 ⇒ **必可对角化** |
| 题设“不可对角化” | ⇒ 不可能全单根 ⇒ **必然出现重根**（只是必要条件，别停在这） |
| 重根处 | 真病根：重根处 $n-r(A-\lambda_0E)\neq k$（几何重数**小于**代数重数，$k$ 为该根重数）。**“有重根”不等于“不可对角化”**：$A=\lambda_0E$ 有 $n$ 重根仍可对角化 |

### ⭐ 两大考点：满足二次方程'''

with io.open(PATH, encoding='utf-8') as f:
    data = json.load(f)

note = next(n for n in data if n['id'] == NOTE_ID)
assert note['md'].count(OLD) == 1, '插入锚点必须唯一'
note['md'] = note['md'].replace(OLD, NEW, 1)

with io.open(PATH, 'w', encoding='utf-8', newline='') as f:
    f.write(json.dumps(data, ensure_ascii=False, indent=2))

print('写入', PATH, '新增字符', len(NEW) - len(OLD))

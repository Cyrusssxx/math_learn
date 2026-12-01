# -*- coding: utf-8 -*-
"""线代2：把「幂等/对合/幂零」从常考题型里摘出，提升为独立 ## 章，追加对比表 + SVG 图。

批注 sid 铁律：sid = 渲染后 li/p 的连续序号。
本脚本只把 `###` 标题行改成 `##`（标题不产生 li/p），并在小节末尾插入
表格（emitTable→table，无 li/p）与图片行（figure，无 li/p）。
因此所有 li/p 的文本与顺序严格不变 → 全部批注锚点不偏移。
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTES = os.path.join(ROOT, 'pwa/data/notes.json')
NID = '线代2-矩阵'

OLD_H3 = '### ⭐⭐ 幂等 / 对合 / 幂零'
NEW_H2 = '## 幂等 / 对合 / 幂零：三类特殊矩阵对比'
CH_NAME = '幂等 / 对合 / 幂零：三类特殊矩阵对比'
LAST_LI = '  - ⑤ 易错：$A^2=O\\not\\Rightarrow A=O$；$A^2=A\\not\\Rightarrow A=E$ 或 $A=O$（除非 $A$ 可逆或幂零）'

TABLE = '\n'.join([
    '',
    '| 对比项 | 幂等 $A^2=A$ | 对合 $A^2=E$ | 幂零 $A^k=O$ |',
    '|---|---|---|---|',
    '| 特征值 | 只能是 $0$ 或 $1$ | 只能是 $1$ 或 $-1$ | 全是 $0$ |',
    '| 可对角化 | **一定可** | **一定可** | 只有 $A=O$ 可；非零幂零**不可** |',
    '| 可逆性 | 只有 $A=E$ 可逆 | **一定可逆**，$A^{-1}=A$ | 一定不可逆 |',
    '| 常用结论 | $\\operatorname{tr}A=r(A)$ | $\\operatorname{tr}A=p-q$，$|A|=\\pm1$ | $\\operatorname{tr}A=|A|=0$；$E+A$ 可逆 |',
    '| 易错点 | $A^2=A$ 推不出 $A=E$ | 别漏 $-1$ 特征值 | 特征值全 $0$ ≠ 零矩阵 |',
    '',
    '![幂等 / 对合 / 幂零三类特殊矩阵对比图](data/img/matrix_three_types.svg)',
    '',
])


def blocks(md):
    """按 mdToHtml 规则抽 li/p 序列（sid 只数这两类），用于锚点不变断言。"""
    out = []
    for line in md.split('\n'):
        s = line.strip()
        if not s or s.startswith('#') or s.startswith('|') or s.startswith('$$') \
                or s.startswith('![') or s.startswith(':::') or s == '---' \
                or s.startswith('>') or re.fullmatch(r'\{#[A-Za-z0-9_\-]+\}', s):
            continue
        out.append(s)   # li 或 p
    return out


def h2_titles(md):
    return [re.sub(r'\s*<!--.*?-->', '', l[3:]).strip()
            for l in md.split('\n') if l.startswith('## ')]


def main():
    raw = open(NOTES, encoding='utf-8', newline='').read()
    notes = json.loads(raw)
    n = [x for x in notes if x['id'] == NID]
    assert len(n) == 1, '笔记不存在或重复'
    n = n[0]
    old_md = n['md']
    old_blocks = blocks(old_md)
    old_ch = list(n['chapters'])

    # 断言前置条件
    assert old_md.count(OLD_H3) == 1, '旧 ### 标题不是恰好 1 处'
    assert old_md.count(LAST_LI) == 1, '小节末行为不是恰好 1 处'
    assert CH_NAME not in old_ch, '新章标题已存在（重复执行？）'
    assert old_md.index(OLD_H3) < old_md.index(LAST_LI), '标题在末行之前'
    assert old_md.index(LAST_LI) < old_md.index('## 补充：'), '小节在补充章之前'

    # 1) 标题提升：### → ##（标题本身不产生 li/p）
    new_md = old_md.replace(OLD_H3, NEW_H2, 1)
    # 2) 在小节末尾插入表格 + 图（table/figure 不产生 li/p）
    new_md = new_md.replace(LAST_LI + '\n', LAST_LI + '\n' + TABLE + '\n', 1)

    # 断言：所有 li/p 严格不变 → 批注 sid 不偏移
    assert blocks(new_md) == old_blocks, '!! li/p 序列变化，批注锚点会错位'
    # 断言：原 md 除标题行与插入段外逐字节不变（插入点之后仅多 TABLE）
    back = new_md.replace(NEW_H2, OLD_H3, 1).replace(LAST_LI + '\n' + TABLE + '\n', LAST_LI + '\n', 1)
    assert back == old_md, '存在预期外的改动'

    # chapters 镜像：在「常考题型」后、「补充」前插新章
    h2 = h2_titles(new_md)
    assert h2.count(CH_NAME) == 1, '正文 ## 新章不是恰好 1 处'
    new_ch = old_ch[:16] + [CH_NAME] + old_ch[16:]
    assert new_ch == h2, 'chapters 与正文 ## 不镜像: %r vs %r' % (new_ch, h2)

    n['md'] = new_md
    n['chapters'] = new_ch

    # 写回：沿用原文件 indent=2 / 无尾换行风格
    tail_nl = raw.endswith('\n')
    out = json.dumps(notes, ensure_ascii=False, indent=2)
    if tail_nl:
        out += '\n'
    with open(NOTES, 'w', encoding='utf-8', newline='') as f:
        f.write(out)

    print('OK: 线代2 新章已落，li/p 序列 %d 块全部不变，chapters %d → %d，%d 字节'
          % (len(old_blocks), len(old_ch), len(new_ch), os.path.getsize(NOTES)))


if __name__ == '__main__':
    main()

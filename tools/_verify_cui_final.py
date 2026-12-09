# -*- coding: utf-8 -*-
"""校验终极卷：20题复用字段与core逐字段一致、Q10/Q21手工写、结构/公式护栏。"""
import json, io, re, sys

BASE = r'D:/ai code/math-note/pwa/data/'
MAP = {1:225,2:70,3:144,4:68,5:207,6:392,7:58,8:375,9:373,11:460,12:402,13:827,14:835,15:980,16:1001,17:442,18:499,19:575,20:282,22:2060}
fail = []
def bad(m): fail.append(m); print('FAIL', m)

p = json.load(io.open(BASE+'mn27_cui_final_papers.json', encoding='utf-8'))
core = json.load(io.open(BASE+'core_bank.json', encoding='utf-8'))
Q = {q['no']: q for pp in core for s in pp['sections'] for q in s['questions']}

if len(p) != 1: bad('卷数应为1')
paper = p[0]
if paper['id'] != 'mn27-cui-final': bad('卷id错')
if paper['group'] != 'mock': bad('group错')
if paper['title'] != '27 小崔说数·终极模拟卷': bad('title错')
secs = paper['sections']
if [len(s['questions']) for s in secs] != [16, 6]: bad('分段题数错 16/6')
allq = [q for s in secs for q in s['questions']]
if [q['no'] for q in allq] != list(range(1, 23)): bad('题号不连续1-22')

# 选择题必须 4 选项、解答题必须 0 选项
for q in allq:
    n = q['no']
    if n <= 16:
        if q['kind'] != 'choice' or len(q.get('options') or []) != 4:
            bad('Q%d 非4选项选择题' % n)
    else:
        if q['kind'] not in ('calc','proof') or (q.get('options') or []):
            bad('Q%d 非解答题' % n)
    if not q.get('answer') or not q.get('idea'): bad('Q%d 答案/思路空' % n)

# 20 题复用字段逐字段核对
for no, cn in MAP.items():
    q = [x for x in allq if x['no'] == no][0]
    src = Q[cn]
    for f in ('stem','answer','idea'):
        if q[f] != (src.get(f) or ''): bad('Q%d %s 与core不一致' % (no, f))
    if (q.get('options') or []) != (src.get('options') or []): bad('Q%d options与core不一致' % no)
    if (q.get('categoryIds') or []) != (src.get('categoryIds') or []): bad('Q%d categoryIds与core不一致' % no)
    if (q.get('videos') or []) != (src.get('videos') or []): bad('Q%d videos与core不一致' % no)

# Q10/Q21 手写内容存在且来源标注正确
for no, key in [(10,'2012 数一'), (21,'2020 数一')]:
    q = [x for x in allq if x['no'] == no][0]
    if key not in q['origin']: bad('Q%d origin缺来源' % no)
    if '题库无' not in q['origin']: bad('Q%d origin未标题库无' % no)
    if len(q['answer']) < 300: bad('Q%d 手写答案过短' % no)

# 公式定界符配对（单个 $ 计数偶数，排除 \$）
for q in allq:
    for f in ('stem','answer','idea'):
        s = re.sub(r'\\\$', '', q.get(f) or '')
        if s.count('$') % 2: bad('Q%d %s $不配对' % (q['no'], f))
    for o in (q.get('options') or []):
        if re.sub(r'\\\$','',o).count('$') % 2: bad('Q%d 选项$不配对' % q['no'])

# 数二大纲：禁词
BAN = ['无穷级数','傅里叶','三重积分','第一类曲面积分','方向导数','梯度','差分方程']
raw = json.dumps(p, ensure_ascii=False)
for w in BAN:
    if w in raw: bad('出现数二超纲词: '+w)

if fail:
    print('\n失败 %d 项' % len(fail)); sys.exit(1)
print('通过：22题结构 / 20题逐字段与core一致 / Q10/Q21手写 / $配对 / 大纲护栏 全部OK')

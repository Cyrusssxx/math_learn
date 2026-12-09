# -*- coding: utf-8 -*-
"""校验终极卷 linkedQid 与 exam.js 重定向逻辑（独立全量验证）。"""
import json, io, os, re

BASE = r'D:/ai code/math-note/'
CORE = BASE + 'pwa/data/core_bank.json'
OUT = BASE + 'pwa/data/mn27_cui_final_papers.json'
JS = BASE + 'pwa/js/exam.js'
MAP = {1:225,2:70,3:144,4:68,5:207,6:392,7:58,8:375,9:373,11:460,12:402,13:827,14:835,15:980,16:1001,17:442,18:499,19:575,20:282,22:2060}

fail = []
def ck(cond, msg):
    if not cond: fail.append(msg)

core = json.load(io.open(CORE, encoding='utf-8'))
Q = {q['no']: q for p in core for s in p['sections'] for q in s['questions']}
data = json.load(io.open(OUT, encoding='utf-8'))
ck(len(data) == 1 and data[0]['id'] == 'mn27-cui-final', '卷结构异常')
allq = [q for p in data for s in p['sections'] for q in s['questions']]
ck([q['no'] for q in allq] == list(range(1, 23)), '题号不连续')
for q in allq:
    no = q['no']
    if no in MAP:
        src = Q[MAP[no]]
        want = src.get('linkedQid') or ('core-%d' % MAP[no])
        ck(q.get('linkedQid') == want, 'Q%d linkedQid 错: %r != %r' % (no, q.get('linkedQid'), want))
        ck(q['stem'] == src['stem'], 'Q%d 题干与 core 不一致' % no)
    else:
        ck(not q.get('linkedQid'), 'Q%d 不应有 linkedQid' % no)
ck(len({q['linkedQid'] for q in allq if q.get('linkedQid')}) == 20, 'linkedQid 撞键')
imgs = [im for q in allq for im in (q.get('ansImg') or [])]
ck(len(imgs) == 35, '答案图数量异常: %d' % len(imgs))
ck(all(os.path.isfile(BASE + 'pwa/' + im) for im in imgs), '答案图缺文件')

src = io.open(JS, encoding='utf-8').read()
ck('let examLink = {};' in src, 'exam.js 缺 examLink')
ck('return examLink[k] || k;' in src, 'exam.js qidOf 未重定向')
ck('function migrateMockLinkedKeys()' in src, 'exam.js 缺迁移函数')
ck('if (q.linkedQid) examLink[p.id + \'-\' + q.no]' in src, 'exam.js 未建映射')
ck(src.index('papers = papers.concat(mocks)') < src.index('examLink = {};\n    for (const p of papers)'), '映射建在模拟卷并入之前')

print('linkedQid=%d, Q10/Q21 无, 答案图=%d, exam.js 重定向=%s' % (sum(1 for q in allq if q.get('linkedQid')), len(imgs), 'OK' if not fail else 'FAIL'))
for f in fail: print('FAIL:', f)
raise SystemExit(1 if fail else 0)

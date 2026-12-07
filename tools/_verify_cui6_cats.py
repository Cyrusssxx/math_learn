# -*- coding: utf-8 -*-
"""独立验证：崔6分类只改 categoryIds，其他字段一字未动。"""
import collections
import io
import json
import sys

DATA = r'D:/ai code/math-note/pwa/data/mn27_cui6_papers.json'
BAK = r'C:/Users/cjx/AppData/Local/Temp/cui6_cats_bak_20261207.json'
CATS = r'D:/ai code/math-note/pwa/data/exam_categories.json'

raw = io.open(DATA, encoding='utf-8').read()
new = json.loads(raw)
old = json.load(io.open(BAK, encoding='utf-8'))
cats = json.load(io.open(CATS, encoding='utf-8'))
fails = []

if json.dumps(new, ensure_ascii=False, indent=1) + '\n' != raw:
    fails.append('JSON 格式不是 indent=1 + 尾换行')
if len(new) != len(old) or len(new) != 5:
    fails.append('卷数变了')

cnt = collections.Counter()
n = 0
for vi, (np, op) in enumerate(zip(new, old), 1):
    if np.keys() != op.keys() or np.get('id') != op.get('id'):
        fails.append('卷%d 元信息变了' % vi)
    nsp, osp = np['sections'], op['sections']
    if len(nsp) != len(osp):
        fails.append('卷%d 小节数变了' % vi)
        continue
    for si, (ns, os_) in enumerate(zip(nsp, osp)):
        nq, oq = ns['questions'], os_['questions']
        if len(nq) != len(oq):
            fails.append('卷%d 小节%d 题数变了' % (vi, si))
            continue
        for a, b in zip(nq, oq):
            n += 1
            if set(a.keys()) != set(b.keys()):
                fails.append('卷%d Q%d 字段集合变了' % (vi, a['no']))
                continue
            for k in b:
                if k == 'categoryIds':
                    continue
                if a[k] != b[k]:
                    fails.append('卷%d Q%d 字段 %s 被改动' % (vi, a['no'], k))
            cids = a.get('categoryIds') or []
            if not cids:
                fails.append('卷%d Q%d 无分类' % (vi, a['no']))
            if len(set(cids)) != len(cids):
                fails.append('卷%d Q%d 分类重复' % (vi, a['no']))
            for cid in cids:
                if str(cid) not in cats:
                    fails.append('卷%d Q%d 非法分类 %s' % (vi, a['no'], cid))
                else:
                    cnt[cats[str(cid)]['path']] += 1

print('检查 %d 题，分类标签 %d 个，覆盖知识点 %d 个，失败 %d'
      % (n, sum(cnt.values()), len(cnt), len(fails)))
for f in fails[:20]:
    print('FAIL', f)
for p, c in cnt.most_common(12):
    print('  %3d  %s' % (c, p))
sys.exit(1 if fails else 0)

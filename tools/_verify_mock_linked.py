# -*- coding: utf-8 -*-
"""全量校验：所有模拟卷复用 core_bank 的题都带 linkedQid，且目标主键有效。"""
import json, io, glob, os

BASE = r'D:/ai code/math-note/pwa/data/'
core = json.load(io.open(BASE + 'core_bank.json', encoding='utf-8'))
exam = json.load(io.open(BASE + 'exam.json', encoding='utf-8'))
coreNos = {q['no'] for p in core for s in p['sections'] for q in s['questions']}
examQids = {p['id'] + '-' + str(q['no']) for p in exam for s in p.get('sections', []) for q in s.get('questions', [])}
coreStem = {}
for p in core:
    for s in p['sections']:
        for q in s['questions']:
            coreStem.setdefault(q['stem'].strip(), (q['no'], q.get('linkedQid')))

fail = []
def ck(cond, msg):
    if not cond: fail.append(msg)

linked_total = 0
missing = []
for f in sorted(glob.glob(BASE + 'mn*_papers.json')):
    data = json.load(io.open(f, encoding='utf-8'))
    for p in data:
        for s in p.get('sections', []):
            for q in s.get('questions', []):
                lq = q.get('linkedQid')
                stem = q['stem'].strip()
                if stem in coreStem and not lq:
                    missing.append((os.path.basename(f), p['id'], q['no'], coreStem[stem][0]))
                if lq:
                    linked_total += 1
                    if lq.startswith('core-'):
                        ck(lq[5:].isdigit() and int(lq[5:]) in coreNos, '无效 core 主键 %s @ %s-%s' % (lq, p['id'], q['no']))
                    else:
                        ck(lq in examQids, '无效真题主键 %s @ %s-%s' % (lq, p['id'], q['no']))
                    if stem in coreStem:
                        want = coreStem[stem][1] or ('core-%d' % coreStem[stem][0])
                        ck(lq == want, 'linkedQid 与 core 不一致 @ %s-%s: %s != %s' % (p['id'], q['no'], lq, want))

ck(not missing, '仍有复用题缺 linkedQid: %s' % missing[:5])
ck(linked_total == 21, 'linkedQid 总数应为 21（终极卷20 + 26押题王1），实际 %d' % linked_total)

print('模拟卷 linkedQid 总数 %d，漏链 %d，目标主键全部有效' % (linked_total, len(missing)))
for x in fail: print('FAIL:', x)
raise SystemExit(1 if fail else 0)

# -*- coding: utf-8 -*-
"""把 _limit_img_map.json 的原图路径写入 core_bank.json 的 ansImg。
⚠️ 只写 ansImg；已有 ansImg 拒绝覆盖；core_bank.json indent=1 且无尾换行。
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORE = os.path.join(ROOT, 'pwa', 'data', 'core_bank.json')
MAP = os.path.join(ROOT, 'tools', '_limit_img_map.json')

core = json.load(open(CORE, encoding='utf-8'))
plan = json.load(open(MAP, encoding='utf-8'))
idx = {}
for p in core:
    for s in p.get('sections', []):
        for q in s.get('questions', []):
            idx[q['no']] = q

n = img = 0
for item in plan:
    if not item['paths']:
        continue
    no = item['coreNo']
    q = idx[no]
    assert 329 in [int(c) for c in (q.get('categoryIds') or [])], '非极限题 no=%d' % no
    assert not q.get('ansImg'), '已有 ansImg，拒绝覆盖 no=%d' % no
    for rel in item['paths']:
        assert os.path.exists(os.path.join(ROOT, 'pwa', rel)), '图片缺失 ' + rel
    q['ansImg'] = item['paths']
    n += 1
    img += len(item['paths'])

with open(CORE, 'w', encoding='utf-8', newline='') as f:
    f.write(json.dumps(core, ensure_ascii=False, indent=1))
print('写入 %d 题 ansImg，共 %d 张原图' % (n, img))

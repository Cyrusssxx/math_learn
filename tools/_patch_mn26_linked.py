# -*- coding: utf-8 -*-
"""26 押题王第二套 Q22 与 core_bank #1171 同题（题干/siteId 一致），补 linkedQid 使笔记同步。"""
import json, io

BASE = r'D:/ai code/math-note/pwa/data/'
CORE = BASE + 'core_bank.json'
MOCK = BASE + 'mn26_papers.json'

def main():
    core = json.load(io.open(CORE, encoding='utf-8'))
    C = {q['no']: q for p in core for s in p['sections'] for q in s['questions']}
    src = C[1171]
    data = json.load(io.open(MOCK, encoding='utf-8'))
    hit = None
    for p in data:
        for s in p.get('sections', []):
            for q in s.get('questions', []):
                if p['id'] == 'mn26-2' and q['no'] == 22:
                    hit = q
    assert hit is not None, '未找到 mn26-2 Q22'
    assert hit['stem'].strip() == src['stem'].strip(), '题干不一致，拒绝补 linkedQid'
    assert hit.get('siteId') == src.get('siteId'), 'siteId 不一致，拒绝补 linkedQid'
    assert not src.get('linkedQid'), 'core #1171 已有 linkedQid，需改用其目标'
    hit['linkedQid'] = 'core-1171'
    # 原文件 indent=2 且无尾换行，必须原样保持，否则整文件 diff 噪音
    with io.open(MOCK, 'w', encoding='utf-8', newline='') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print('mn26-2 Q22 -> core-1171（题干/siteId 一致）')

if __name__ == '__main__':
    main()

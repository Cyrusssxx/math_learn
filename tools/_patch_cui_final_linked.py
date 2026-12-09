# -*- coding: utf-8 -*-
"""给终极卷复用 core_bank 的 20 题补 linkedQid，使笔记/收藏/标记与原题库同步。"""
import json, io

BASE = r'D:/ai code/math-note/pwa/data/'
CORE = BASE + 'core_bank.json'
OUT = BASE + 'mn27_cui_final_papers.json'

MAP = {
    1:225, 2:70, 3:144, 4:68, 5:207, 6:392, 7:58, 8:375, 9:373,
    11:460, 12:402, 13:827, 14:835, 15:980, 16:1001,
    17:442, 18:499, 19:575, 20:282, 22:2060,
}

def main():
    core = json.load(io.open(CORE, encoding='utf-8'))
    Q = {q['no']: q for p in core for s in p['sections'] for q in s['questions']}
    data = json.load(io.open(OUT, encoding='utf-8'))
    assert len(data) == 1 and data[0]['id'] == 'mn27-cui-final'
    changed = []
    for sec in data[0]['sections']:
        for q in sec['questions']:
            no = q['no']
            if no not in MAP:
                continue
            src = Q[MAP[no]]
            assert q['stem'] == src['stem'], ('题干不一致', no, MAP[no])
            linked = src.get('linkedQid') or ('core-%d' % MAP[no])
            old = q.get('linkedQid')
            q['linkedQid'] = linked
            changed.append((no, MAP[no], linked, old))
    assert len(changed) == 20, len(changed)
    assert len({x[2] for x in changed}) == 20, 'linkedQid 撞键'
    with io.open(OUT, 'w', encoding='utf-8', newline='') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write('\n')
    for no, cid, linked, old in changed:
        print('Q%-2d core %-4d -> %-24s (was %s)' % (no, cid, linked, old))

if __name__ == '__main__':
    main()

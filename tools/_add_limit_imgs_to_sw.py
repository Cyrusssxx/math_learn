# -*- coding: utf-8 -*-
"""把极限题原图加入 sw.js PRECACHE（幂等，已存在的跳过）。"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SW = os.path.join(ROOT, 'pwa', 'sw.js')
MAP = os.path.join(ROOT, 'tools', '_limit_img_map.json')

plan = json.load(open(MAP, encoding='utf-8'))
paths = []
for item in plan:
    for p in item['paths']:
        assert os.path.isfile(os.path.join(ROOT, 'pwa', p)), p
        if p not in paths:
            paths.append(p)

with open(SW, encoding='utf-8') as f:
    text = f.read()
start = text.index('const PRECACHE = [')
end = text.index('];', start)
block = text[start:end]
add = ["    '%s'," % p for p in paths if p not in block]
assert add, '没有需要新增的预缓存路径'
text = text[:end] + '\n'.join(add) + '\n' + text[end:]
with open(SW, 'w', encoding='utf-8', newline='') as f:
    f.write(text)
print('PRECACHE 新增 %d 张图' % len(add))

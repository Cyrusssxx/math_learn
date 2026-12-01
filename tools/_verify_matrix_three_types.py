# -*- coding: utf-8 -*-
"""线代2「幂等/对合/幂零」独立章全量校验：
1 锚点不变（对照 git HEAD 的 li/p 序列） 2 chapters 镜像 3 表格/图/SVG 完整
4 fav_focus 挂 179 + hot 阈值 5 PRECACHE 6 新章所有公式 KaTeX 可渲染
"""
import json, os, re, subprocess, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NID = '线代2-矩阵'
CH = '幂等 / 对合 / 幂零：三类特殊矩阵对比'
fails = []
passes = []


def ck(name, cond, extra=''):
    print(('OK  ' if cond else 'FAIL') + ' ' + name + (('  ' + str(extra)) if extra else ''))
    if cond:
        passes.append(name)
    else:
        fails.append(name)


def blocks(md):
    out = []
    for line in md.split('\n'):
        s = line.strip()
        if not s or s.startswith('#') or s.startswith('|') or s.startswith('$$') \
                or s.startswith('![') or s.startswith(':::') or s == '---' \
                or s.startswith('>') or re.fullmatch(r'\{#[A-Za-z0-9_\-]+\}', s):
            continue
        out.append(s)
    return out


notes = json.load(open(os.path.join(ROOT, 'pwa/data/notes.json'), encoding='utf-8'))
n = [x for x in notes if x['id'] == NID][0]
md = n['md']

old_raw = subprocess.run(['git', '-C', ROOT, 'show', 'HEAD:pwa/data/notes.json'],
                         capture_output=True, text=True, encoding='utf-8')
ck('git HEAD 可读', old_raw.returncode == 0)
if old_raw.returncode == 0:
    old = json.loads(old_raw.stdout)
    on = [x for x in old if x['id'] == NID][0]
    ck('批注锚点不变：li/p 序列与 HEAD 逐条一致', blocks(on['md']) == blocks(md),
       '%d 块' % len(blocks(md)))
    ck('未涉及章的 md 保持原样（仅标题行变化）',
       on['md'].replace('### ⭐⭐ 幂等 / 对合 / 幂零', '## ' + CH, 1) in md
       or blocks(on['md']) == blocks(md))

h2 = [re.sub(r'\s*<!--.*?-->', '', l[3:]).strip() for l in md.split('\n') if l.startswith('## ')]
ck('chapters 与正文 ## 严格镜像', n['chapters'] == h2, '%d 章' % len(h2))
ck('新章独立成章且位于常考题型之后、补充之前',
   h2[15] == '常考题型' and h2[16] == CH and h2[17].startswith('补充：'), h2[15:18])

a = md.index('## ' + CH)
b = md.index('## 补充：')
sec = md[a:b]
ck('新章含对比表 5 行', sec.count('| 特征值 |') == 1 and sec.count('| 可对角化 |') == 1
   and sec.count('| 可逆性 |') == 1 and sec.count('| 常用结论 |') == 1 and sec.count('| 易错点 |') == 1)
ck('新章含 SVG 引用', 'data/img/matrix_three_types.svg' in sec)
svg = os.path.join(ROOT, 'pwa/data/img/matrix_three_types.svg')
ck('SVG 文件存在且非空', os.path.getsize(svg) > 1000, os.path.getsize(svg))
svgt = open(svg, encoding='utf-8').read()
ck('SVG 有 title/desc 且白底', '<title>' in svgt and '<desc>' in svgt and 'background:#fff' in svgt)
ck('SVG 无裸 $（避免笔记页 KaTeX 误配）', '$' not in svgt)
ck('SVG 三条不可对角化信号齐全',
   all(w in svgt for w in ('Aᵏ=O', 'λ₀ 为 n 重特征值', 'r(A)=1')))

ff = json.load(open(os.path.join(ROOT, 'pwa/data/fav_focus.json'), encoding='utf-8'))
anchors = [x for x in ff['catNotes'].get('179', []) if x['note'] == NID]
ck('fav_focus 179 → 线代2 新章锚点 ch=16', len(anchors) == 1 and anchors[0]['ch'] == 16, anchors)
ck('fav_focus hot 阈值 = 10（179 Snapshot 12 道 → ⭐）', ff['levels']['hot'] == 10)
sw = open(os.path.join(ROOT, 'pwa/sw.js'), encoding='utf-8').read()
ck('sw.js PRECACHE 含新 SVG', "'data/img/matrix_three_types.svg'" in sw)

# 新章公式 KaTeX
segs = [m.group(1) or m.group(2) for m in re.finditer(r'\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$', sec)]
segs = [s.strip() for s in segs if s.strip()]
jsf = os.path.join(tempfile.gettempdir(), '_katex_m3t.js')
inp = os.path.join(tempfile.gettempdir(), '_katex_m3t.json')
open(jsf, 'w', encoding='utf-8').write('''
const fs=require('fs'),vm=require('vm'),c={};vm.createContext(c);
vm.runInContext(fs.readFileSync('D:/ai code/math-note/pwa/vendor/katex/katex.min.js','utf8'),c);
const ls=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));let fail=0;const bad=[];
for(const x of ls){try{c.katex.renderToString(x,{throwOnError:true});}catch(e){fail++;if(bad.length<5)bad.push([x.slice(0,60),e.message]);}}
console.log(JSON.stringify({n:ls.length,fail,bad}));
''')
json.dump(segs, open(inp, 'w', encoding='utf-8'), ensure_ascii=False)
res = subprocess.run(['node', jsf, inp], capture_output=True, text=True)
ck('node 执行成功', res.returncode == 0, res.stderr[:200])
if res.returncode == 0:
    r = json.loads(res.stdout)
    ck('新章 KaTeX 全部渲染通过', r['fail'] == 0, '%d 公式 / %d 失败' % (r['n'], r['fail']))

print('\n结果：%d 通过 / %d 失败' % (len(passes), len(fails)))
print('失败项:', fails if fails else '无')
raise SystemExit(1 if fails else 0)

# -*- coding: utf-8 -*-
"""构建「小崔终极模拟卷」数据：20题复用 core_bank，Q10/Q21 手工转写。"""
import json, io

BASE = r'D:/ai code/math-note/pwa/data/'
CORE = BASE + 'core_bank.json'
OUT = BASE + 'mn27_cui_final_papers.json'

# 终极卷号 -> core_bank 题号（Q10/Q21 题库无，手工写）
MAP = {
    1:225, 2:70, 3:144, 4:68, 5:207, 6:392, 7:58, 8:375, 9:373,
    11:460, 12:402, 13:827, 14:835, 15:980, 16:1001,
    17:442, 18:499, 19:575, 20:282, 22:2060,
}
SOURCE_TAGS = {
    1:'2011 数一', 2:'2022 数三', 3:'2016 数一', 4:'2022 数一/二', 5:'2022 数二',
    6:'2022 数一/二/三', 7:'2021 数一/二', 8:'2022 数二', 9:'2010 数一/二',
    10:'2012 数一', 11:'2014 数二', 12:'2020 数二', 13:'2020 数一',
    14:'2023 数一', 15:'2024 数一', 16:'2022 数一', 17:'2023 数一',
    18:'2023 数三', 19:'2018 数一', 20:'2019 数一/三', 21:'2020 数一/三', 22:'2024 数一',
}

# ---------- Q10（2012 数一第3题）：题库无，按试卷+解析转写 ----------
Q10 = {
    'no': 10, 'kind': 'choice',
    'stem': '如果函数 $f(x,y)$ 在点 $(0,0)$ 处连续，那么下列命题正确的是（  ）.',
    'options': [
        '若极限 $\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)}{|x|+|y|}$ 存在，则 $f(x,y)$ 在点 $(0,0)$ 处可微',
        '若极限 $\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)}{x^2+y^2}$ 存在，则 $f(x,y)$ 在点 $(0,0)$ 处可微',
        '若 $f(x,y)$ 在点 $(0,0)$ 处可微，则极限 $\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)}{|x|+|y|}$ 存在',
        '若 $f(x,y)$ 在点 $(0,0)$ 处可微，则极限 $\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)}{x^2+y^2}$ 存在',
    ],
    'answer': '**答案：B**\n\n由 $\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)}{x^2+y^2}$ 存在，且 $f$ 在 $(0,0)$ 连续，得 $f(0,0)=0$。于是\n\n$$f_x(0,0)=\\lim\\limits_{x\\to0}\\dfrac{f(x,0)}{x}=\\lim\\limits_{x\\to0}\\dfrac{f(x,0)}{x^2}\\cdot x=0,$$同理 $f_y(0,0)=0$。再由可微定义\n\n$$\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)-f(0,0)-f_x(0,0)x-f_y(0,0)y}{\\sqrt{x^2+y^2}}=\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)}{\\sqrt{x^2+y^2}}=\\lim\\limits_{\\substack{x\\to0\\\\y\\to0}}\\dfrac{f(x,y)}{x^2+y^2}\\cdot\\sqrt{x^2+y^2}=0,$$故 $f$ 在 $(0,0)$ 处可微。',
    'idea': '**排除 A**：取 $f(x,y)=|x|+|y|$，在 $(0,0)$ 连续且 $\\lim\\dfrac{f(x,y)}{|x|+|y|}=1$ 存在，但 $|x|$ 在 $x=0$ 处不可导，故 $f$ 在 $(0,0)$ 不可微。\n\n**排除 C、D**：取 $f(x,y)\\equiv1$，显然处处可微（偏导均为 $0$），但两个极限都不存在。\n\n**核心判据**：$\\dfrac{f(x,y)}{\\sqrt{x^2+y^2}}\\to0$ 才是可微定义；分母换成 $|x|+|y|$ 与 $x^2+y^2$ 都不能直接套。',
    'tips': {'yc': '可微只看 $\\lim\\dfrac{f-f(0,0)-f_x x-f_y y}{\\rho}=0$，$\\rho=\\sqrt{x^2+y^2}$。$\\dfrac{f}{x^2+y^2}$ 有界能推出 $\\dfrac{f}{\\rho}\\to0$（多乘一个 $\\rho$）；$\\dfrac{f}{|x|+|y|}$ 有界推不出——$|x|+|y|$ 虽然与 $\\rho$ 等价，但选项 A 是「极限存在」而非「趋于 0」，常数非零就不满足可微。'},
    'categoryIds': [486], 'origin': '终极卷 / Q10（2012 数一第3题，题库无）',
    'ansImg': [],
}

# ---------- Q21（2020 数一第19题/数三第19题）：题库无，按解析转写 ----------
Q21 = {
    'no': 21, 'kind': 'calc',
    'stem': '设函数 $f(x)$ 在区间 $[0,2]$ 上具有连续导数，$f(0)=f(2)=0$，$M=\\max\\limits_{x\\in[0,2]}\\{|f(x)|\\}$。证明：\n\n(1) 存在 $\\xi\\in(0,2)$，使得 $|f\'(\\xi)|\\ge M$；\n\n(2) 若对任意的 $x\\in(0,2)$，$|f\'(x)|\\le M$，则 $M=0$。',
    'options': [],
    'answer': '**(1)** 由 $f$ 在 $[0,2]$ 上连续，$|f(x)|$ 取到最大值。设 $M=\\max\\limits_{x\\in[0,2]}|f(x)|=|f(a)|$，$a\\in[0,2]$。若 $M=0$，结论显然成立；下设 $M>0$，由 $f(0)=f(2)=0$ 知 $a\\in(0,2)$。\n\n当 $0<a\\le1$ 时，在 $[0,a]$ 上用拉格朗日中值定理，存在 $\\xi\\in(0,a)$ 使 $f\'(\\xi)=\\dfrac{f(a)-f(0)}{a}$，故 $|f\'(\\xi)|=\\dfrac{M}{a}\\ge M$。\n\n当 $1\\le a<2$ 时，在 $[a,2]$ 上用拉格朗日中值定理，存在 $\\xi\\in(a,2)$ 使 $f\'(\\xi)=\\dfrac{f(2)-f(a)}{2-a}$，故 $|f\'(\\xi)|=\\dfrac{M}{2-a}\\ge M$。\n\n两种情形都有 $\\xi\\in(0,2)$ 且 $|f\'(\\xi)|\\ge M$。\n\n**(2)** 已知对任意 $x\\in(0,2)$ 有 $|f\'(x)|\\le M$。仍设 $M=|f(a)|$，$a\\in(0,2)$。若 $M=0$ 已证；下设 $M>0$，$a\\ne1$。\n\n若 $0<a<1$，由 (1) 的证明有 $|f\'(\\xi)|=\\dfrac{M}{a}>M$，与 $|f\'|\\le M$ 矛盾；若 $1<a<2$，同理 $\\dfrac{M}{2-a}>M$，也矛盾。故只能 $a=1$，即 $|f(1)|=M$。\n\n若 $f(1)=M$，令 $G(x)=f(x)-Mx$，则 $G(0)=0$，$G(1)=f(1)-M=0$，且 $G\'(x)=f\'(x)-M\\le0$，故 $G$ 在 $[0,1]$ 单调不增。由 $G(0)=G(1)=0$ 得 $G\\equiv0$，即 $f(x)=Mx$（$0\\le x\\le1$），于是 $f\'(1)=M$。但 $f(1)=M$ 是 $f$ 的最大值，由费马定理 $f\'(1)=0$，故 $M=0$。\n\n若 $f(1)=-M$，令 $H(x)=f(x)+Mx$，则 $H(0)=H(1)=f(1)+M=0$，$H\'(x)=f\'(x)+M\\ge0$，$H$ 在 $[0,1]$ 单调不减，由 $H(0)=H(1)=0$ 得 $H\\equiv0$，即 $f(x)=-Mx$，故 $f\'(1)=-M$。但 $f(1)=-M$ 是最小值，由费马定理 $f\'(1)=0$，故 $M=0$。\n\n综上 $M=0$。',
    'idea': '**第(1)问**：最大值点 $a$ 若靠左（$a\\le1$）就在 $[0,a]$ 用中值定理，若靠右（$a\\ge1$）就在 $[a,2]$ 用；$\\dfrac{M}{a}$ 或 $\\dfrac{M}{2-a}$ 自然 $\\ge M$。端点 $a=0,2$ 时 $M=0$ 平凡。\n\n**第(2)问**：先反证逼出 $a=1$（否则 (1) 给出的 $\\dfrac{M}{a}$ 或 $\\dfrac{M}{2-a}$ 严格大于 $M$，与条件矛盾）；再在 $[0,1]$ 上作 $G=f-Mx$ 或 $H=f+Mx$，利用单调性 + 两端相等推出 $G\\equiv0$，得 $f\'(1)=\\pm M$；最后用费马定理（最大值/最小值点导数为 $0$）逼出 $M=0$。',
    'tips': {'gs': '构造 $G=f-Mx$ 时单调性方向别弄反：$G\'=f\'-M\\le0$ 是单调**不增**，配合 $G(0)=G(1)=0$ 才是恒为 0。费马定理要求 $x=1$ 是区间 $[0,2]$ 的**内部**极值点，这里 $1\\in(0,2)$，成立。'},
    'categoryIds': [759], 'origin': '终极卷 / Q21（2020 数一第19题/数三第19题，题库无）',
    'ansImg': [],
}

def main():
    core = json.load(io.open(CORE, encoding='utf-8'))
    Q = {q['no']: q for p in core for s in p['sections'] for q in s['questions']}

    def make(no):
        if no == 10: return Q10
        if no == 21: return Q21
        src = Q[MAP[no]]
        q = {
            'no': no,
            'kind': 'choice' if no <= 16 else 'calc',  # Q11 在 core 是 blank，这里强制 choice
            'stem': src['stem'],
            'options': src.get('options') or [],
            'answer': src.get('answer') or '',
            'idea': src.get('idea') or '',
            'categoryIds': src.get('categoryIds') or [],
            'videos': src.get('videos') or [],
            'siteId': src.get('siteId'),
            # 复用题必须带 linkedQid：真题页 exam.js 的 qidOf 靠它把笔记/收藏/标记
            # 重定向到 core_bank / 真题原主键，否则用户旧笔记搜不到（2026-12-09 修复）。
            'linkedQid': src.get('linkedQid') or ('core-%d' % MAP[no]),
            'tips': src.get('tips') or {},
            'origin': '终极卷 / Q%d（%s，复用 core_bank #%d）' % (no, SOURCE_TAGS[no], MAP[no]),
            'ansImg': [],
        }
        return q

    paper = {
        'id': 'mn27-cui-final',
        'year': '27模拟',
        'title': '27 小崔说数·终极模拟卷',
        'group': 'mock',
        'source': '小崔说数-考研数学"终极"模拟卷解析（数二）.pdf',
        'pages': '试卷 p1–p6',
        'sections': [
            {
                'title': '一、选择题（1—16）',
                'questions': [make(n) for n in range(1, 17)],
            },
            {
                'title': '二、解答题（17—22）',
                'questions': [make(n) for n in range(17, 23)],
            },
        ],
    }
    # 全部 22 题齐全、题号连续、选择题必须有 4 个选项
    allq = [q for s in paper['sections'] for q in s['questions']]
    assert [q['no'] for q in allq] == list(range(1, 23))
    for q in allq:
        if q['kind'] == 'choice':
            assert len(q['options']) == 4, ('选择题选项数错', q['no'])
        assert q['answer'] and q['idea'], ('答案或思路为空', q['no'])
    with io.open(OUT, 'w', encoding='utf-8', newline='') as f:
        json.dump([paper], f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('写出', OUT, '22 题（16 选择 + 6 解答）')

if __name__ == '__main__':
    main()

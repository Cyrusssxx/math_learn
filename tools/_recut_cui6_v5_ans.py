# -*- coding: utf-8 -*-
"""只重切崔命六套卷卷五的答案图：从【答案】/【解析】/【证明】开始，到解析最后一行结束。
题目部分、题号、页眉页脚、下方大片空白全部不进图。
其他四卷的图片与数据一个字不动。
"""
import fitz, json, os, glob, importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('cut', os.path.join(HERE, '_cut_cui6_pdfimg.py'))
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

VOL = 5
DATA = base.DATA
IMG_DIR = base.IMG_DIR
PREFIX = base.PREFIX
SCALE = base.SCALE          # 3x，沿用上一轮高清倍率
Y_TOP, Y_BOT = base.Y_TOP, base.Y_BOT
MIN_H = base.MIN_H
MARKERS = ('【答案】', '【解析】', '【证明】')


def content_bounds(page, lo, hi):
    """[lo,hi) 内的正文上下界；排除页眉页脚与空块，图片块保留。"""
    ys = []
    for b in page.get_text('blocks'):
        x0, y0, x1, y1, text, _bn, bt = b
        if y1 <= lo or y0 >= hi:
            continue
        if bt == 0 and not text.strip():
            continue
        ys.append((max(y0, lo), min(y1, hi)))
    if not ys:
        return None
    return min(y[0] for y in ys), max(y[1] for y in ys)


def locate_start(doc, lo, hi):
    """题号区间 [lo,hi) 内找答案/解析/证明标记，按出现顺序取第一个。"""
    found = []
    for pi in range(lo[0], min(hi[0] + 1, len(doc))):
        for key in MARKERS:
            for r in doc[pi].search_for(key):
                cur = (pi, r.y0)
                if lo <= cur < hi and Y_TOP <= r.y0 <= Y_BOT:
                    found.append((pi, r.y0 - 2))
    return min(found) if found else None


def answer_segments(doc, anchors):
    """{no: [(page_idx, y0, y1), ...]}，只含答案/解析正文。"""
    nos = sorted(anchors)
    out = {}
    for i, no in enumerate(nos):
        lo = anchors[no]
        hi = anchors.get(nos[i + 1]) if i + 1 < len(nos) else None
        start = locate_start(doc, lo, hi or (len(doc), 10 ** 9))
        if start is None:
            print(f'  卷{VOL} Q{no}: 找不到答案标记，跳过（保留旧图）')
            continue
        last_page = (hi[0] if hi else len(doc) - 1)
        segs = []
        for pi in range(start[0], last_page + 1):
            # 本页正文下界：同页下一题则截到题号前，否则到页脚前
            hi_y = Y_BOT
            if hi and pi == hi[0]:
                hi_y = min(hi_y, hi[1] - 1)
            lo_y = start[1] if pi == start[0] else Y_TOP
            if hi_y <= lo_y + MIN_H:
                continue
            bd = content_bounds(doc[pi], lo_y, hi_y)
            if not bd:
                continue
            a = max(lo_y, bd[0] - 1)
            b = min(hi_y, bd[1] + 4)
            if b - a > MIN_H:
                segs.append((pi, a, b))
        out[no] = segs
    return out


def main():
    doc = fitz.open(base.find_pdf(VOL))
    anchors = base.locate_with_fix(doc, VOL)
    segs = answer_segments(doc, anchors)

    # 只清卷五旧图；其他卷不动
    old = sorted(glob.glob(os.path.join(IMG_DIR, f'{PREFIX}{VOL}-*.png')))
    for f in old:
        os.remove(f)

    data = json.load(open(DATA, encoding='utf-8'))
    paper = data[VOL - 1]
    counts = []
    for s in paper['sections']:
        for q in s['questions']:
            q['ansImg'] = [x for x in (q.get('ansImg') or [])
                           if not os.path.basename(x).startswith(f'{PREFIX}{VOL}-')]
            qa = []
            for k, (pi, a, b) in enumerate(segs.get(q['no'], [])):
                fn = f'{PREFIX}{VOL}-{q["no"]}_{k}.png'
                path = os.path.join(IMG_DIR, fn)
                pix = doc[pi].get_pixmap(matrix=fitz.Matrix(SCALE, SCALE),
                                         clip=fitz.Rect(0, a, doc[pi].rect.width, b),
                                         alpha=False)
                pix.save(path)
                qa.append('data/img/zx_site/' + fn)
            q['ansImg'].extend(qa)
            counts.append((q['no'], len(qa)))

    with open(DATA, 'w', encoding='utf-8', newline='') as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=1) + '\n')
    print('卷五重切完成：旧图', len(old), '张 → 新图',
          len(glob.glob(os.path.join(IMG_DIR, f'{PREFIX}{VOL}-*.png'))), '张')
    print('题号/片段数:', counts)
    doc.close()


if __name__ == '__main__':
    main()

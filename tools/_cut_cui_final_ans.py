# -*- coding: utf-8 -*-
"""切终极模拟卷解析PDF答案图：只留答案/解析正文，去题干去空白。
扫描件无文字层：一次性缓存全部页 OCR + 红字行，人工核对的起点表定位每题答案标记，
终点取下一题题干红字行，末题到正文末行。3x 渲染。
"""
import fitz, json, io, os, re, sys
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

PDF = r'E:/Desktop/催命/小崔说数-考研数学“终极”模拟卷解析（数二）.pdf'
DATA = r'D:/ai code/math-note/pwa/data/mn27_cui_final_papers.json'
IMG_DIR = r'D:/ai code/math-note/pwa/data/img/zx_site'
PREFIX = 'mn27cuifinal-'
SCALE = 3.0
DET = 2.2
Y_TOP, Y_BOT = 42, 752   # 740 以下为页脚二维码区，排除
CACHE = r'C:/Users/cjx/AppData/Local/Temp/cui_final_ocr_cache.json'

# 每题答案起点（页0基, y PDF点）——OCR全页标记人工核对
START = {
    1:(0,257), 2:(1,147), 3:(1,530), 4:(2,451), 5:(3,680), 6:(4,686),
    7:(5,421), 8:(6,328), 9:(7,696), 10:(8,748), 11:(10,250), 12:(11,199),
    13:(12,131), 14:(12,784), 15:(14,133), 16:(14,515), 17:(16,38),
    18:(17,445), 19:(18,475), 20:(19,537), 21:(20,310), 22:(22,182),
}

def red_bands(path):
    im = Image.open(path).convert('RGB'); w,h = im.size; px = im.load()
    rows=[]
    for y in range(h):
        c=0
        for x in range(0,w,3):
            r,g,b=px[x,y]
            if r>140 and g<110 and b<110:
                c+=1
                if c>=3: break
        if c>=3: rows.append(y/DET)
    bands=[]
    for y in rows:
        if bands and y-bands[-1][1]<=7: bands[-1][1]=y
        else: bands.append([y,y])
    return [[round(a,1),round(b,1)] for a,b in bands if b-a>=3 and a>=Y_TOP-6]

def build_cache():
    ocr=RapidOCR()
    doc=fitz.open(PDF)
    out=[]
    for pi in range(len(doc)):
        pix=doc[pi].get_pixmap(matrix=fitz.Matrix(DET,DET),alpha=False)
        fn=r'C:/Users/cjx/AppData/Local/Temp/_cf_p%02d.png'%pi
        pix.save(fn)
        res,_=ocr(fn)
        boxes=[[round(min(p[1] for p in box)/DET,1), round(max(p[1] for p in box)/DET,1), txt.strip()]
               for box,txt,_ in (res or [])]
        bands=red_bands(fn)
        out.append({'boxes':boxes,'bands':bands})
        print('缓存 p%02d'%(pi+1),len(boxes),'框',len(bands),'红字段')
    with io.open(CACHE,'w',encoding='utf-8') as f:
        json.dump(out,f,ensure_ascii=False)
    doc.close()
    return out

def page_data():
    if os.path.exists(CACHE):
        return json.load(io.open(CACHE,encoding='utf-8'))
    return build_cache()

def question_y(P, no):
    """找题号 no 的红字行 y。"""
    for a,b in P['bands']:
        ts=[t for y0,y1,t in P['boxes'] if a-8<=y0<=b+16]
        for t in ts:
            if re.match(r'^[（(]%d[）)]'%no, t): return a
    return None

def content_bottom(P, lo, hi):
    ys=[]
    for y0,y1,t in P['boxes']:
        if '扫码领取' in t or '全网统一ID' in t or '考研数学终极' in t: continue
        if lo<=y1<=hi: ys.append(y1)
    return max(ys) if ys else hi

def main():
    PAGES=page_data()
    nos=sorted(START)
    segs={}
    for i,no in enumerate(nos):
        sp,sy=START[no]
        if i+1<len(nos):
            nn=nos[i+1]; np0,_=START[nn]
            ey=None
            for pi in range(np0,max(sp-1,-1),-1):
                y=question_y(PAGES[pi],nn)
                if y is not None: ey=(pi,y); break
            if ey is None: ey=(np0,max(Y_TOP,START[nn][1]-105))
        else:
            ey=(len(PAGES)-1, content_bottom(PAGES[-1],sy,Y_BOT)+6)
        parts=[]
        for p in range(sp,ey[0]+1):
            lo=sy if p==sp else Y_TOP
            hi=ey[1] if p==ey[0] else Y_BOT
            lo,hi=max(lo,Y_TOP),min(hi,Y_BOT)
            if hi-lo<18: continue
            b=min(content_bottom(PAGES[p],lo,hi)+5,hi)
            # 段内必须有 OCR 文本（标记或正文均可），过短的空白段丢弃
            body=[t for y0,y1,t in PAGES[p]['boxes'] if lo<=y1<=b and t.strip()]
            if b-lo>=28 and body: parts.append((p,round(lo,1),round(b,1)))
        segs[no]=parts
        print('Q%-2d %s'%(no,[(p+1,a,b) for p,a,b in parts]))
    if '--dry' in sys.argv: return

    doc=fitz.open(PDF)
    data=json.load(io.open(DATA,encoding='utf-8'))
    paper=data[0]
    old=[f for f in os.listdir(IMG_DIR) if f.startswith(PREFIX)]
    for f in old: os.remove(os.path.join(IMG_DIR,f))
    for s in paper['sections']:
        for q in s['questions']:
            q['ansImg']=[]
            for k,(p,a,b) in enumerate(segs.get(q['no'],[])):
                fn='%s%d_%d.png'%(PREFIX,q['no'],k)
                pix=doc[p].get_pixmap(matrix=fitz.Matrix(SCALE,SCALE),
                     clip=fitz.Rect(0,a,doc[p].rect.width,b),alpha=False)
                pix.save(os.path.join(IMG_DIR,fn))
                q['ansImg'].append('data/img/zx_site/'+fn)
    with io.open(DATA,'w',encoding='utf-8',newline='') as f:
        f.write(json.dumps(data,ensure_ascii=False,indent=1)+'\n')
    print('切图完成：旧',len(old),'→ 新',len([f for f in os.listdir(IMG_DIR) if f.startswith(PREFIX)]))
    doc.close()

if __name__=='__main__': main()

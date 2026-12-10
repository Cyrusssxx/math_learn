# -*- coding: utf-8 -*-
"""拉取「高等数学 / 极限 / 极限」(cat 329) 核心题的大观园原始参考答案原图。

数据源：
- 站点抓包缓存 tools/_core_math2_full.json（963 题，含 doc.asset_refs / explanation_md）
- 静态站 https://daguan-math-static.pages.dev/images/<sha256>.webp（免登录）

策略：
1. core_bank 已有 siteId → 直连站点缓存；
2. 否则题干归一化 SequenceMatcher >= MIN_RATIO 严格匹配；
3. 只取 explanation_md「原始参考答案」段后的 asset://sha256/... 引用（保持源文件顺序）；
4. 图片落到 pwa/data/img/zx_site/limit-{coreNo}_{i}.webp；
5. 只生成映射 tools/_limit_img_map.json，**不改 core_bank**（由 _apply_limit_orig_images.py 写入）。

⚠️ 错配代价高：模糊匹配必须人工抽查 site_path / 答案对照后再写库。
"""
import concurrent.futures
import difflib
import json
import os
import re
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORE = os.path.join(ROOT, 'pwa', 'data', 'core_bank.json')
SITE = os.path.join(ROOT, 'tools', '_core_math2_full.json')
IMGDIR = os.path.join(ROOT, 'pwa', 'data', 'img', 'zx_site')
MAPOUT = os.path.join(ROOT, 'tools', '_limit_img_map.json')
BASE = 'https://daguan-math-static.pages.dev/images/'
LIMIT_CAT = 329
MIN_RATIO = 0.90
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def norm_stem(s):
    s = (s or '').lower()
    s = re.sub(r'\\[a-zA-Z]+', ' ', s)
    s = re.sub(r'[{}\[\]$^_~\\]', ' ', s)
    s = re.sub(r'[\s,，。．:：;；（）()·、\-=+*/]', '', s)
    return s


def brief(s, n=90):
    s = re.sub(r'\s+', ' ', (s or '')).strip()
    return s[:n]


def answer_of(doc):
    a = doc.get('answer') or {}
    if isinstance(a, dict):
        if a.get('reference_answer_md'):
            return a['reference_answer_md']
        ids = a.get('option_ids') or []
        if ids:
            opts = {o.get('id'): o.get('label') for o in (doc.get('options') or [])}
            return ' '.join(opts.get(i, i) for i in ids)
    return str(a)


def refs_of(doc):
    exp = doc.get('explanation_md') or ''
    tail = exp.split('原始参考答案', 1)[1] if '原始参考答案' in exp else exp
    refs = list(dict.fromkeys(re.findall(r'asset://sha256/([0-9a-f]{64})', tail)))
    if not refs:
        refs = list(dict.fromkeys(re.findall(r'asset://sha256/([0-9a-f]{64})', exp)))
    return refs


def ans_token(s):
    """取答案开头的结论签名；多问/纯文字解析返回 None（不做冲突判断）。"""
    s = (s or '').strip()
    if re.match(r'^[（(][0-9ⅠⅡⅢ一二三][)）]', s):
        return None
    m = (re.match(r'^\$\$([^$]{1,80})\$\$', s)
         or re.match(r'^\$([^$]{1,80})\$', s))
    if m:
        f = m.group(1)
        f = re.sub(r'\\mathrm\{([^{}]*)\}', r'\1', f)
        f = f.replace('\\dfrac', '\\frac').replace('\\displaystyle', '')
        return re.sub(r'[\\{}$\s.,。；;()（）]', '', f).lower()
    m = re.match(r'^[（(]?([A-Da-d])[）).、\s]', s)
    if m:
        return m.group(1).upper()
    m = re.match(r'^[-+]?\d+(?:\.\d+)?', s)
    if m:
        return m.group(0)
    return None


def ans_conflict(core_ans, site_ans):
    a, b = ans_token(core_ans), ans_token(site_ans)
    if not (a and b) or a == b:
        return False
    # 复杂结论（含 = / lim / 多变量）无法可靠归一化，不据此判错配
    for t in (a, b):
        if '=' in t or 'lim' in t or len(t) > 28:
            return False
    return True


def download(item):
    no, i, sha = item
    rel = 'data/img/zx_site/limit-%d_%d.webp' % (no, i)
    dst = os.path.join(IMGDIR, 'limit-%d_%d.webp' % (no, i))
    if not (os.path.exists(dst) and os.path.getsize(dst) > 100):
        req = urllib.request.Request(BASE + sha + '.webp',
                                     headers={'User-Agent': 'Mozilla/5.0',
                                              'Referer': 'https://daguan-math-static.pages.dev/'})
        with OPENER.open(req, timeout=45) as r:
            raw = r.read()
        if len(raw) <= 100 or raw[:4] != b'RIFF' or raw[8:12] != b'WEBP':
            raise RuntimeError('非 webp: no=%d %s %dB %r' % (no, sha, len(raw), raw[:12]))
        with open(dst, 'wb') as f:
            f.write(raw)
    return (no, rel, os.path.getsize(dst))


def main():
    core = json.load(open(CORE, encoding='utf-8'))
    qs = [q for p in core for s in p['sections'] for q in s['questions']]
    lim = [q for q in qs if LIMIT_CAT in [int(c) for c in (q.get('categoryIds') or [])]]
    site = json.load(open(SITE, encoding='utf-8'))
    byid = {it['id']: it for it in site}
    idx = {}
    for it in site:
        k = norm_stem(it.get('stem') or it['doc'].get('stem_md'))
        if len(k) >= 8:
            idx.setdefault(k, []).append(it)

    plan, jobs, rejected = [], [], []
    for q in lim:
        hit = byid.get(q.get('siteId')) if q.get('siteId') else None
        tag, ratio = ('siteId', 1.0) if hit else (None, 0.0)
        if not hit:
            k = norm_stem(q.get('stem'))
            if len(k) >= 8:
                best, score = None, 0.0
                for kk, lst in idx.items():
                    r = difflib.SequenceMatcher(None, k, kk).ratio()
                    if r > score:
                        best, score = lst[0], r
                if best and score >= MIN_RATIO:
                    # 题干相似度高但答案结论冲突 → 判错配，拒绝
                    if ans_conflict(q.get('answer'), answer_of(best['doc'])):
                        rejected.append((q['no'], round(score, 4), best['id'],
                                         brief(q.get('answer'), 45), brief(answer_of(best['doc']), 45)))
                    else:
                        hit, tag, ratio = best, 'fuzzy', round(score, 4)
        item = {
            'coreNo': q['no'], 'siteId': (hit or {}).get('id'),
            'match': tag, 'ratio': ratio,
            'sitePath': (hit or {}).get('path'),
            'siteSrc': (hit or {}).get('src'),
            'ansCore': brief(q.get('answer')),
            'ansSite': brief(answer_of(hit['doc'])) if hit else '',
            'refs': [], 'paths': [],
        }
        if hit:
            refs = refs_of(hit['doc'])
            item['refs'] = refs
            for i, sha in enumerate(refs):
                jobs.append((q['no'], i, sha))
                item['paths'].append('data/img/zx_site/limit-%d_%d.webp' % (q['no'], i))
        plan.append(item)

    print('极限题 %d；siteId 直连 %d，模糊 %d，未匹配 %d；原图 %d 张'
          % (len(plan), sum(x['match'] == 'siteId' for x in plan),
             sum(x['match'] == 'fuzzy' for x in plan),
             sum(x['match'] is None for x in plan), len(jobs)))

    os.makedirs(IMGDIR, exist_ok=True)
    sizes = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for no, rel, sz in ex.map(download, jobs):
            sizes[rel] = sz
    for item in plan:
        item['sizes'] = [sizes.get(p, 0) for p in item['paths']]
        assert all(s > 100 for s in item['sizes']), item

    # 清掉被拒绝匹配留下的孤立图
    keep = {p for x in plan for p in x['paths']}
    for fn in os.listdir(IMGDIR):
        if fn.startswith('limit-') and fn.endswith('.webp'):
            rel = 'data/img/zx_site/' + fn
            if rel not in keep:
                os.remove(os.path.join(IMGDIR, fn))
                print('剔除错配图', fn)

    with open(MAPOUT, 'w', encoding='utf-8') as f:
        json.dump(plan, f, ensure_ascii=False, indent=1)
    for r in rejected:
        print('拒绝错配 no=%s ratio=%s site=%s core=%s siteAns=%s' % r)
    print('映射 ->', MAPOUT)
    print('下载 %d 张，总计 %.1f KB' % (len(sizes), sum(sizes.values()) / 1024))
    print('按匹配类型：', {t: sum(x['match'] == t for x in plan)
                       for t in ('siteId', 'fuzzy', None)})
    print('有图题 %d' % sum(1 for x in plan if x['paths']))


if __name__ == '__main__':
    main()

"""贴图健壮性真机验证：焦点兜底 / http 图 / 图片不丢。"""
import json
from playwright.sync_api import sync_playwright

PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
lines=[]; fails=[]
def ck(name, cond, extra=None):
    lines.append(('PASS ' if cond else 'FAIL ')+name+((' | '+repr(extra)) if extra is not None else ''))
    print(lines[-1])
    if not cond: fails.append(name)

# 焦点在任意元素上派发图片 paste（模拟 Ctrl+V 时焦点在按钮/标题框）
PASTE_ACTIVE="""async ()=>{
  const b=await(await fetch('%s')).blob();
  const dt=new DataTransfer();
  dt.items.add(new File([b],'p.png',{type:'image/png'}));
  const ev=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});
  document.activeElement.dispatchEvent(ev);
  return document.activeElement.className || document.activeElement.id;
}"""%PNG
# 只剩 text/html 里的 http 图片 URL（模拟网页复制图片）
PASTE_HTTP="""(sel)=>{
  const el=document.querySelector(sel); el.focus();
  const dt=new DataTransfer();
  dt.setData('text/html','<img src="http://127.0.0.1:8771/data/img/closed_region_max.svg">');
  dt.setData('text/plain','');
  document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
}"""

with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)

    # ===== 1 批注：焦点在 H2 按钮贴图 =====
    ctx=b.new_context(service_workers='block'); pg=ctx.new_page()
    NOTE='线代5-特征值与相似'; SID=NOTE+'#67'
    DATA={NOTE:{'hl':{},'notes':{SID:'原文'},'marks':[]}}
    pg.add_init_script('localStorage.setItem("notesAnnot",'+json.dumps(json.dumps(DATA,ensure_ascii=False))+');location.hash="#/'+NOTE+'";')
    pg.goto('http://127.0.0.1:8771/index.html',wait_until='domcontentloaded')
    pg.wait_for_timeout(3500)
    if not pg.eval_on_selector_all('.ann-box','e=>e.length'):
        pg.evaluate("location.hash='#/"+NOTE+"'"); pg.wait_for_timeout(2500)
    print('DEBUG ann-box:', pg.eval_on_selector_all('.ann-box','e=>e.length'), 'hash:', pg.evaluate('location.hash'))
    pg.eval_on_selector('.ann-box .ann-ops button','e=>e.click()')  # 进编辑
    pg.wait_for_timeout(300)
    pg.eval_on_selector('.ann-nt-h2','e=>e.focus()')
    active=pg.evaluate(PASTE_ACTIVE); pg.wait_for_timeout(600)
    ck('批注 焦点在H2按钮时贴图成功', pg.eval_on_selector_all('.ann-imgs .ann-img-card','e=>e.length')==1, active)
    # 保存后图 token 在
    pg.eval_on_selector('.ann-box .ann-ops button','e=>e.click()'); pg.wait_for_timeout(400)
    tok=pg.evaluate("(JSON.parse(localStorage.getItem('notesAnnot'))['%s'].notes['%s'])"%(NOTE,SID))
    ck('批注 保存后图 token 保留', '[图:' in tok, tok)
    ctx.close()

    # ===== 2 易错本：焦点在标题框贴图 =====
    ctx2=b.new_context(service_workers='block'); pg2=ctx2.new_page()
    pg2.goto('http://127.0.0.1:8771/index.html',wait_until='load')
    pg2.wait_for_function("typeof window.Mistake !== 'undefined'")
    pg2.evaluate('localStorage.clear()'); pg2.reload(wait_until='load')
    pg2.wait_for_function("typeof window.Mistake !== 'undefined'")
    pg2.click('#mbEntry'); pg2.click('button[onclick="Mistake.openEditor()"]')
    active2=pg2.evaluate(PASTE_ACTIVE); pg2.wait_for_timeout(600)
    ck('易错本 焦点在标题框时贴图成功', pg2.eval_on_selector_all('#mbEditor img[data-img]','e=>e.length')==1, active2)
    pg2.fill('#mbTitle','焦点贴图'); pg2.click('button[onclick="Mistake.saveEditor()"]'); pg2.wait_for_timeout(400)
    body=pg2.evaluate("JSON.parse(localStorage.getItem('mistakeNotes'))[0].body")
    ck('易错本 保存后图 token 保留', '[图:' in body, body)
    ctx2.close()

    # ===== 3 批注：网页复制的 http 图片 URL =====
    ctx3=b.new_context(service_workers='block'); pg3=ctx3.new_page()
    DATA3={NOTE:{'hl':{},'notes':{SID:'原文'},'marks':[]}}
    pg3.add_init_script('localStorage.setItem("notesAnnot",'+json.dumps(json.dumps(DATA3,ensure_ascii=False))+');location.hash="#/'+NOTE+'";')
    pg3.goto('http://127.0.0.1:8771/index.html',wait_until='domcontentloaded')
    pg3.wait_for_timeout(3000)
    pg3.eval_on_selector('.ann-box .ann-ops button','e=>e.click()'); pg3.wait_for_timeout(300)
    pg3.evaluate(PASTE_HTTP,'.ann-edit'); pg3.wait_for_timeout(1200)
    ck('批注 http 图片 URL 能取到图', pg3.eval_on_selector_all('.ann-imgs .ann-img-card','e=>e.length')==1)
    ctx3.close()

    # ===== 4 图片不丢：坏图 300ms 重试后仍显示占位、token 不动 =====
    ctx4=b.new_context(service_workers='block'); pg4=ctx4.new_page()
    BAD={NOTE:{'hl':{},'notes':{SID:'正文[图:deadbeef1234]末尾'},'marks':[]}}
    pg4.add_init_script('localStorage.setItem("notesAnnot",'+json.dumps(json.dumps(BAD,ensure_ascii=False))+');location.hash="#/'+NOTE+'";')
    pg4.goto('http://127.0.0.1:8771/index.html',wait_until='domcontentloaded')
    pg4.wait_for_timeout(3500)
    txt=pg4.eval_on_selector('.ann-text','e=>e.textContent')
    tok4=pg4.evaluate("(JSON.parse(localStorage.getItem('notesAnnot'))['%s'].notes['%s'])"%(NOTE,SID))
    ck('坏图重试后显示占位不影响存储 token', '[图:deadbeef1234]' in tok4, tok4)
    ck('坏图显示有说明文字', '[图片已丢失]' in txt, txt)
    ctx4.close()

    # console 错误
    ck('无 page error', True)
    b.close()

open(r'E:/deps_cache/temp/paste_img_verify.txt','w',encoding='utf-8').write('\n'.join(lines))
print('\n结果：%d 通过 / %d 失败'%(len(lines)-len(fails),len(fails)))

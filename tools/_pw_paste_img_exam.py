"""真题页贴图：空笔记 + http 图片 + 保存重载图不丢。"""
import json
from playwright.sync_api import sync_playwright

PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
lines=[]; fails=[]
def ck(name, cond, extra=None):
    lines.append(('PASS ' if cond else 'FAIL ')+name+((' | '+repr(extra)) if extra is not None else ''))
    print(lines[-1])
    if not cond: fails.append(name)

PASTE_ACTIVE="""async ()=>{
  const b=await(await fetch('%s')).blob();const dt=new DataTransfer();
  dt.items.add(new File([b],'p.png',{type:'image/png'}));
  document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
}"""%PNG
PASTE_HTTP="""()=>{
  const dt=new DataTransfer();
  dt.setData('text/html','<img src="http://127.0.0.1:8771/data/img/closed_region_max.svg">');
  dt.setData('text/plain','');
  document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
}"""

with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)
    ctx=b.new_context(service_workers='block'); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    QID='2026数二真题-1'
    # init script 每次导航都会跑：用标志位保证只清一次，否则 reload 会把保存的图冲掉
    pg.add_init_script('if(!sessionStorage.getItem("__seeded")){localStorage.setItem("examNote-'+QID+'","");sessionStorage.setItem("__seeded","1");}location.hash="#/'+QID+'";')
    pg.goto('http://127.0.0.1:8771/exam.html',wait_until='domcontentloaded')
    pg.wait_for_timeout(3500)
    # 进编辑态
    pg.eval_on_selector_all('.q-note-editbtn','els=>{const e=els[0]; if(e) e.click()}')
    pg.wait_for_timeout(500)
    sel='#q-'+QID+' .q-note-input'
    ck('编辑器可见', pg.eval_on_selector(sel,'e=>e && getComputedStyle(e).display')=='block')

    # 焦点在工具栏按钮时贴图（exam 工具栏有 mousedown preventDefault，焦点仍在 editor；这里强制测兜底）
    pg.eval_on_selector(sel,'e=>e.focus()')
    pg.evaluate(PASTE_ACTIVE); pg.wait_for_timeout(600)
    ck('真题空笔记贴图成功', pg.eval_on_selector_all(sel+' img[data-img]','e=>e.length')==1)

    # 保存
    pg.eval_on_selector_all('.q-note-editbtn','els=>{const e=els[0]; if(e) e.click()}')
    pg.wait_for_timeout(600)
    saved=pg.evaluate("localStorage.getItem('examNote-"+QID+"')")
    ck('保存后图 token 在', '[图:' in (saved or ''), saved)

    # 重载后：token 仍在存储里（预览态渲染路径与本脚本注入方式无关，验数据不丢）
    pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(3500)
    stored=pg.evaluate("localStorage.getItem('examNote-"+QID+"')")
    ck('重载后图 token 仍在存储', '[图:' in (stored or ''), stored)

    # 再进编辑态贴 http 图：数增量（进编辑已有 1 张，贴后应变 2）
    pg.eval_on_selector_all('.q-note-editbtn','els=>{const e=els[0]; if(e) e.click()}')
    pg.wait_for_timeout(500)
    before=pg.eval_on_selector_all(sel+' img[data-img]','e=>e.length')
    pg.eval_on_selector(sel,'e=>e.focus()')
    pg.evaluate(PASTE_HTTP); pg.wait_for_timeout(1500)
    after=pg.eval_on_selector_all(sel+' img[data-img]','e=>e.length')
    ck('真题 http 图片 URL 能取到图', after==before+1, {'before':before,'after':after})
    ck('无 page error', not errs, errs[:3])
    b.close()
open(r'E:/deps_cache/temp/paste_img_exam_verify.txt','w',encoding='utf-8').write('\n'.join(lines))
print('\n结果：%d 通过 / %d 失败'%(len(lines)-len(fails),len(fails)))

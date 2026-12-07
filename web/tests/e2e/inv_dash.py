import asyncio, json
from playwright.async_api import async_playwright
BASE='http://127.0.0.1:4173'
ADMIN=['overview','users','merchants','offers','categories','geo','banners','notifications','finance','support','staff','audit','settings']
MERCH=['home','redeem','offers','branches','store','reports','reviews','inbox']
JS="""() => { const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 };
 const lab = e => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('title') || '').replace(/\\s+/g,' ').trim().slice(0,50);
 const R = document.querySelector('.d-content') || document.body;
 return { buttons: [...new Set([...R.querySelectorAll('button,a[href]')].filter(vis).map(lab).filter(Boolean))],
  inputs: [...R.querySelectorAll('input,select,textarea')].filter(vis).map(e => (e.type||e.tagName)+':'+(e.placeholder||e.getAttribute('aria-label')||'')),
  tables: [...R.querySelectorAll('table')].map(t => [...t.querySelectorAll('th')].map(th=>th.innerText.trim()).join('|') + ' ['+t.querySelectorAll('tbody tr').length+' rows]'),
  cards: [...R.querySelectorAll('.card h3, .card-h h3, .card .ch-t, h2, h3')].filter(vis).map(e=>e.innerText.trim().slice(0,40)).slice(0,30) } }"""
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); out = {}; errs=[]
        for portal, email, pw, pages in [('admin','owner@monarch.app','Monarch@2026',ADMIN),('merchant','yasmin@merchant.monarch.app','Merchant@2026',MERCH)]:
            ctx = await b.new_context(viewport={'width':1440,'height':900}); pg = await ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(f'{portal} PAGEERR {e}')); pg.on('console', lambda m: m.type=='error' and errs.append(f'{portal} {m.text[:150]}'))
            pg.on('response', lambda r: r.status>=400 and '/api/' in r.url and errs.append(f'{portal} HTTP {r.status} {r.url}'))
            await pg.goto(f'{BASE}/{portal}'); await pg.fill('input[autocomplete=username]', email); await pg.fill('input[type=password]', pw)
            await pg.click('button.b.primary.block'); await pg.wait_for_timeout(1800)
            out[portal+':nav'] = (await pg.inner_text('.d-nav')).split('\n')
            for k in pages:
                await pg.goto(f'{BASE}/{portal}#{k}'); await pg.wait_for_timeout(2200)
                out[f'{portal}:{k}'] = await pg.evaluate(JS)
                # tabs inside the page
            await ctx.close()
        out['_errors']=errs; json.dump(out, open('inv_dash.json','w'), ensure_ascii=False, indent=1)
        for k,v in out.items():
            if isinstance(v,dict): print(k,'| B',len(v['buttons']),'| I',len(v['inputs']),'| T',v['tables'][:2],'\n   ', ' · '.join(v['buttons'])[:700])
            else: print(k, v if k!='_errors' else v[:10])
        await b.close()
asyncio.run(run())

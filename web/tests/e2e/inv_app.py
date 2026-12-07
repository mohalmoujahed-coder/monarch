# Inventory crawl of the customer app: every screen → buttons / inputs / errors, plus key flows. Usage: inv_app.py <url> <out.json>
import asyncio, sys, json
from playwright.async_api import async_playwright
URL, OUT = sys.argv[1], sys.argv[2]
JS = """() => { const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 };
 const lab = e => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('title') || '').replace(/\\s+/g,' ').trim().slice(0,60);
 const root = [...document.querySelectorAll('.layer')].pop() || document.querySelector('.screen');
 const sheet = [...document.querySelectorAll('.sheet')].pop(); const R = sheet && vis(sheet) ? sheet : root;
 return { buttons: [...new Set([...R.querySelectorAll('button,[role=button],a[href]')].filter(vis).map(lab).filter(Boolean))],
  inputs: [...R.querySelectorAll('input,select,textarea')].filter(vis).map(e => (e.type||e.tagName)+':'+(e.placeholder||e.name||e.getAttribute('aria-label')||'')),
  headings: [...R.querySelectorAll('h1,h2,h3')].filter(vis).map(e=>e.innerText.trim().slice(0,50)).slice(0,25) } }"""
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(viewport={'width':1440,'height':950}); pg = await ctx.new_page()
        errs = []; reqs = []
        pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)[:200])); pg.on('console', lambda m: m.type=='error' and errs.append('CONSOLE '+m.text[:200]))
        pg.on('request', lambda r: '/api/' in r.url and reqs.append(r.method+' '+r.url.split('/api')[1].split('?')[0]))
        await pg.goto(URL); await pg.wait_for_timeout(3600)
        inv = {}
        async def tap(el, name=''):
            try: await el.click(timeout=4000); return True
            except Exception as e: inv.setdefault('_click_fail',[]).append(name+' '+str(e).split('\n')[0][:90]); return False
        sp = await pg.query_selector('.splash')
        if sp: await tap(sp,'splash'); await pg.wait_for_timeout(1200)
        async def tabn(i):
            for _ in range(5):
                its = await pg.query_selector_all('.bn-item')
                if len(its) > i:
                    try:
                        if await its[i].is_visible(): await its[i].click(timeout=3000); return
                    except Exception: pass
                await pg.keyboard.press('Escape'); await back(); await pg.wait_for_timeout(400)
        async def snap(name): await pg.wait_for_timeout(900); inv[name] = await pg.evaluate(JS)
        async def back():
            for sel in ['.layer [aria-label=back]','.layer .back','.layer button.ib']:
                el = await pg.query_selector(sel)
                if el:
                    try: await el.click(timeout=1500); await pg.wait_for_timeout(700); return
                    except: pass
        tabs = await pg.query_selector_all('.bn-item'); names = ['home','discover','categories','favorites','account']
        for i, n in enumerate(names):
            await tabn(i); await snap('tab:'+n)
        # sections from categories tab
        await tabn(2); await pg.wait_for_timeout(800)
        tiles = await pg.query_selector_all('.screen .tab-layer button')
        labels = [ (await t.inner_text()).strip()[:30] for t in tiles ]
        inv['categories:tiles'] = labels
        # open each main section via home "see-all"/section buttons by text
        for key, txt in [('restaurants','المطاعم'),('cafes','الكافيهات'),('products','المنتجات'),('tourism','السياحة')]:
            await tabn(2); await pg.wait_for_timeout(700)
            el = await pg.query_selector(f'.tab-layer button:has-text("{txt}")')
            if el:
                await tap(el,key); await snap('section:'+key)
                top = await pg.evaluate_handle("()=>[...document.querySelectorAll('.layer')].pop()")
                card = await top.query_selector('.r-card, .cafe-feature, .cafe-mini, .o-card, .row-card, .x-card, .vo-card, [class*=t-card], [class*=pl-card]')
                if card:
                    await card.click(timeout=4000); await snap('detail:'+key)
                    top = await pg.evaluate_handle("()=>[...document.querySelectorAll('.layer')].pop()")
                    cta = await top.query_selector('.cta-btn, .pl-btn')
                    if cta:
                        try: await cta.click(timeout=4000); await snap('claim:'+key)
                        except Exception as e: inv['claim:'+key] = 'CLICK FAILED '+str(e)[:80]
                        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
            await tabn(0) if not await pg.query_selector('.layer') else None
            # close layers
            for _ in range(4): await back()
        # notifications + location from home
        await pg.goto(URL); await pg.wait_for_timeout(3600)
        sp = await pg.query_selector('.splash')
        if sp: await tap(sp,'splash'); await pg.wait_for_timeout(1000)
        lb = await pg.query_selector('.loc-btn')
        if lb and await tap(lb,'loc'): await snap('sheet:location'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
        nb = await pg.query_selector('[aria-label*=otif], [aria-label*=إشعار]')
        if nb and await tap(nb,'notif'): await snap('sheet:notifications')
        # account menu items
        await pg.goto(URL); await pg.wait_for_timeout(3600)
        sp = await pg.query_selector('.splash')
        if sp: await tap(sp,'splash'); await pg.wait_for_timeout(1000)
        await tabn(4); await pg.wait_for_timeout(900)
        items = await pg.query_selector_all('.menu-item'); inv['account:menu'] = [ (await i.inner_text()).replace('\n',' ')[:50] for i in items ]
        for i in range(len(items)):
            its = await pg.query_selector_all('.menu-item')
            if i >= len(its): break
            t = (await its[i].inner_text()).split('\n')[0][:30]
            try: await its[i].click(timeout=2000)
            except: continue
            await snap('account:'+t); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(600)
            for _ in range(2): await back()
            await tabn(4); await pg.wait_for_timeout(600)
        inv['_errors'] = errs; inv['_api'] = sorted(set(reqs))
        json.dump(inv, open(OUT,'w'), ensure_ascii=False, indent=1)
        print('screens', len([k for k in inv if not k.startswith('_')]), 'errors', len(errs), 'api', inv['_api'])
        await b.close()
asyncio.run(run())

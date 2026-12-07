import asyncio, os
from playwright.async_api import async_playwright
D='/tmp/dbg-dist'
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(e.stack[:900] if hasattr(e,'stack') and e.stack else str(e)))
        async def h(route):
            u = route.request.url.split('4174')[1].split('?')[0]
            if u == '/' : return await route.fulfill(path=D+'/index.html', content_type='text/html')
            if u.startswith('/assets/') and os.path.exists(D+u): return await route.fulfill(path=D+u)
            await route.continue_()
        await pg.route('**/*', h)
        await pg.set_viewport_size({'width':430,'height':930})
        await pg.goto('http://127.0.0.1:4174/'); await pg.wait_for_timeout(4000)
        sp = await pg.query_selector('.splash')
        if sp: await sp.click(); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/home/user/qa/prod-home.png')
        log=[]
        for i in range(5):
            its = await pg.query_selector_all('.bn-item')
            try: await its[i].click(timeout=3000); await pg.wait_for_timeout(900); log.append('tab%d ok'%i)
            except Exception as e: log.append('tab%d FAIL'%i)
        for txt in ['المطاعم','الكافيهات','المنتجات','السياحة']:
            its = await pg.query_selector_all('.bn-item')
            if len(its)<3: print('NO NAV', errs[:2]); break
            await its[2].click(); await pg.wait_for_timeout(700)
            el = await pg.query_selector(f'.tab-layer button:has-text("{txt}")')
            if el:
                try: await el.click(timeout=3000); await pg.wait_for_timeout(1200); log.append(txt+' ok'); await pg.screenshot(path='/home/user/qa/prod-'+str(len(log))+'.png')
                except Exception as e: log.append(txt+' clickfail')
            await pg.keyboard.press('Escape')
            for _ in range(3):
                bk = await pg.query_selector('.layer [aria-label=back], .layer .back')
                if bk:
                    try: await bk.click(timeout=1500); await pg.wait_for_timeout(600)
                    except: pass
        print(log)
        print('\n---\n'.join(errs[:2])); await b.close()
asyncio.run(run())

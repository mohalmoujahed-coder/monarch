import asyncio, json
from playwright.async_api import async_playwright
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await (await b.new_context(viewport={'width':430,'height':930})).new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: m.type=='error' and errs.append(m.text[:200]))
        await pg.goto('http://127.0.0.1:4174/'); await pg.wait_for_timeout(3500)
        sp = await pg.query_selector('.splash')
        if sp: await sp.click(); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/home/user/qa/prod-home.png')
        res = {}
        for i,n in enumerate(['home','discover','categories','favorites','account']):
            its = await pg.query_selector_all('.bn-item')
            try: await its[i].click(timeout=3000); await pg.wait_for_timeout(900); res[n]='ok'
            except Exception as e: res[n]=str(e)[:60]
        a = await (await b.new_context()).new_page(); await a.goto('http://127.0.0.1:4174/admin'); await a.wait_for_timeout(1500)
        await a.fill('input[autocomplete="username"]','owner@monarch.app'); await a.fill('input[autocomplete="current-password"]','Monarch@2026'); await a.keyboard.press('Enter'); await a.wait_for_timeout(2000)
        demo_login = await a.locator('text=/الرئيسية|Overview|نظرة/').count()
        await a.fill('input[autocomplete="username"]','test.owner@example.org'); await a.fill('input[autocomplete="current-password"]','Test-Only-Pass-9182'); await a.keyboard.press('Enter'); await a.wait_for_timeout(3000)
        await a.screenshot(path='/home/user/qa/prod-admin.png')
        print(json.dumps({'tabs':res,'errors':errs,'demo_owner_login_rejected': demo_login==0}, ensure_ascii=False)); await b.close()
asyncio.run(run())

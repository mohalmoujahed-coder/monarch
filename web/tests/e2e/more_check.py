import asyncio, json
from playwright.async_api import async_playwright
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await (await b.new_context(viewport={'width':1300,'height':900})).new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: m.type=='error' and errs.append(m.text[:200]))
        await pg.goto('http://127.0.0.1:4173/merchant'); await pg.wait_for_timeout(2000)
        await pg.fill('input[autocomplete="username"]','yasmin@merchant.monarch.app'); await pg.fill('input[autocomplete="current-password"]','Merchant@2026'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
        await pg.locator('text=/استخدام كوبون/').first.click(); await pg.wait_for_timeout(1500)
        await pg.locator('button:has-text("الكل")').last.click(); await pg.wait_for_timeout(2000)
        n = lambda: pg.locator('.redeem-box').locator('..').count()
        before = await pg.locator('text=/المعروض/').inner_text()
        await pg.locator('text=عرض المزيد').click(); await pg.wait_for_timeout(2000)
        after = await pg.locator('text=/المعروض/').inner_text()
        print(json.dumps({'before': before, 'after': after, 'errors': errs}, ensure_ascii=False)); await b.close()
asyncio.run(run())

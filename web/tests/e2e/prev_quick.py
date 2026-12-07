import asyncio, json
from playwright.async_api import async_playwright
async def one(b, f, u, pw, nav):
    pg = await b.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
    await pg.goto('file:///home/user/monarch/'+f); await pg.wait_for_timeout(6000)
    await pg.fill('input[autocomplete="username"]',u); await pg.fill('input[autocomplete="current-password"]',pw); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(6000)
    ok = await pg.locator(f'text=/{nav}/').count()
    return {'file':f,'logged_in_nav_found':ok>0,'errors':errs}
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        print(json.dumps([await one(b,'MONARCH-Admin.html','owner@monarch.app','Monarch@2026','المالية'), await one(b,'MONARCH-Merchant.html','yasmin@merchant.monarch.app','Merchant@2026','استخدام الكوبونات')], ensure_ascii=False)); await b.close()
asyncio.run(run())

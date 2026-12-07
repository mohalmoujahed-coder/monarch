# Merchant camera scan → server lookup, using Chromium's fake camera fed with the customer's QR screenshot.
import asyncio, json
from playwright.async_api import async_playwright
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture=/home/user/qa/fakecam.y4m'])
        ctx = await b.new_context(viewport={'width':1300,'height':900}); await ctx.grant_permissions(['camera'], origin='http://127.0.0.1:4173')
        pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: m.type=='error' and errs.append(m.text[:200]))
        await pg.goto('http://127.0.0.1:4173/merchant'); await pg.wait_for_timeout(2000)
        await pg.fill('input[autocomplete="username"]','noir@merchant.monarch.app'); await pg.fill('input[autocomplete="current-password"]','Merchant@2026')
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
        await pg.locator('text=/استخدام كوبون/').first.click(); await pg.wait_for_timeout(2000)
        await pg.locator('text=مسح QR بالكاميرا').click(); await pg.wait_for_timeout(5000)
        code = await pg.input_value('.code-in'); card = await pg.locator('.coupon-card').count()
        more = await pg.locator('text=عرض المزيد').count(); showing = await pg.locator('text=/المعروض/').count()
        await pg.screenshot(path='/home/user/qa/scan-result.png')
        print(json.dumps({'code_in_field': code, 'claim_card': card, 'load_more_btn': more, 'showing_label': showing, 'errors': errs}, ensure_ascii=False))
        await b.close()
asyncio.run(run())

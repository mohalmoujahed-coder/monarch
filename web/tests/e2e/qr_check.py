# Opens an offer in the customer app, gets a coupon, screenshots the QR and stores the visible code. Usage: qr_check.py <url> <prefix>
import asyncio, sys, json
from playwright.async_api import async_playwright
URL, PFX = sys.argv[1], sys.argv[2]
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await (await b.new_context(viewport={'width':430,'height':930}, device_scale_factor=2)).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_timeout(int(sys.argv[3]) if len(sys.argv)>3 else 3600)
        sp = await pg.query_selector('.splash')
        if sp: await sp.click(); await pg.wait_for_timeout(1200)
        its = await pg.query_selector_all('.bn-item'); await its[2].click(); await pg.wait_for_timeout(900)
        await (await pg.query_selector('.tab-layer button:has-text("المطاعم")')).click(); await pg.wait_for_timeout(1500)
        top = await pg.evaluate_handle("()=>[...document.querySelectorAll('.layer')].pop()")
        card = await top.query_selector('.r-card, .o-card, .row-card, .x-card'); await card.click(); await pg.wait_for_timeout(1500)
        top = await pg.evaluate_handle("()=>[...document.querySelectorAll('.layer')].pop()")
        await pg.screenshot(path=f'/home/user/qa/{PFX}-detail.png')
        cta = await top.query_selector('.cta-btn')
        if not cta:
            await pg.locator('.layer').last.locator('text=/خصم/').first.click(); await pg.wait_for_timeout(1500)
            cta = await (await pg.evaluate_handle("()=>[...document.querySelectorAll('.layer')].pop()")).query_selector('.cta-btn')
        await cta.click(); await pg.wait_for_timeout(3500)
        qr = await pg.query_selector('.ticket-qr svg')
        await qr.screenshot(path=f'/home/user/qa/{PFX}-qr.png')
        await pg.screenshot(path=f'/home/user/qa/{PFX}-ticket.png')
        txt = await pg.evaluate("()=>{const m=document.body.innerText.match(/MON-[A-Z0-9]{4}-[A-Z0-9]{4}/);return m&&m[0]}")
        print(json.dumps({'code': txt, 'errors': errs}, ensure_ascii=False))
        await b.close()
asyncio.run(run())

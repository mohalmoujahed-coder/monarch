"""Browser e2e for the customer web app on Laravel: OTP sign-up (dev driver exposes the code) and the review-eligibility message.
Usage: python3 tests/e2e/customer_web.py [BASE]   (mutates the DEV database: creates one customer)"""
import asyncio, random, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
ok_n = fail_n = 0
def ok(c, name, info=''):
    global ok_n, fail_n
    ok_n += bool(c); fail_n += (not c)
    print(('  ✔ ' if c else '  ✘ ') + name + ('' if c else f'  {info}'))

async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 400, 'height': 860}); pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/'); await pg.wait_for_timeout(4500)
        # ── account tab → create account with OTP ──
        await pg.locator('.bn button, nav button').filter(has_text='حسابي').last.click(); await pg.wait_for_timeout(1500)
        await pg.locator('text=إعدادات الحساب').last.click(); await pg.wait_for_timeout(1500)
        layer = pg.locator('.acct').last
        phone = '+9639' + str(random.randint(10000000, 99999999))
        await layer.locator('input[autocomplete=name]').fill('عميل اختبار')
        await layer.locator('input[autocomplete=tel]').fill(phone)
        await layer.locator('input[type=email]').fill(f'web{random.randint(1000,99999)}@test.sy')
        await layer.locator('input[type=password]').fill('Customer#2026')
        save = layer.locator('button.btn-primary')
        ok(await save.is_disabled(), 'save is disabled until a code was sent and typed')
        await layer.locator('button', has_text='إرسال الرمز').click(); await pg.wait_for_timeout(1500)
        dev = (await layer.locator('small:has-text("DEV:")').text_content() or '').replace('DEV:', '').strip()
        ok(len(dev) == 6 and dev.isdigit(), 'OTP requested; dev driver shows the code', dev)
        ok(await layer.locator('.m-msg.ok').count() == 1, '"code sent" confirmation shown')
        await layer.locator('input[autocomplete=one-time-code]').fill('000000' if dev != '000000' else '111111')
        await save.click(); await pg.wait_for_timeout(1500)
        ok(await layer.locator('.m-msg.bad').count() == 1, 'wrong code → error message', await layer.inner_text())
        await layer.locator('input[autocomplete=one-time-code]').fill(dev)
        await save.click(); await pg.wait_for_timeout(2500)
        await pg.screenshot(path='qa/customer-web-otp.png')
        st = await pg.evaluate("async () => { const r = await fetch('/api/public/me', {headers: {authorization: 'Bearer ' + localStorage.getItem('monarch-token')}}); return r.json() }")
        u = (st or {}).get('user') or {}
        ok(u.get('phone', '').replace(' ', '').endswith(phone[-8:]) and u.get('name') == 'عميل اختبار', 'account created; the browser session is the new registered customer', u)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(800)
        if await pg.locator('.sheet, [role=dialog]').count(): await pg.mouse.click(200, 40); await pg.wait_for_timeout(800)
        # ── review on a place where this new customer never redeemed → eligibility message ──
        await pg.locator('.bn button, nav button').filter(has_text='التصنيفات').last.click(); await pg.wait_for_timeout(1500)
        await pg.locator('text=السياحة والترفيه').first.click(); await pg.wait_for_timeout(2500)
        clicked = False
        for sel in ['.layer >> .pl-card', '.layer >> .t-card', '.layer >> [class*=card]']:
            loc = pg.locator(sel)
            if await loc.count():
                await loc.first.click(); clicked = True; break
        await pg.wait_for_timeout(2500)
        wr = pg.locator('button', has_text='اكتب تقييمك')
        if clicked and await wr.count():
            await wr.last.scroll_into_view_if_needed(); await wr.last.click(); await pg.wait_for_timeout(1200)
            await pg.screenshot(path='qa/customer-web-review-sheet.png')
            ta = pg.locator('textarea.m-field:visible').last
            await ta.fill('تجربة رائعة')
            await ta.locator('xpath=following::button[contains(@class,"btn-primary")][1]').click(timeout=8000); await pg.wait_for_timeout(1800)
            msg = await pg.locator('.m-msg.bad').last.text_content() if await pg.locator('.m-msg.bad').count() else ''
            ok('بعد استخدام' in (msg or ''), 'review without a redeemed coupon → clear eligibility message', msg)
            await pg.screenshot(path='qa/customer-web-review.png')
        else:
            ok(False, 'reach a tourism place with the review button', f'clicked={clicked}')
            await pg.screenshot(path='qa/customer-web-review-nav.png')
        ok(not errs, 'no JavaScript errors', errs)
        await b.close()
        print(f'\n{ok_n} passed, {fail_n} failed'); sys.exit(1 if fail_n else 0)
asyncio.run(run())

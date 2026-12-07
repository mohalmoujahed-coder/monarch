"""Browser end-to-end test of the web panels served by Laravel (Playwright/Chromium).
Visits every admin + merchant page (original + Phase 4), fails on JS errors or API 5xx, and performs real actions
through the UI (expense, content page, employee). Usage: python3 tests/e2e/dashboards.py http://127.0.0.1:8000"""
import asyncio, sys, random
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000'
ADMIN = ['overview','users','merchants','documents','offers','coupons','categories','geo','banners','notifications','pages','finance','expenses','support','staff','audit','settings']
MERCH = ['home','redeem','offers','branches','store','team','documents','reports','reviews','inbox']
ok_n = fail_n = 0
def ok(c, m, extra=''):
    global ok_n, fail_n
    if c: ok_n += 1; print('  ✔', m)
    else: fail_n += 1; print('  ✘', m, extra)

async def login(pg, portal, email, pw):
    await pg.goto(f'{BASE}/{portal}'); await pg.wait_for_selector('input[autocomplete=username]')
    await pg.fill('input[autocomplete=username]', email); await pg.fill('input[type=password]', pw)
    await pg.click('button.b.primary.block'); await pg.wait_for_selector('.d-nav', timeout=15000)

async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        def watch(pg, tag):
            pg.on('pageerror', lambda e: errs.append(f'{tag} PAGEERR {e}'))
            pg.on('response', lambda r: r.status >= 500 and '/api/' in r.url and errs.append(f'{tag} HTTP {r.status} {r.url}'))
        # ── admin ──
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}); pg = await ctx.new_page(); watch(pg, 'admin')
        await login(pg, 'admin', 'owner@monarch.app', 'Monarch@2026')
        nav = await pg.inner_text('.d-nav')
        for label in ['الكوبونات', 'وثائق التجار', 'المصاريف وصافي الربح', 'صفحات المحتوى']: ok(label in nav, f'admin nav shows «{label}»')
        for k in ADMIN:
            n0 = len(errs); await pg.goto(f'{BASE}/admin#{k}'); await pg.wait_for_timeout(1600)
            txt = await pg.inner_text('.d-content')
            ok(len(errs) == n0 and len(txt.strip()) > 20, f'admin page «{k}» renders without errors', errs[n0:])
        # expense through the UI
        await pg.goto(f'{BASE}/admin#expenses'); await pg.wait_for_timeout(1500)
        await pg.click('button.b.primary:has-text("مصروف جديد")'); await pg.wait_for_selector('.modal, [role=dialog]')
        await pg.fill('input[inputmode=numeric]', '125000')
        await pg.locator('.modal-actions button.b.primary').click(); await pg.wait_for_timeout(1500)
        await pg.locator('.d-content button:has-text("المصاريف")').first.click(); await pg.wait_for_timeout(1200)
        ok('125,000' in await pg.inner_text('.d-content'), 'admin records an expense from the UI and sees it listed')
        # delete uses the in-app confirm modal (not the browser's native confirm); cancel keeps the row
        dialogs = []; pg.on('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
        row = pg.locator('.d-content table tbody tr', has_text='125,000').first
        await row.locator('button').last.click(); await pg.wait_for_timeout(800)
        modal = pg.locator('.modal').filter(has_text='حذف هذا المصروف')
        ok(await modal.count() == 1 and not dialogs, 'expense delete asks through the in-app confirm modal', dialogs)
        await modal.locator('button', has_text='إلغاء').click(); await pg.wait_for_timeout(800)
        ok('125,000' in await pg.inner_text('.d-content'), 'cancelling the confirm keeps the expense')
        # staff role presets (served by the API) fill the permission boxes
        await pg.goto(f'{BASE}/admin#staff'); await pg.wait_for_timeout(1500)
        await pg.locator('.d-content tr', has_text='ops@monarch.app').locator('button', has_text='الصلاحيات').click(); await pg.wait_for_timeout(800)
        await pg.locator('.modal button[data-preset=finance]').click(); await pg.wait_for_timeout(400)
        checked = await pg.locator('.modal input[type=checkbox]:checked').count()
        ok(checked == 4, f'staff preset «finance» ticks exactly its 4 permissions ({checked})')
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
        # content page publish
        await pg.goto(f'{BASE}/admin#pages'); await pg.wait_for_timeout(1500)
        await pg.locator('textarea').first.fill('شروط استخدام MONARCH — نسخة الاختبار ' + str(random.randint(100, 999)))
        await pg.click('button.b.primary:has-text("نشر")'); await pg.wait_for_timeout(1200)
        ok('آخر تحديث' in await pg.inner_text('.d-content'), 'admin publishes the terms page from the UI')
        # coupons page search
        await pg.goto(f'{BASE}/admin#coupons'); await pg.wait_for_timeout(1500)
        rows = await pg.locator('table tbody tr').count()
        ok(rows > 0, f'coupons table lists real coupons ({rows} rows)')
        await ctx.close()
        # ── merchant owner ──
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}); pg = await ctx.new_page(); watch(pg, 'merchant')
        await login(pg, 'merchant', 'yasmin@merchant.monarch.app', 'Merchant@2026')
        nav = await pg.inner_text('.d-nav')
        ok('الموظفون والصلاحيات' in nav and 'الوثائق' in nav, 'merchant owner nav shows Employees and Documents')
        for k in MERCH:
            n0 = len(errs); await pg.goto(f'{BASE}/merchant#{k}'); await pg.wait_for_timeout(1500)
            txt = await pg.inner_text('.d-content')
            ok(len(errs) == n0 and len(txt.strip()) > 20, f'merchant page «{k}» renders without errors', errs[n0:])
        # offer form shows multi-branch chips
        await pg.goto(f'{BASE}/merchant#offers'); await pg.wait_for_timeout(1500)
        await pg.click('button.b.primary:has-text("عرض جديد")'); await pg.wait_for_timeout(700)
        ok(await pg.locator('.chip-d').count() >= 1, 'offer form lets the merchant pick several branches')
        await pg.keyboard.press('Escape')
        # create an employee through the UI
        email = f'cashier{random.randint(10000, 99999)}@test.sy'
        await pg.goto(f'{BASE}/merchant#team'); await pg.wait_for_timeout(1500)
        await pg.click('button.b.primary:has-text("موظف جديد")'); await pg.wait_for_timeout(600)
        m = pg.locator('.modal').last
        ins = m.locator('input')
        await ins.nth(0).fill('كاشير الاختبار'); await ins.nth(1).fill(email); await ins.nth(3).fill('Cashier#2026')
        await m.locator('.modal-actions button.b.primary').click(); await pg.wait_for_timeout(1500)
        ok(email in await pg.inner_text('.d-content'), 'merchant owner adds an employee from the UI')
        await ctx.close()
        # ── employee: restricted navigation ──
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}); pg = await ctx.new_page(); watch(pg, 'employee')
        await login(pg, 'merchant', email, 'Cashier#2026')
        nav = await pg.inner_text('.d-nav')
        ok('استخدام الكوبونات' in nav and 'العروض' not in nav and 'الموظفون' not in nav and 'الوثائق' not in nav, 'employee sees only the areas allowed by their permissions', nav.replace('\n', ' | '))
        await ctx.close()
        # ── customer web app loads against Laravel ──
        ctx = await b.new_context(viewport={'width': 400, 'height': 860}); pg = await ctx.new_page(); watch(pg, 'customer')
        n0 = len(errs); await pg.goto(BASE + '/'); await pg.wait_for_timeout(4500)
        ok(len(errs) == n0 and await pg.locator('text=خصم').count() > 0, 'customer web app loads the live catalogue from Laravel', errs[n0:])
        await ctx.close(); await b.close()
        print(f'\n{ok_n} passed, {fail_n} failed'); sys.exit(1 if fail_n else 0)
asyncio.run(run())

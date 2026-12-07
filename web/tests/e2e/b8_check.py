import asyncio, json, urllib.request
from playwright.async_api import async_playwright
srv = json.load(urllib.request.urlopen('http://127.0.0.1:4173/api/public/bootstrap'))
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(); await pg.goto('file:///home/user/monarch/MONARCH.html'); await pg.wait_for_timeout(9000)
        off = await pg.evaluate("async()=>{const d=await (await fetch('/api/public/bootstrap')).json(); return {vendors:d.vendors.length, offers:d.offers.length, rest:d.offers.filter(o=>d.vendors.find(v=>v.id===o.v)?.type==='restaurant').length, geo:d.geo.length, noir:d.vendors.find(v=>v.id==='noir')}}")
        s = {'vendors':len(srv['vendors']),'offers':len(srv['offers']),'rest':len([o for o in srv['offers'] if next((v for v in srv['vendors'] if v['id']==o['v']),{}).get('type')=='restaurant']),'geo':len(srv['geo'])}
        print('server ', s); print('offline', {k:v for k,v in off.items() if k!='noir'}, 'noir rating', off['noir']['rating'], off['noir']['reviews'])
        await b.close()
asyncio.run(run())

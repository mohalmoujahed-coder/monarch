"""Post-deployment smoke test for a FRESH production install (empty database + owner from monarch:create-owner).
Runs the whole business chain once: merchant registers → admin approves store → branch → offer → admin approves →
customer claims → merchant scans/redeems → second scan refused → admin sees it → backup.
It CREATES a test merchant 'smoke@zip.test' — delete it afterwards in Admin → Merchants, or run it before launch.
Usage: OWNER_EMAIL=… OWNER_PASSWORD=… python3 tests/smoke/production_smoke.py https://your-domain.com"""
import json, os, sys, urllib.request, urllib.error, time
B=(sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8010').rstrip('/')
OWNER_EMAIL=os.environ.get('OWNER_EMAIL','owner@zip.test'); OWNER_PASSWORD=os.environ.get('OWNER_PASSWORD','Zip-Install#2026!')
ok_n=fail_n=0
def ok(c,m,x=''):
    global ok_n,fail_n
    ok_n+=bool(c); fail_n+=not c; print(('  ✔ ' if c else '  ✘ ')+m+('' if c else f'  {x}'))
def call(path, method='GET', body=None, tok=None, raw=False):
    h={'content-type':'application/json','accept':'application/json'}
    if tok: h['authorization']='Bearer '+tok
    req=urllib.request.Request(B+path, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method)
    try:
        r=urllib.request.urlopen(req); d=r.read(); return r.status, (d if raw else (json.loads(d) if d and d[:1] in b'{[' else d))
    except urllib.error.HTTPError as e:
        d=e.read(); 
        try: return e.code, json.loads(d)
        except Exception: return e.code, d
s,_=call('/up',raw=True); ok(s==200,'/up health')
for p in ['/','/admin','/merchant']: ok(call(p,raw=True)[0]==200, f'{p} serves the built app')
ok(call('/.env',raw=True)[0]==404,'/.env is 404')
s,boot=call('/api/public/bootstrap'); ok(s==200 and len(boot.get('offers',[]))==0,'fresh production catalogue is empty (no demo data)', (s, len(boot.get('offers',[])) if isinstance(boot,dict) else boot))
s,d=call('/api/auth/otp/request','POST',{'phone':'+9639'+str(int(time.time()))[-8:],'purpose':'verify'})
ok(s==502 and d.get('error')=='sms_failed' and 'dev_code' not in d,'production never exposes OTP codes (no SMS gateway configured → 502 sms_failed)', (s,d))
s,d=call('/api/auth/login','POST',{'identifier':OWNER_EMAIL,'password':OWNER_PASSWORD,'portal':'admin'}); owner=d.get('token'); ok(s==200 and owner,'owner (created by monarch:create-owner) signs in', (s,d))
ok(call('/api/auth/login','POST',{'identifier':'owner@monarch.app','password':'Monarch@2026','portal':'admin'})[0]==401,'demo owner account does NOT exist in production')
# geo leaf for the store
geo=call('/api/geo/all')[1]; leaf=next(g for g in geo if g['l']=='locality')
s,d=call('/api/auth/register-merchant','POST',{'type':'restaurant','name_ar':'مطعم التجربة','name_en':'Smoke Test Restaurant','email':'smoke@zip.test','password':'Smoke-Test#2026','phone':'+963944000222','locality_id':leaf['id']})
ok(s in (200,201) and d.get('status')=='pending','merchant self-registration → pending', (s,d))
s,d=call('/api/auth/login','POST',{'identifier':'smoke@zip.test','password':'Smoke-Test#2026','portal':'merchant'}); mt=d.get('token'); ok(s==200,'pending merchant can sign in', (s,d))
ok(call('/api/merchant/offers',tok=mt)[0]==403,'pending store is blocked from offers (403 store_pending)')
ms=call('/api/admin/merchants?q=smoke',tok=owner)[1]; rows=ms.get('rows',ms) if isinstance(ms,dict) else ms
mid=next(m['id'] for m in rows if m.get('email')=='smoke@zip.test' or 'Smoke' in str(m))
s,d=call(f'/api/admin/merchants/{mid}','PATCH',{'status':'active'},tok=owner); ok(s==200,'admin approves the store', (s,d))
s,d=call('/api/merchant/branches','POST',{'name_ar':'الفرع الرئيسي','locality_id':leaf['id'],'address_ar':'شارع التجربة'},tok=mt); ok(s in (200,201),'merchant adds a branch', (s,d)); bid=d.get('id') if isinstance(d,dict) else None
now=int(time.time()*1000)
s,d=call('/api/merchant/offers','POST',{'title_ar':'خصم التجربة 30%','title_en':'Smoke 30% off','old_price':100000,'price':70000,'starts_at':now-60000,'ends_at':now+7*86400000,'max_claims':5,'terms_ar':['صالح مرة واحدة']},tok=mt)
oid=(d.get('id') or d.get('offer',{}).get('id')) if isinstance(d,dict) else None; ok(s in (200,201) and oid,'merchant creates an offer (goes to pending review)', (s,d))
s,d=call(f'/api/admin/offers/{oid}','PATCH',{'status':'active'},tok=owner); ok(s==200,'admin approves the offer', (s,d))
s,boot=call('/api/public/bootstrap'); live=[o for o in boot['offers'] if o.get('oid')==oid]; ok(len(live)==1,'approved offer is live in the customer catalogue', len(boot['offers']))
s,d=call('/api/public/session','POST',{'device':'smokedevice'+str(int(time.time()))}); ct=d['token']
s,d=call('/api/public/claims','POST',{'offer':live[0]['id'] if live else oid},tok=ct); code=d.get('code'); ok(s==200 and code,'customer claims a coupon', (s,d))
s,d=call(f'/api/merchant/claims/{code}',tok=mt); ok(s==200 and d.get('status')=='claimed','merchant scan → coupon found', (s,d))
s,d=call('/api/merchant/redeem','POST',{'code':code,'branch_id':bid},tok=mt); ok(s==200 and d.get('gross')==70000,'merchant redeems: gross 70,000', (s,d))
s,d=call('/api/merchant/redeem','POST',{'code':code,'branch_id':bid},tok=mt); ok(s==409 and d.get('error')=='already_redeemed','second scan refused (409 already_redeemed)', (s,d))
s,d=call(f'/api/public/claims/{code}',tok=ct); ok(d.get('status')=='redeemed','customer sees the coupon as used', d)
s,d=call('/api/admin/claims?q='+str(code),tok=owner); txt=json.dumps(d); ok(code in txt and 'redeemed' in txt,'admin sees the redeemed coupon', txt[:200])
s,d=call('/api/admin/backups','POST',{},tok=owner); ok(s in (200,201),'admin creates a backup', (s,d))
print(f'\n{ok_n} passed, {fail_n} failed'); sys.exit(1 if fail_n else 0)

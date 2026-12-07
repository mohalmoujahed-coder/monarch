#!/usr/bin/env python3
"""API parity check: calls the ORIGINAL Express server and the NEW Laravel server with the same requests
and compares the JSON shape (keys + value types, recursively). Read-only GET requests only.
Usage: python3 compare.py http://127.0.0.1:4173 http://127.0.0.1:8000"""
import json, sys, urllib.request, urllib.parse

OLD, NEW = sys.argv[1], sys.argv[2]
def req(base, path, method='GET', body=None, tok=None):
    r = urllib.request.Request(base + urllib.parse.quote(path, safe='/?=&'), method=method, data=json.dumps(body).encode() if body is not None else None,
                               headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + tok} if tok else {})})
    try:
        with urllib.request.urlopen(r, timeout=60) as f: return f.status, f.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
def login(base, ident, pw, portal):
    s, b = req(base, '/api/auth/login', 'POST', {'identifier': ident, 'password': pw, 'portal': portal}); return json.loads(b)['token']
def typ(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'bool'
    if isinstance(v, (int, float)): return 'num'
    if isinstance(v, str): return 'str'
    if isinstance(v, list): return 'list'
    return 'obj'
def diff(a, b, path, out):
    ta, tb = typ(a), typ(b)
    if ta != tb:
        if 'null' in (ta, tb): return  # value present on one side only (data-dependent)
        out.append(f'{path}: type {ta} → {tb}'); return
    if ta == 'obj':
        for k in a.keys() - b.keys(): out.append(f'{path}.{k}: missing in NEW')
        for k in a.keys() & b.keys(): diff(a[k], b[k], f'{path}.{k}', out)
    if ta == 'list' and a and b: diff(a[0], b[0], path + '[0]', out)

toks = {}
for side, base in (('old', OLD), ('new', NEW)):
    toks[side] = {'admin': login(base, 'owner@monarch.app', 'Monarch@2026', 'admin'), 'merchant': login(base, 'yasmin@merchant.monarch.app', 'Merchant@2026', 'merchant')}
    s, b = req(base, '/api/public/session', 'POST', {'device': 'paritycheck0001', 'lang': 'ar'}); toks[side]['customer'] = json.loads(b)['token']

ADMIN = ['overview', 'overview?period=monthly', 'overview?period=weekly', 'users', 'users/45', 'merchants', 'merchants/1', 'offers', 'offers?status=live', 'offers/1/beneficiaries', 'categories', 'geo', 'geo?parent=2', 'geo/search?q=قدسيا',
         'geo/1/merchants', 'banners', 'finance', 'finance/ledger', 'notifications', 'tickets', 'tickets/1', 'reviews', 'staff', 'audit', 'logins', 'settings']
MERCH = ['me', 'overview', 'overview?period=monthly', 'store', 'branches', 'offers', 'claims', 'claims?status=redeemed&limit=5', 'reports', 'ledger', 'reviews', 'tickets']
PUB = ['bootstrap', 'me', 'notifications', 'reviews/yasmin', 'tickets']
SHARED = ['geo/all', 'catalog/categories']
total = fails = 0
for role, prefix, paths in (('admin', '/api/admin/', ADMIN), ('merchant', '/api/merchant/', MERCH), ('customer', '/api/public/', PUB), ('admin', '/api/', SHARED)):
    for p in paths:
        total += 1
        so, bo = req(OLD, prefix + p, tok=toks['old'][role]); sn, bn = req(NEW, prefix + p, tok=toks['new'][role])
        out = []
        if so != sn: out.append(f'status {so} → {sn}')
        else:
            try: diff(json.loads(bo), json.loads(bn), '$', out)
            except Exception as e: out.append(f'json error {e}')
        if out: fails += 1; print(f'✘ {prefix}{p}'); [print('    ' + x) for x in out[:12]]
        else: print(f'✔ {prefix}{p}')
print(f'\n{total - fails}/{total} endpoints identical in shape')

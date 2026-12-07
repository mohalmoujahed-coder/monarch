B=http://127.0.0.1:4173/api
J='content-type: application/json'
tok(){ curl -s -X POST $B/auth/login -H "$J" -d "{\"identifier\":\"$1\",\"password\":\"$2\",\"portal\":\"$3\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("token",""))'; }
OWN=$(tok owner@monarch.app Monarch@2026 admin); OPS=$(tok ops@monarch.app Admin@2026 admin); YAS=$(tok yasmin@merchant.monarch.app Merchant@2026 merchant); SM=$(tok smash@merchant.monarch.app Merchant@2026 merchant)
st(){ curl -s -o /tmp/r -w "%{http_code}" "$@"; }
echo "1 بدون توكن → admin/overview: $(st $B/admin/overview)"
echo "2 تاجر → admin/overview: $(st -H "authorization: Bearer $YAS" $B/admin/overview)"
echo "3 مشرف محدود → finance: $(st -H "authorization: Bearer $OPS" $B/admin/finance)"
OWNER_ID=$(curl -s -H "authorization: Bearer $OWN" $B/admin/staff | python3 -c 'import sys,json;d=json.load(sys.stdin);d=d.get("rows",d) if isinstance(d,dict) else d;print([s["id"] for s in d if s.get("is_owner")][0])')
echo "4 مشرف محدود يعدّل المالك: $(st -X PATCH -H "$J" -H "authorization: Bearer $OPS" -d '{"status":"disabled"}' $B/admin/staff/$OWNER_ID)"
echo "5 المالك يحذف نفسه: $(st -X DELETE -H "authorization: Bearer $OWN" $B/admin/staff/$OWNER_ID) $(head -c 80 /tmp/r)"
YOFF=$(curl -s -H "authorization: Bearer $YAS" $B/merchant/offers | python3 -c 'import sys,json;d=json.load(sys.stdin);d=d.get("rows",d) if isinstance(d,dict) else d;print(d[0]["id"])')
echo "6 تاجر آخر يعدّل عرض ياسمين ($YOFF): $(st -X PATCH -H "$J" -H "authorization: Bearer $SM" -d '{"title_ar":"x"}' $B/merchant/offers/$YOFF)"
echo "7 تاجر آخر يقرأ كوبون ياسمين: $(st -H "authorization: Bearer $SM" $B/merchant/claims/MON-WEZZ-5HP5)"
echo "8 حقن SQL في البحث: $(st -G -H "authorization: Bearer $OWN" --data-urlencode "q=' OR 1=1 --" $B/admin/users) $(python3 -c 'import json;d=json.load(open("/tmp/r"));print("rows",len(d.get("rows",d)) if isinstance(d,(dict,list)) else d)')"
printf '<html><script>alert(1)</script>' > /tmp/x.html
echo "9 رفع ملف HTML: $(st -H "authorization: Bearer $YAS" -F "file=@/tmp/x.html;type=text/html" $B/upload) $(head -c 60 /tmp/r)"
for i in $(seq 1 9); do C=$(st -X POST $B/auth/login -H "$J" -d '{"identifier":"brute@x.com","password":"bad","portal":"admin"}'); done
echo "10 تخمين كلمة المرور (المحاولة 9): $C"
echo "11 توكن مزيف: $(st -H 'authorization: Bearer abc' $B/merchant/overview)"
echo "12 استخدام كوبون مستخدم: $(st -X POST -H "$J" -H "authorization: Bearer $YAS" -d '{"code":"MON-WEZZ-5HP5"}' $B/merchant/redeem) $(head -c 60 /tmp/r)"
echo "13 مدخلات غير صالحة (عرض بسعر سالب): $(st -X POST -H "$J" -H "authorization: Bearer $YAS" -d '{"title_ar":"t","price":-5,"old_price":10}' $B/merchant/offers) $(head -c 80 /tmp/r)"
echo "14 ترويسات أمان: $(curl -sI $B/public/bootstrap | grep -iE 'x-content|referrer|strict|content-security' | tr -d '\r' | tr '\n' ' ')"

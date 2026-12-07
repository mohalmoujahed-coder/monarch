const D=require('/home/user/monarch/node_modules/better-sqlite3');const db=new D('/home/user/monarch/server/data/monarch.db',{readonly:true});
const lv=db.prepare("SELECT level, COUNT(*) c FROM geo GROUP BY level").all(); console.log('levels',JSON.stringify(lv));
const rif=db.prepare("SELECT id FROM geo WHERE level='governorate' AND ar LIKE '%ريف دمشق%'").get();
const dists=db.prepare("SELECT id,ar FROM geo WHERE parent_id=?").all(rif.id); console.log('Rif districts',dists.map(d=>d.ar).join('، '));
const govs=db.prepare("SELECT g.ar, (SELECT COUNT(*) FROM geo c WHERE c.parent_id=g.id) kids FROM geo g WHERE level='governorate'").all(); console.log('govs',govs.map(g=>g.ar+':'+g.kids).join(' | '));
const want='دوما، حرستا، عربين، زملكا، سقبا، حمورية، كفربطنا، جسرين، عين ترما، بيت سحم، المليحة، جرمانا، صحنايا، أشرفية صحنايا، داريا، معضمية الشام، قدسيا، ضاحية قدسيا، الهامة، التل، منين، معربا، صيدنايا، معلولا، يبرود، النبك، دير عطية، قارة، جيرود، الرحيبة، القطيفة، الضمير، عدرا، عدرا الصناعية، الزبداني، بلودان، مضايا، بقين، سرغايا، قطنا، سعسع، بيت جن، خان الشيح، الكسوة، زاكية، المقيليبة، جديدة عرطوز، عرطوز، كناكر، دير خبية، بسيمة، عين الفيجة'.split('، ');
const norm=s=>s.replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim();
const all=db.prepare("SELECT id,ar,level,parent_id FROM geo WHERE level='locality'").all();
const miss=[],found=[];for(const w of want){const n=norm(w);const m=all.find(a=>norm(a.ar)===n)||all.find(a=>norm(a.ar).includes(n)||n.includes(norm(a.ar))&&norm(a.ar).length>3);(m?found:miss).push(m?w+'→'+m.ar:w)}
console.log('found',found.length,'/',want.length);console.log('MISSING:',miss.join('، '));console.log('approx:',found.filter(f=>{const [a,b]=f.split('→');return norm(a)!==norm(b)}).join(' | '));
console.log('rif localities', db.prepare("WITH RECURSIVE t(id) AS (SELECT ? UNION ALL SELECT g.id FROM geo g JOIN t ON g.parent_id=t.id) SELECT COUNT(*) c FROM geo WHERE level='locality' AND id IN (SELECT id FROM t)").get(rif.id).c);
console.log('cols', db.prepare("PRAGMA table_info(geo)").all().map(c=>c.name).join(','));
console.log('cats', db.prepare("SELECT section, COUNT(*) c FROM categories GROUP BY section").all().map(x=>x.section+':'+x.c).join(' '));
console.log('store cats', db.prepare("SELECT ar FROM categories WHERE section='store' OR section='products' ").all().map(x=>x.ar).join('، '));
console.log('sections', db.prepare("SELECT * FROM sections").all().map(x=>x.key+'/'+x.ar).join(' '));

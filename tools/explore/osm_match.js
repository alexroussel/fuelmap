const fs=require('fs'); const parseCSV=require('./csv.js');
const osm=JSON.parse(fs.readFileSync(process.argv[2],'utf8')).elements;
const st=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const rows=parseCSV(fs.readFileSync(process.argv[4],'utf8')); rows.shift();
const ref=new Map(rows.filter(r=>r.length>1&&r[1].trim()).map(r=>[+r[0],r[1]]));
const byId=new Map(); let multi=0;
for(const e of osm){ for(const v of String(e.tags['ref:FR:prix-carburants']).split(/[;,]/)){const id=+v.trim(); if(!id) continue; if(byId.has(id)) multi++; byId.set(id,e.tags);} }
const ids=st.map(s=>s.id);
const m=ids.filter(i=>byId.has(i)); const mb=ids.filter(i=>byId.get(i)?.brand);
const union=ids.filter(i=>byId.get(i)?.brand||ref.has(i));
console.log('osm elements',osm.length,'distinct refs',byId.size,'dup refs',multi);
console.log('stations',ids.length,'osm match',m.length,(100*m.length/ids.length).toFixed(1)+'%','with brand tag',mb.length,(100*mb.length/ids.length).toFixed(1)+'%');
console.log('union (osm brand OR referentiel)',union.length,(100*union.length/ids.length).toFixed(1)+'%');
const c=new Map(); for(const i of mb){const b=byId.get(i).brand;c.set(b,(c.get(b)||0)+1);}
console.log('distinct brands',c.size); console.log([...c].sort((a,b)=>b[1]-a[1]).slice(0,70).map(([n,k])=>n+':'+k).join(' | '));
// disagreement sample referentiel vs osm brand
const dis=[]; for(const i of ids){const b=byId.get(i)?.brand,r=ref.get(i); if(b&&r&&!r.toLowerCase().includes(b.toLowerCase().split(' ')[0])) dis.push(r+' => '+b);}
const dc=new Map(); for(const d of dis) dc.set(d,(dc.get(d)||0)+1);
console.log('disagree count',dis.length); console.log([...dc].sort((a,b)=>b[1]-a[1]).slice(0,40).map(([n,k])=>n+':'+k).join(' | '));
// unmatched stations in referentiel but brand in osm
console.log('only osm brand', ids.filter(i=>byId.get(i)?.brand&&!ref.has(i)).length, 'only ref', ids.filter(i=>!byId.get(i)?.brand&&ref.has(i)).length);
const wd=new Map(); for(const e of osm){const t=e.tags; if(t.brand&&t['brand:wikidata']) wd.set(t.brand+'|'+t['brand:wikidata'],(wd.get(t.brand+'|'+t['brand:wikidata'])||0)+1);}
console.log('brand|wikidata top', [...wd].sort((a,b)=>b[1]-a[1]).slice(0,40).map(([n,k])=>n+':'+k).join(' | '));

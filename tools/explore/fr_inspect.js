const fs=require('fs');
const a=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
console.log('records',a.length);
// pick a record with ruptures + many fuels
const r=a.find(x=>x.carburants_rupture_temporaire && x.gazole_prix && x.horaires_jour) || a[0];
const show={...r}; for (const k of ['horaires','services','prix','rupture']) if (show[k]) show[k]=String(show[k]).slice(0,600);
console.log(JSON.stringify(show,null,1));
// stats
const cnt=(f)=>a.filter(f).length;
console.log('pop values', [...new Set(a.map(x=>x.pop))]);
console.log('lat type sample', typeof a[0].latitude, a[0].latitude, a[0].longitude, JSON.stringify(a[0].geom));
console.log('no geom', cnt(x=>!x.geom), 'lat=0', cnt(x=>!+x.latitude));
for (const f of ['gazole','sp95','e10','sp98','e85','gplc']) {
  const p=a.filter(x=>x[f+'_prix']!=null);
  const maj=p.map(x=>x[f+'_maj']).sort();
  console.log(f.padEnd(7),'prix',p.length,'min',Math.min(...p.map(x=>x[f+'_prix'])),'max',Math.max(...p.map(x=>x[f+'_prix'])),'maj min',maj[0],'max',maj.at(-1),
    'rupt types',JSON.stringify([...new Set(a.map(x=>x[f+'_rupture_type']).filter(Boolean))]), 'rupt',cnt(x=>x[f+'_rupture_type']));
}
console.log('automate', JSON.stringify([...new Set(a.map(x=>x.horaires_automate_24_24))]));
console.log('rupture_temp sample', JSON.stringify(a.filter(x=>x.carburants_rupture_temporaire).slice(0,3).map(x=>x.carburants_rupture_temporaire)));
console.log('rupture_def sample', JSON.stringify(a.filter(x=>x.carburants_rupture_definitive).slice(0,3).map(x=>x.carburants_rupture_definitive)));
console.log('services_service sample', JSON.stringify(a.find(x=>x.services_service)?.services_service));
console.log('dept sample', JSON.stringify(a.slice(0,3).map(x=>[x.cp,x.departement,x.code_departement,x.region,x.code_region])));
console.log('no code_dep', cnt(x=>!x.code_departement), JSON.stringify([...new Set(a.map(x=>x.code_departement))].sort().slice(-12)));
const now=Date.parse('2026-11-03T20:16:00Z');
const latest=a.map(x=>Math.max(...['gazole','sp95','e10','sp98','e85','gplc'].map(f=>x[f+'_maj']?Date.parse(x[f+'_maj']):0)));
console.log('stations with any price', latest.filter(t=>t>0).length, 'stale>48h', latest.filter(t=>t>0 && now-t>48*3600e3).length, 'stale>30d', latest.filter(t=>t>0 && now-t>30*864e5).length);
console.log('id types', typeof a[0].id, a[0].id, 'dupes', a.length-new Set(a.map(x=>x.id)).size);

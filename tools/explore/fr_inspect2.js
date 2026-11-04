const fs=require('fs');
const a=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const r=a.find(x=>x.horaires_automate_24_24==='Non' && x.horaires && x.horaires.includes('horaire'));
console.log('HORAIRES raw:', r.horaires.slice(0,700));
console.log('HORAIRES_JOUR:', r.horaires_jour);
const svc=new Map(); for (const x of a) for (const s of (x.services_service||[])) svc.set(s,(svc.get(s)||0)+1);
console.log('SERVICES', JSON.stringify([...svc].sort((p,q)=>q[1]-p[1])));
console.log('no horaires', a.filter(x=>!x.horaires).length, 'no services', a.filter(x=>!x.services_service).length);
console.log('cp/ville sample', JSON.stringify(a.slice(0,5).map(x=>[x.adresse,x.cp,x.ville])));
const noDep=a.filter(x=>!x.code_departement); console.log('no dep', JSON.stringify(noDep.map(x=>[x.id,x.cp,x.ville,x.geom])));
// Corsica / DOM?
console.log('dep 2A/2B/97x', a.filter(x=>/^(2A|2B|97)/.test(x.code_departement||'')).length, JSON.stringify([...new Set(a.map(x=>x.code_departement))].filter(c=>c&&!/^\d\d$/.test(c))));

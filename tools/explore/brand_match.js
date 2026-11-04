const fs=require('fs'); const parseCSV=require('./csv.js');
const rows=parseCSV(fs.readFileSync(process.argv[2],'utf8')); const hdr=rows.shift();
const st=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const ref=new Map(rows.filter(r=>r.length>1).map(r=>[+r[0],r[1]]));
const ids=st.map(s=>s.id);
const matched=ids.filter(i=>ref.has(i)&&ref.get(i).trim());
console.log('ref rows',ref.size,'stations',ids.length,'matched',matched.length,(100*matched.length/ids.length).toFixed(1)+'%');
console.log('sources',JSON.stringify([...rows.reduce((m,r)=>m.set(r[7],(m.get(r[7])||0)+1),new Map())]));
const c=new Map(); for(const i of matched){const n=ref.get(i);c.set(n,(c.get(n)||0)+1);}
const top=[...c].sort((a,b)=>b[1]-a[1]); console.log('distinct names',top.length);
console.log(top.slice(0,90).map(([n,k])=>n+':'+k).join(' | '));
console.log('--- singletons sample:', top.filter(t=>t[1]===1).slice(0,40).map(t=>t[0]).join(' | '));
fs.writeFileSync(process.argv[4], JSON.stringify(top));

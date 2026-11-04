const fs=require('fs');
const xml=fs.readFileSync(process.argv[2],'latin1');
const a=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const xm=new Map(); let cur=null;
for (const m of xml.matchAll(/<pdv id="(\d+)"|<prix nom="([^"]+)" id="\d+" maj="([^"]+)" valeur="([^"]+)"/g)) {
  if (m[1]) { cur=+m[1]; xm.set(cur,{}); } else xm.get(cur)[m[2]]=[m[3],+m[4]];
}
const map={Gazole:'gazole',SP95:'sp95',E10:'e10',SP98:'sp98',E85:'e85',GPLc:'gplc'};
let same=0,xmlNewer=0,jsonNewer=0,missing=0, ex=[];
for (const s of a) { const x=xm.get(s.id); if(!x){missing++;continue;}
  for (const [n,k] of Object.entries(map)) { const xv=x[n]; const jm=s[k+'_maj']?.slice(0,19).replace('T',' ');
    if(!xv&&!jm) continue; if(xv&&jm===xv[0]) same++; else if(xv && (!jm || xv[0]>jm)) {xmlNewer++; if(ex.length<3) ex.push([s.id,n,xv[0],jm]);} else jsonNewer++; } }
console.log({xmlStations:xm.size, jsonStations:a.length, missing, same, xmlNewer, jsonNewer}); console.log(ex);

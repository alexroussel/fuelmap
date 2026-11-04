const fs=require('fs'),rl=require('readline');
const t0=Date.now(); let pdv=null, n=0, changes=0, stations=0, series=0; const last=new Map(); const days=new Set();
const r=rl.createInterface({input:fs.createReadStream(process.argv[2],{encoding:'latin1'})});
r.on('line',l=>{ let m;
  if((m=/<pdv id="(\d+)"/.exec(l))){pdv=m[1];stations++;last.clear();return;}
  if((m=/<prix nom="([^"]+)" id="\d+" maj="([^"T]+)T[^"]*" valeur="([^"]+)"/.exec(l))){n++; days.add(m[2]); const k=m[1]; const v=m[3];
    if(!last.has(k)){series++; changes++; last.set(k,v);} else if(last.get(k)!==v){changes++; last.set(k,v);} }
}).on('close',()=>{ console.log({stations,records:n,series,changePoints:changes,days:days.size,sec:(Date.now()-t0)/1000,
  estBytesDelta: changes*5, note:'5 octets/point (jour u16 + prix u16 + sep) avant gzip'}); });

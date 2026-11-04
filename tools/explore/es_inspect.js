const fs=require('fs');
const j=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const a=j.ListaEESSPrecio; console.log('Fecha',j.Fecha,'n',a.length,'top keys',Object.keys(j));
const num=s=>s?+s.replace(',','.'):null;
const keys=Object.keys(a[0]).filter(k=>k.startsWith('Precio'));
for(const k of keys){const v=a.map(x=>num(x[k])).filter(x=>x!=null); if(v.length) console.log(k.padEnd(40),v.length,'min',Math.min(...v),'max',Math.max(...v)); else console.log(k.padEnd(40),0);}
const cnt=(k)=>[...a.reduce((m,x)=>m.set(x[k],(m.get(x[k])||0)+1),new Map())];
console.log('Tipo Venta',JSON.stringify(cnt('Tipo Venta')),'Margen',JSON.stringify(cnt('Margen')),'Remisión',JSON.stringify(cnt('Remisión')));
console.log('IDCCAA',cnt('IDCCAA').length,'IDProvincia',cnt('IDProvincia').length,'IDMunicipio',cnt('IDMunicipio').length);
const rot=cnt('Rótulo').sort((p,q)=>q[1]-p[1]); console.log('distinct Rótulo',rot.length); console.log(rot.slice(0,80).map(([n,k])=>n+':'+k).join(' | '));
console.log('Horario samples',JSON.stringify([...new Set(a.map(x=>x.Horario))].slice(0,15)));
console.log('noCoord',a.filter(x=>!x.Latitud).length,'ids dupes',a.length-new Set(a.map(x=>x.IDEESS)).size);
fs.writeFileSync(process.argv[3],JSON.stringify(rot));

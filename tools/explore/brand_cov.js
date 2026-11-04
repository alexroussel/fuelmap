const fs=require('fs');
const fold=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const R=[['TotalEnergies',/^(TOTAL|ELAN|ELF\b)|^AS ?24\b/],['Intermarché',/INTERMARCH|NETTO|MOUSQUETAIRES/],['Carrefour',/CARREFOUR/],['E.Leclerc',/LECLERC/],['Système U',/^(SYSTEME U|SUPER U|HYPER U|U EXPRESS|U\b|STATION U|LA STATION U|MAGASINS? U)/],['Auchan',/AUCHAN|ALCAMPO/],['Esso',/ESSO/],['BP',/^BP\b/],['Shell',/SHELL/],['Avia',/AVIA/],['Eni',/^(ENI|AGIP)\b/],['Dyneff',/DYNEFF/],['Casino',/CASINO|GEANT|SPAR|VIVAL|LEADER PRICE/],['Cora',/CORA\b|MATCH\b/],['Repsol',/REPSOL|CAMPSA|PETRONOR/],['Cepsa/Moeve',/CEPSA|MOEVE/],['Galp',/GALP/],['Ballenoil',/BALLENOIL/],['Plenoil',/PLENOIL|PLENERGY/],['Petroprix',/PETROPRIX/],['Q8',/^Q8\b/],['Bonarea',/BONAREA/],['Eroski',/EROSKI/],['Vito',/^VITO\b/]];
function cls(n){const f=fold(n||'');for(const [b,re] of R) if(re.test(f)) return b; return null;}
const top=JSON.parse(fs.readFileSync(process.argv[2],'utf8')); // FR referentiel names [name,count]
const es=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
for (const [label,list,total] of [['FR (référentiel, 9822 stations)',top,9822],['ES (Rótulo)',es,es.reduce((s,x)=>s+x[1],0)]]) {
  const by=new Map(); let known=0; for(const [n,k] of list){const b=cls(n); if(b){known+=k; by.set(b,(by.get(b)||0)+k);} }
  console.log(label,'connues',known,(100*known/total).toFixed(1)+'%'); console.log('  ',[...by].sort((a,b)=>b[1]-a[1]).map(x=>x.join(':')).join(' | '));
}
const tot=top.filter(([n])=>cls(n)==='TotalEnergies'); console.log('FR TotalEnergies variantes:',tot.map(x=>x.join(':')).join(' | '));

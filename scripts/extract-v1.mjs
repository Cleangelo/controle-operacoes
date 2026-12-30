import fs from 'node:fs';
const htmlPath = process.argv[2] || `${process.env.HOME}/workspace/your_files/operacoes-surebets-22-12.html`;
const outDir = process.argv[3] || `${process.env.HOME}/workspace/backup-v1-20261230`;
const s = fs.readFileSync(htmlPath,'utf8');
// Extract a JS literal assigned to const NAME = <literal>; with balanced brackets, strings aware.
function extract(name){
  const re = new RegExp(`const\\s+${name}\\s*=\\s*`);
  const m = re.exec(s); if(!m) return null;
  let i = m.index + m[0].length, start=i, depth=0, str=null, esc=false;
  for(; i<s.length; i++){
    const c=s[i];
    if(str){ if(esc) esc=false; else if(c==='\\') esc=true; else if(c===str) str=null; continue; }
    if(c==='"'||c==="'"||c==='`'){str=c;continue;}
    if('[{('.includes(c)) depth++;
    if(']})'.includes(c)){depth--; if(depth===0){i++;break;}}
  }
  const lit=s.slice(start,i);
  return Function(`return (${lit})`)();
}
const operationsByDay={};
for(let d=22; d<=30; d++){
  const key=`2026-12-${d}`;
  const name=d===22?'SEED_OPERATIONS_2026_12_22':`SEED_OPERATIONS_2026_12_${d}`;
  const ops=extract(name); if(ops) operationsByDay[key]=ops;
}
const simulatedDays=extract('SIMULATED_DAYS')||[];
const caixaContas=extract('CAIXA_DEFAULT_CONTAS')||[];
const caixaRates=extract('CAIXA_DEFAULT_RATES')||{USD:5.72,EUR:6.19};
const knownWinners=extract('KNOWN_WINNERS')||{};
// Simulated operations are generated in v1 from SIMULATED_DAYS weights; keep raw source + totals.
const data={exportedAt:new Date().toISOString(),source:htmlPath,operationsByDay,simulatedDays,caixa:{contas:caixaContas,rates:caixaRates},knownWinners};
fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(`${outDir}/dados-v1.json`,JSON.stringify(data,null,2));
const counts=Object.fromEntries(Object.entries(operationsByDay).map(([k,v])=>[k,v.length]));
console.log(JSON.stringify({counts,simulatedDays:simulatedDays.length,simulatedOps:simulatedDays.reduce((a,x)=>a+x[2].length,0),caixaContas:caixaContas.length},null,2));

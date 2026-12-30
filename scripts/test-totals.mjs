import fs from 'node:fs';
import { profitUsd } from './profit.mjs';
const data=JSON.parse(fs.readFileSync(process.argv[2]||`${process.env.HOME}/workspace/backup-v1-20261230/dados-v1.json`,'utf8'));
for(const day of ['2026-12-29','2026-12-30']){
  let closed=0,locked=0;
  for(const op of data.operationsByDay[day]){
    if(op.status==='concluida') closed+=profitUsd(op);
    else if(op.status==='pendente') locked+=profitUsd(op);
  }
  console.log(day,'fechado',closed.toFixed(2),'travado',locked.toFixed(2));
}
const sim=(data.simulatedDays||[]).reduce((a,x)=>a+x[1],0);
console.log('simulados dias',data.simulatedDays.length,'ops',data.simulatedDays.reduce((a,x)=>a+x[2].length,0),'lucro BRL',sim.toFixed(2));
console.log('caixa contas',data.caixa.contas.length);

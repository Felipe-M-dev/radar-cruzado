// Read-only: same grouping logic as the public news queue.
import {readFileSync} from 'node:fs';
import {marketQueue} from '../public/market-monitor.mjs';
const file=process.argv[2];
if(!file){console.error('Usage: node scripts/market-report.mjs state.json');process.exit(2)}
const state=JSON.parse(readFileSync(file,'utf8'));
if(!Array.isArray(state.news)||!Array.isArray(state.players)||!Number.isFinite(Date.parse(state.editorial_at)))throw new Error('Invalid state');
const groups=marketQueue(state);
const line=s=>String(s??'').replace(/[\r\n\u0000-\u001f]/g,' ').replace(/[<>&|\[\]`*_#\\]/g,c=>({ '<':'&lt;','>':'&gt;','&':'&amp;' }[c]||'\\'+c));
console.log('# Radar editorial · Datos Cruzados\n');
console.log('Corte del plantel: '+line(state.editorial_at)+' · Última ingesta: '+line(state.ingestion?.last_checked_at||'sin registro')+' ('+line(state.ingestion?.status||'desconocida')+')\n');
console.log(groups.length+' grupos · '+groups.reduce((n,g)=>n+g.headlineCount,0)+' detecciones pendientes. No son cambios aprobados. Los medios pueden citar la misma fuente; el número de medios no mide confirmaciones independientes.\n');
for(const g of groups){
 console.log('## '+line(g.name)+'\n');
 console.log('Estado actual: '+line(g.currentStatus||'sin ficha vinculada')+' · '+g.publisherCount+' medios / autores visibles · '+g.duplicates+' coincidencias de URL o titular. '+(g.conflicting?'Versiones cruzadas.':'')+'\n');
 if(g.suggestedStatus)console.log('Posible estado a comprobar: '+line(g.suggestedStatus)+'\n');
 for(const i of g.items){
  const s=i.story;console.log('- '+line(s.title)+' — '+line(s.source)+' · '+line(i.source.label)+' · '+line(i.priority)+' · '+line(s.published_at)+' (ID: '+line(s.id)+')');
  console.log('  - Fuente: '+line(s.url));
 }
 console.log('');
}
console.log('Revisión: confirmar la fuente original antes de usar Review detected news o Editorial review.');

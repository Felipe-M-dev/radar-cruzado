import {verifiedInitialPositions} from './lineup-positions.mjs';
const el=(tag,cls='',str='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(str);return n};
export function createInitialPositionMap(player,scope){
 const result=verifiedInitialPositions(scope,player.id);
 if(!result)return null;
 const section=el('section','initial-position-card');
 section.append(el('h4','','Mapa de posiciones iniciales'),el('p','muted',result.competition+' · '+result.starts+' titularidades en '+result.sample+' partidos UC con alineación documentada'));
 if(!result.starts){section.append(el('p','muted','Sin titularidades en la muestra. No se infieren posiciones de suplentes.'));return section}
 const layout=el('div','initial-position-layout'),pitch=el('div','initial-position-pitch');
 pitch.setAttribute('role','img');
 pitch.setAttribute('aria-label',result.zones.map(z=>z.label+': '+z.count+' titularidades').join('; '));
 pitch.append(el('div','initial-position-direction','↑ Ataque'));
 for(let row=0;row<5;row++)for(let col=0;col<3;col++){
  const zone=result.zones.find(z=>z.row===row&&z.col===col),tile=el('div','initial-position-tile');
  if(zone){const mark=el('span','initial-position-mark',zone.count);mark.title=zone.label+' · '+zone.count+' titularidades';tile.append(mark)}
  pitch.append(tile);
 }
 const info=el('div','initial-position-summary'),list=el('ul','initial-position-list');
 for(const zone of result.zones){const item=el('li');item.append(el('span','',zone.label),el('strong','',zone.count+' / '+result.starts));list.append(item)}
 info.append(el('strong','','Zonas de partida'),list,el('p','muted','Sistemas: '+result.formations.map(([f,n])=>f+' ('+n+')').join(' · ')));
 layout.append(pitch,info);section.append(layout,el('p','muted','Distribución de titularidades por zona del esquema oficial, no un mapa de calor ni datos de movimiento. No incluye minutos ni posiciones tras cambios.'));
 const details=el('details','stats-sources');details.append(el('summary','','Alineaciones oficiales · '+result.starts));
 for(const item of result.appearances){const a=el('a','',(item.date?item.date.split('-').reverse().join('-')+' · ':'')+item.formation+' · '+item.zone+' ↗');a.href=item.source;a.target='_blank';a.rel='noopener noreferrer';details.append(a)}
 section.append(details);return section;
}

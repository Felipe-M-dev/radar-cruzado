// Display-only identities; no effect on the calendar, scores or models.
export const competitionLogos=Object.freeze({
 'liga-primera':{path:'competitions/liga-primera.png',source:'https://www.campeonatochileno.cl/wp-content/uploads/2026/01/LOGO-LDP-04@2x.png',season:2026},
 'copa-chile':{path:'competitions/copa-chile.png',source:'https://www.campeonatochileno.cl/wp-content/uploads/2026/06/logo-02.png',season:2026},
 'copa-liga':{path:'competitions/copa-liga.png',source:'https://www.campeonatochileno.cl/wp-content/uploads/2026/02/COPA-LIGA-01@4x.png',season:2026},
 supercopa:{path:'competitions/supercopa.png',source:'https://www.campeonatochileno.cl/wp-content/uploads/2026/01/LOGO-SUPERCOPA-LANCO-01@2x.png',season:2026},
 'supercopa-2027':{path:'competitions/supercopa-2027.png',source:'https://www.campeonatochileno.cl/wp-content/uploads/2026/12/Logo-Supercopa-2027-HOR-COLOR-horizontal-600x188.png',season:2027},
 libertadores:{path:'competitions/libertadores.png',source:'https://gol.conmebol.com/assets/favicons/libertadores/favicon-96x96.png'},
 sudamericana:{path:'competitions/sudamericana.png',source:'https://gol.conmebol.com/assets/favicons/sudamericana/favicon-96x96.png'}
});
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
export function competitionLabel(match,parts=[],cls='competition-label'){
 const box=el('span',cls),id=match.competitionId;
 const seasonId=id==='supercopa'&&(match.season===2027||match.id?.startsWith('2027-')||match.competition==='Supercopa 2027')?'supercopa-2027':id;
 const logo=Object.hasOwn(competitionLogos,seasonId)?competitionLogos[seasonId]:null;
 if(logo){
  const img=el('img','competition-logo competition-logo-'+seasonId);img.src=logo.path;img.alt='';img.loading='lazy';img.decoding='async';
  img.onerror=()=>{img.hidden=true};box.append(img);
 }
 box.append(el('span','competition-label-text',[match.competition,...parts].filter(Boolean).join(' · ')));return box;
}

export const qualificationSources=Object.freeze({
 international:'https://www.campeonatochileno.cl/noticias/asi-quedaron-los-cruces-de-los-equipos-chilenos-en-la-conmebol-libertadores-y-la-conmebol-sudamericana-2027/',
 descent:'https://www.campeonatochileno.cl/liga-de-primera/fecha-30-union-la-calera-descendio-pese-a-vencer-a-universidad-de-chile/'
});
export const zoneLabels=Object.freeze({champion:'Campeón · Libertadores',libertadores:'Libertadores 2027',sudamericana:'Sudamericana 2027',relegation:'Descenso'});
// Actual documented end-of-season destinations, not generic ranking rules.
const finalRows=Object.freeze({
 'colo-colo':[1,'champion'],'universidad-de-chile':[2,'libertadores'],uc:[3,'sudamericana'],
 everton:[4,'libertadores'],'coquimbo-unido':[5,'libertadores'],'deportes-limache':[6,'sudamericana'],
 'la-serena':[7,'sudamericana'],nublense:[8,'sudamericana'],'union-la-calera':[15,'relegation'],'universidad-de-concepcion':[16,'relegation']
});
export function tableZones(data,table,competitionId){
 if(data.season!==2026||competitionId!=='liga-primera'||table.id!=='2026-liga-primera-tabla'||table.coverage!=='complete'||table.rows.length!==16||Object.entries(finalRows).some(([id,[rank]])=>!table.rows.some(r=>r.team===id&&r.rank===rank)))return null;
 return Object.fromEntries(Object.entries(finalRows).map(([id,[,zone]])=>[id,zone]));
}

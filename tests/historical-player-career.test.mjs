import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {careerYears,buildPlayerCareer,filterCareer,careerTotals,careerBySeason,careerMetricText,careerFixtureBounds,auditCareerRow} from '../public/historical-player-career.mjs';

const row=(player,team,competition,played=3,minutes=240,goals=2,assists=1)=>({player,team,competition,variants:[{metrics:{games:{appearences:played,lineups:2,minutes},goals:{total:goals,assists},cards:{yellow:1,red:0}}}]});
test('career years use catalog evidence with requested fixture context and safe fallback',()=>{
 assert.deepEqual(careerYears([2026,2025,2024,2023],[2024,2023,2020],2025),[2025,2024,2023]);
 assert.deepEqual(careerYears([2024,2025],null,2024),[2025,2024]);
 assert.deepEqual(careerYears([2024,2025],[],2024),[2025,2024]);
});
test('career groups exact ID by season, club and competition and excludes contradictory observations',()=>{
 const base=row(10,2994,265),different=row(10,2994,265,9);
 const a={season:2024,rows:[base,base,row(10,2994,11),row(10,20,265),row(99,2994,265)]};
 const b={season:2025,rows:[row(10,2994,265),{...row(10,2994,13),variants:[{},{}]}]};
 const career=buildPlayerCareer(10,[a,b,{season:2024,rows:[different]}],[2024,2025,2026]);
 assert.equal(career.rows.length,5);assert.deepEqual(career.missingYears,[2026]);
 const uc=filterCareer(career.rows,2994);assert.equal(uc.length,4);
 assert.equal(uc.filter(x=>x.conflict).length,2);
 assert.deepEqual(careerTotals(uc,{coverageComplete:false}).goals,{value:4,known:2,total:4,complete:false});
 assert.equal(careerMetricText(careerTotals(uc).goals),'≥ 4');
 assert.equal(filterCareer(career.rows,'20','265').length,1);
});
test('unknown values do not become zero; explicit zeros and partial years remain distinct',()=>{
 const a={season:2025,rows:[row(10,2994,265,0,0,0,null)]};
 const b={season:2024,rows:[row(10,2994,11,2,120,null,0)]};
 const c=buildPlayerCareer(10,[a,b],[2025,2024,2023]);
 const totals=careerTotals(c.rows,{coverageComplete:false});
 assert.equal(careerMetricText(totals.goals),'≥ 0');
 assert.equal(careerMetricText(totals.assists),'≥ 0');
 assert.equal(careerMetricText(careerTotals([]).minutes),'—');
 const seasons=careerBySeason(c.rows,c.requestedYears,c.missingYears);
 assert.equal(seasons[0].metrics.goals.value,0);assert.equal(seasons[0].metrics.goals.complete,true);
 assert.equal(seasons[1].metrics.goals.value,null);assert.equal(seasons[2].missing,true);
 assert.equal(seasons[2].metrics.played.value,null);
});
test('only nonnegative integer counts are aggregated, not ratings or numeric strings',()=>{
 const c=buildPlayerCareer(10,[{season:2025,rows:[row(10,2994,265,'4',-2,1.5,0)]}],[2025]);
 assert.deepEqual(Object.values(c.rows[0].values).slice(0,5),[null,2,null,null,0]);
 assert.equal(careerTotals(c.rows).assists.complete,true);
 assert.equal(buildPlayerCareer(0,[{season:2025,rows:[row(0,2994,265)]}],[2025]).rows.length,0);
});
test('real archive catalog seasons cover every season-stat row when the archive is installed',()=>{
 const base=new URL('../public/historical-data/',import.meta.url);
 if(!existsSync(new URL('catalog.json',base)))return;
 const catalog=JSON.parse(readFileSync(new URL('catalog.json',base),'utf8'));
 const index=JSON.parse(readFileSync(new URL('index.json',base),'utf8'));
 const players=new Map(catalog.players.map(p=>[p.id,p.seasons]));
 const archives=index.seasons.map(({season})=>JSON.parse(readFileSync(new URL('seasons/'+season+'-players.json',base),'utf8')));
 for(const d of archives)for(const r of d.rows)assert.ok(players.get(r.player)?.includes(d.season),r.player+':'+d.season);
 const calendars=index.seasons.map(({season})=>JSON.parse(readFileSync(new URL('seasons/'+season+'.json',base),'utf8')));
 const z=buildPlayerCareer(6529,archives,index.seasons.map(x=>x.season),calendars);
 assert.ok(z.rows.length>9);assert.ok(filterCareer(z.rows,2994).length>0);
 const unique=new Set(z.rows.map(r=>[r.season,r.team,r.competition].join(':')));
 assert.equal(z.rows.length,unique.size);
 const cup2024=z.rows.find(r=>r.season===2024&&r.team===2994&&r.competition===267);
 assert.match(cup2024.review,/26 PJ informados \/ 3 partidos finalizados/);
 assert.equal(cup2024.values.played,null);assert.equal(cup2024.values.goals,null);
 const cup2023=z.rows.find(r=>r.season===2023&&r.team===2994&&r.competition===267);
 assert.match(cup2023.review,/26 PJ informados \/ 5 partidos finalizados/);
 const summary=careerBySeason(filterCareer(z.rows,2994),z.requestedYears,z.missingYears,filterCareer(z.gaps,2994));
 const y2024=summary.find(s=>s.season===2024);assert.equal(y2024.metrics.played.value,27);assert.equal(y2024.metrics.played.complete,false);
 assert.equal(y2024.metrics.goals.value,18);assert.equal(y2024.metrics.goals.complete,false);
 assert.ok(z.gaps.some(g=>g.season===2026&&g.team===2994&&g.competition===267));
});

test('profile remains usable after a failed season or missing biography and does not render after close',async()=>{
 const {renderHistoricalPlayerProfile}=await import('../public/historical-player-profile-ui.mjs');
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.attrs={};this.style={};}
  set textContent(s){this._text=String(s);this.children=[]}
  get textContent(){return (this._text??'')+this.children.map(c=>c.textContent).join('')}
  append(...c){this.children.push(...c)}replaceChildren(...c){this._text='';this.children=c}
  setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.listeners[k]=v}
 }
 const old=globalThis.document;globalThis.document={createElement:t=>new E(t)};
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(c=>walk(c,p))];
 try{
  let retry=0;
  const root=new E('div'),options={id:10,name:'Jugador de prueba',years:[2024,2025],load:async(type,y)=>{
   if(type==='profile')return {players:[]};
   if(y===2025)throw Error('offline');
   if(type==='season')return {season:2024,fixtures:[1,2,3].map(id=>({id,home:2994,away:20,competition:265,played:true,status:{short:'FT'},goals:{home:2,away:0}}))};
   return {season:2024,rows:[row(10,2994,265)]};
  },current:()=>true,onRetry:()=>retry++,teamName:String,teamBadge:id=>{const n=new E('span');n.textContent=id;return n},competitionName:String,table:()=>new E('table')};
  await renderHistoricalPlayerProfile(root,options);
  assert.match(root.textContent,/Perfil biográfico no disponible/);assert.match(root.textContent,/Temporadas no cargadas: 2025/);
  assert.match(root.textContent,/Acumulado en Universidad Católica/);assert.match(root.textContent,/≥ 3/);
  walk(root,n=>n.tag==='button'&&n.textContent==='Reintentar carga del perfil')[0].listeners.click();assert.equal(retry,1);
  root.replaceChildren();await renderHistoricalPlayerProfile(root,{...options,current:()=>false});assert.equal(root.children.length,0);
 }finally{globalThis.document=old}
});


test('fixture bounds exclude impossible provider rows, preserve original input, and mark missing blocks',()=>{
 const fixture=(id,comp,home=2994,away=20)=>({id,home,away,competition:comp,played:true,status:{short:'FT'},goals:{home:1,away:0}});
 const fixtures={season:2024,fixtures:[fixture(1,265),fixture(2,265),fixture(3,267),fixture(4,11),{...fixture(4,11)}]};
 const league=row(10,2994,265,2,180,2,0),cup=row(10,2994,267,26,2335,17,0);
 const badGoals=row(11,2994,265,2,180,9,0);
 const stats={season:2024,rows:[league,cup,badGoals]};
 const b=careerFixtureBounds([fixtures]);
 assert.equal(b.bounds.get('2024:2994:267').played,1);assert.equal(b.bounds.get('2024:2994:11').played,1);
 assert.match(auditCareerRow(badGoals,2024,b).review,/9 goles informados \/ 2 goles/);
 const c=buildPlayerCareer(10,[stats],[2024],[fixtures]);assert.equal(c.rows.filter(r=>r.review).length,1);
 assert.deepEqual(c.rows.find(r=>r.competition===267).values,Object.fromEntries(Object.keys(c.rows[0].values).map(k=>[k,null])));
 assert.equal(cup.variants[0].metrics.games.appearences,26);
 assert.equal(careerMetricText(careerTotals(c.rows).played),'≥ 2');
 assert.ok(c.gaps.some(g=>g.competition===11&&g.team===2994));
 assert.equal(careerBySeason(c.rows,[2024],[],c.gaps)[0].metrics.played.complete,false);
 const noCalendar=buildPlayerCareer(10,[stats],[2024],[]);assert.deepEqual(noCalendar.missingCalendars,[2024]);assert.ok(noCalendar.rows.every(r=>r.review));assert.equal(careerTotals(noCalendar.rows).played.value,null);
});

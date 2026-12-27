import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resultsFor,resultSummary,unverifiedResultCount,standingsFor,validResult,validStandingTable} from '../public/competition.mjs';
import {renderResults,renderStandings} from '../public/competition-ui.mjs';
import {fixtureDateLabel,futureFixtures} from '../public/calendar.mjs';
const baseline=JSON.parse(readFileSync(new URL('./fixtures/calendar_baseline.json',import.meta.url),'utf8'));
const now=Date.parse('2027-04-06T15:00:00Z');
// All scores below are synthetic test values, not actual results or a production snapshot.
const data=()=>({...structuredClone(baseline),checkedOn:'2027-04-06',fixtures:[],standings:{}});
const source='https://www.campeonatochileno.cl/match/example/';
function game(id,day,h,a,hg,ag,extra={}){
 return {id,home:h,away:a,competitionId:'liga-primera',competition:'Liga de Primera',phase:'Fecha de prueba '+id,status:'played',kickoff:day+'T22:00:00Z',date:null,venue:null,source,result:{homeGoals:hg,awayGoals:ag,homePenalties:null,awayPenalties:null,confirmedOn:day,source},...extra};
}
function row(rank,team,points,overrides={}){
 return {rank,team,played:1,wins:0,draws:1,losses:0,goalsFor:1,goalsAgainst:1,goalDifference:0,points,...overrides};
}
const table=(rows,extra={})=>({id:'liga',phase:'Tabla de prueba',source,asOf:'2027-04-05',coverage:'complete',rows,...extra});
test('result history is chronological, deduplicated and relative to the UC whether home or away',()=>{
 const d=data();const w=game('win','2027-03-01','uc','la-serena',3,1);
 d.fixtures=[w,game('away-loss','2027-03-03','la-serena','uc',2,1),game('away-draw','2027-03-02','la-serena','uc',1,1),w];
 const results=resultsFor(d,'all',now);
 assert.deepEqual(results.map(m=>m.id),['away-loss','away-draw','win']);
 assert.deepEqual(resultSummary(results),{played:3,wins:1,draws:1,losses:1,goalsFor:5,goalsAgainst:4,recent:['D','E','V']});
 assert.equal(futureFixtures(d,now).length,0);
});
test('competition filtering and last-five form reflect only verified matches, penalties stay separate',()=>{
 const d=data();
 for(let i=1;i<=6;i++)d.fixtures.push(game('g'+i,'2027-03-0'+i,'uc','la-serena',i,0));
 const pen=game('pen','2027-03-15','la-serena','uc',1,1,{competitionId:'copa-chile',competition:'Copa Chile'});
 pen.result.homePenalties=3;pen.result.awayPenalties=4;d.fixtures.push(pen);
 assert.equal(resultSummary(resultsFor(d,'all',now)).recent.length,5);
 assert.deepEqual(resultSummary(resultsFor(d,'copa-chile',now)).recent,['E']);
 assert.equal(resultSummary(resultsFor(d,'liga-primera',now)).wins,6);
 assert.equal(resultsFor(d,'all',now)[0].result.awayPenalties,4);
});
test('final scores require official evidence, a valid played date and a confirmed result; elapsed time alone does not count',()=>{
 const d=data(),base=game('ok','2027-03-01','uc','la-serena',0,0);
 const bad=structuredClone(base);bad.result.source='https://example.com/noticia';bad.id='bad';
 const noResult={...base,id:'no-score',status:'scheduled',result:null};
 const future={...base,id:'future',kickoff:'2027-05-01T22:00:00Z'};
 const revoked={...base,id:'cancelled',status:'cancelled'};
 const invalid=structuredClone(base);invalid.id='negative';invalid.result.awayGoals=-1;
 const penalty=structuredClone(base);penalty.id='partial-penalty';penalty.result.awayPenalties=4;
 d.fixtures=[base,bad,noResult,future,revoked,invalid,penalty];
 assert.deepEqual(resultsFor(d,'all',now).map(m=>m.id),['ok']);
 assert.ok(unverifiedResultCount(d,'all',now)>0);
 assert.equal(validResult(noResult,d,now),false);
});
test('played matches with only a verified date do not get an invented kickoff time',()=>{
 const d=data(),match=game('date','2027-03-01','uc','la-serena',0,0,{kickoff:null,date:'2027-03-01'});
 assert.ok(validResult(match,d,now));assert.doesNotMatch(fixtureDateLabel(match),/\d\d:\d\d/);
 match.date='2027-03-02';assert.equal(validResult(match,d,now),false);
});
test('official rankings and points are preserved, even when points differ from basic match arithmetic',()=>{
 const d=data();const t=table([row(2,'uc',-1),row(1,'la-serena',1)]);
 d.standings['liga-primera']={status:'published',tables:[t]};
 const out=standingsFor(d,'liga-primera',now);
 assert.equal(out.status,'published');assert.deepEqual(out.tables[0].rows.map(x=>x.team),['la-serena','uc']);
 assert.equal(out.tables[0].rows[1].points,-1);
 assert.equal(t.rows[0].team,'uc','source order must not be mutated');
 assert.equal(standingsFor(d,'copa-chile',now).status,'pending');
});
test('inconsistent, duplicate, incomplete-as-complete or unofficial standings are never shown as official',()=>{
 const d=data(),good=table([row(1,'la-serena',2),row(2,'uc',1)]);
 assert.ok(validStandingTable(good,d,now));
 assert.equal(validStandingTable({...good,source:'https://example.com/standings'},d,now),false);
 assert.equal(validStandingTable({...good,rows:[row(1,'uc',1),row(1,'la-serena',1)]},d,now),false);
 assert.equal(validStandingTable({...good,rows:[row(3,'uc',1),row(8,'la-serena',1)]},d,now),false);
 assert.equal(validStandingTable({...good,rows:[row(1,'uc',1),row(2,'la-serena',1,{played:2})]},d,now),false);
 assert.equal(validStandingTable({...good,rows:[row(1,'la-serena',1)]},d,now),false);
 assert.ok(validStandingTable({...good,coverage:'partial',rows:[row(3,'uc',1,{played:null,wins:null,draws:null,losses:null,goalsFor:null,goalsAgainst:null,goalDifference:null})]},d,now));
 d.standings['liga-primera']={status:'published',tables:[{...good,source:'https://example.com/standings'}]};
 assert.equal(standingsFor(d,'liga-primera',now).status,'pending');
});
class Element{
 constructor(tag='div'){this.tagName=tag;this.className='';this.children=[];this._text='';this.attrs={}}
 set textContent(s){this._text=String(s);this.children=[]}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this._text='';this.children=children}
 setAttribute(k,v){this.attrs[k]=String(v)}
}
const walk=(n,fn)=>[...(fn(n)?[n]:[]),...n.children.flatMap(c=>walk(c,fn))];
test('populated competition UI displays score, recent form, links, UC highlight and unknown data without inventing values',()=>{
 const previous=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const d=data(),root=new Element(),standings=new Element();
  d.fixtures=[game('one','2027-03-01','uc','la-serena',2,1),game('two','2027-03-02','la-serena','uc',1,1)];
  d.standings['liga-primera']={status:'published',tables:[table([row(1,'la-serena',5),row(2,'uc',3,{goalsFor:null,goalsAgainst:null,goalDifference:null})])]};
  renderResults(root,d,'all',now);renderStandings(standings,d,'liga-primera',now);
  assert.match(root.textContent,/1 – 1/);assert.match(root.textContent,/Ver resultados anteriores/);assert.equal(walk(root,n=>n.className==='result-card').length,2);
  assert.equal(walk(root,n=>n.tagName==='a'&&n.href===source).length,2);
  const uc=walk(standings,n=>n.className==='standing-uc');assert.equal(uc.length,1);assert.match(uc[0].textContent,/Universidad Católica/);assert.match(uc[0].textContent,/—/);
  renderResults(root,d,'copa-chile',now);assert.match(root.textContent,/Sin resultados oficiales incorporados/);assert.equal(walk(root,n=>n.className==='result-card').length,0);
  d.standings.sudamericana={status:'not_applicable',phase:'Primera fase',source:'https://gol.conmebol.com/sudamericana/es/noticias/example',tables:[]};
  renderStandings(standings,d,'sudamericana',now);assert.match(standings.textContent,/Sin tabla en esta fase/);assert.equal(walk(standings,n=>n.tagName==='table').length,0);
 }finally{globalThis.document=previous}
});

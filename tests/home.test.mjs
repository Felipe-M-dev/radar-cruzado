import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {countdownFor} from '../public/home.mjs';
import {calendarData} from '../public/calendar-data.mjs';

const exact=calendarData.fixtures.find(m=>m.status==='scheduled');
const example={status:'scheduled',kickoff:'2027-02-25T22:00:00Z',source:'https://www.conmebol.com/fixture/example/'};
const start=Date.parse(example.kickoff);

test('countdown uses UTC elapsed time, floors minutes and excludes kickoff itself',()=>{
  assert.deepEqual(countdownFor(example,start-((2*24+5)*60+37)*60000-999),{days:2,hours:5,minutes:37,underMinute:false});
  assert.deepEqual(countdownFor(example,start-59999),{days:0,hours:0,minutes:0,underMinute:true});
  assert.equal(countdownFor(example,start),null);
  assert.equal(countdownFor(example,start+1),null);
  assert.equal(countdownFor(example,NaN),null);
  if(exact)assert.ok(countdownFor(exact,Date.parse(exact.kickoff)-3600000));
});
test('countdown never assigns a kickoff to partial, postponed, cancelled or unofficial fixtures',()=>{
  for(const status of ['date_only','weekend','undated','postponed','cancelled','played',undefined]){
    assert.equal(countdownFor({...example,status},start-100000),null,status);
  }
  for(const kickoff of [null,'2027-02-25','2027-02-25T19:00:00','2027-02-30T22:00:00Z']){
    assert.equal(countdownFor({...example,kickoff},start-100000),null,kickoff);
  }
  for(const source of [null,'https://redgol.cl/nota','https://www.conmebol.com.ejemplo.cl/fixture','https://www.conmebol.com/']){
    assert.equal(countdownFor({...example,source},start-100000),null,source);
  }
  assert.equal(countdownFor(null,start),null);
});
test('photographic landing uses local responsive WebP with accessible exact attribution and intact controls',()=>{
  const read=file=>readFileSync(new URL('../public/'+file,import.meta.url));
  const html=read('index.html').toString(),css=read('styles.css').toString();
  const home=html.split('id="view-inicio"')[1].split('id="view-plantilla"')[0];
  assert.match(home,/srcset="media\/claro-arena-640\.webp 640w, media\/claro-arena\.webp 1000w"/);
  assert.match(home,/alt="Vista aérea nocturna del Claro Arena durante el partido inaugural"/);
  assert.match(home,/class="hero-credit"[\s\S]*?Beto Comunicaciones[\s\S]*?creativecommons.org\/licenses\/by-sa\/4.0\//);
  assert.match(home,/<details class="hero-credit">\s*<summary aria-label="Créditos de la fotografía"/);
  assert.match(home,/id="install-help"/);
  assert.equal(html.match(/<footer>[\s\S]*?<\/footer>/)[0],'<footer><strong>DATOS CRUZADOS</strong><span>Proyecto independiente. No afiliado a Cruzados SADP.</span></footer>');
  assert.doesNotMatch(html,/id="footer-date"|Código en GitHub/);

  assert.match(home,/href="#calendario"/);
  assert.match(home,/href="#plantilla"/);
  assert.ok(home.indexOf('id="next-match"')<home.indexOf('id="count-official"'));
  for(const file of ['media/claro-arena.webp','media/claro-arena-640.webp']){
    const bytes=read(file);assert.equal(bytes.toString('ascii',0,4),'RIFF');
    assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<200000);
  }
  assert.ok(read('media/claro-arena-640.webp').length<read('media/claro-arena.webp').length);
  assert.match(read('media/README.md').toString(),/CC BY-SA 4.0/);
  assert.match(css,/\.nav nav\{[\s\S]*?overflow-x:auto/);
});

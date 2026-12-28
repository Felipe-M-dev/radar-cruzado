import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyRoute,routeForHash,routes} from '../public/navigation.mjs';

test('eight routes and legacy links select exactly one page, preserving filters',()=>{
  const ids=Object.fromEntries(routes.map(r=>['view-'+r,{hidden:false}]));
  ids['historial-liga']={open:false};ids['player-search']={value:'Zampedri'};
  const links=routes.map(r=>({href:'#'+r,attrs:{},getAttribute(){return this.href},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}}));
  const cases=[...routes.map(r=>['#'+r,r]),['','inicio'],['#desconocido','inicio'],['#%','inicio'],['#constructor','inicio'],['#analisis-previo','analisis'],['#enfrentamientos','historico'],['#historial-liga','historico'],['#calendario','competicion'],['#recomendaciones','plantilla']];
  for(const [hash,expected] of cases){
    assert.equal(applyRoute(hash,id=>ids[id],links).page,expected);
    assert.deepEqual(routes.filter(r=>!ids['view-'+r].hidden),[expected]);
    assert.deepEqual(links.filter(a=>a.attrs['aria-current']==='page').map(a=>a.href),['#'+expected]);
    assert.equal(ids['player-search'].value,'Zampedri');
  }
  assert.equal(ids['historial-liga'].open,true);
  assert.deepEqual(routeForHash('#analisis-previo'),{page:'analisis',target:'analisis-previo'});
});

test('all eight page wrappers have unique IDs, labelled headings and one initial visible view',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  const wrappers=[...html.matchAll(/<section class="page-view" id="view-([^"]+)" aria-labelledby="([^"]+)"([^>]*)>/g)];
  assert.deepEqual(wrappers.map(m=>m[1]),routes);
  assert.deepEqual(wrappers.filter(m=>!m[3].includes('hidden')).map(m=>m[1]),['inicio']);
  for(const m of wrappers)assert.ok(ids.includes(m[2]));
  const nav=html.match(/<nav aria-label="Secciones">([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...nav.matchAll(/href="#([^"]+)"/g)].map(m=>m[1]),routes);
  for(const id of ['enfrentamientos','historial-liga','analisis-previo','calendario','recomendaciones'])assert.ok(ids.includes(id));
});

test('original DC monogram has vector master and square local raster icons',()=>{
  const svg=readFileSync(new URL('../public/logo.svg',import.meta.url),'utf8');
  assert.match(svg,/viewBox="0 0 512 512"/);
  assert.match(svg,/fill="#003da5"/);
  assert.match(svg,/fill="#d71920" stroke="#fff"/);
  for(const [file,size] of [['favicon.png',512],['apple-touch-icon.png',180]]){
    const b=readFileSync(new URL('../public/'+file,import.meta.url));
    assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
    assert.equal(b.readUInt32BE(16),size);assert.equal(b.readUInt32BE(20),size);
  }
});

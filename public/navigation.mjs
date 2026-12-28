// Native hash routes: no server rewrites or replacement of existing deep links.
export const routes=Object.freeze(['inicio','plantilla','mercado','competicion','estadisticas','analisis','historico','noticias']);
const aliases=Object.freeze({
  'analisis-previo':'analisis',
  'enfrentamientos':'historico',
  'historial-liga':'historico',
  'calendario':'competicion',
  'recomendaciones':'plantilla'
});
export function routeForHash(hash=''){
  const key=String(hash).replace(/^#/,'');
  if(routes.includes(key))return {page:key,target:null};
  if(Object.hasOwn(aliases,key))return {page:aliases[key],target:key};
  return {page:'inicio',target:null};
}
export function applyRoute(hash,getElementById,navLinks){
  const route=routeForHash(hash);
  for(const page of routes)getElementById('view-'+page).hidden=page!==route.page;
  for(const link of navLinks){
    if(routeForHash(link.getAttribute('href')).page===route.page)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if(route.target==='historial-liga')getElementById(route.target).open=true;
  return route;
}

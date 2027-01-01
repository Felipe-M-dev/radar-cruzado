// Curated Wikimedia Commons portraits, independent from the regenerated API index.
// IDs are canonical coach identities, never matched by name.
const entries=[
 [834,'Ariel_holan.jpg','Fobaledit','2026-12-07','by/4.0',''],
 [647,'Daniel_Garnero_2012.png','Télam','2012-07-16','by/3.0',''],
 [510,'Universidad_Católica_-_Rosario_Central_20190313_07.jpg','Carlos Figueroa Rojas','2019-03-13','by-sa/4.0',''],
 [15509,'CRISTIAN_PAULUCCI.jpg','Galan Manchego','2023-03-13','by-sa/4.0',''],
 [17211,'Rodrigo_Valenzuela_Universidad_Católica_v_Coquimbo_Unido_20230723_01.jpg','Carlos yo','2023-07-23','by-sa/4.0','50% 15%'],
 [14333,'Nicolas_Nuñez.jpg','Fipinche','2007-11-14','by/3.0','50% 15%']
];
export const coachPortraitReferences=Object.freeze(Object.fromEntries(entries.map(([id,file,author,date,license,position])=>[id,Object.freeze({
 src:'historical-coaches/reference/'+id+'.png',
 title:file.replaceAll('_',' '),
 author,date,
 source:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file),
 license:'CC '+license.replace('/',' ').toUpperCase(),
 licenseUrl:'https://creativecommons.org/licenses/'+license+'/',
 position,
 changes:(id===510||id===17211?'Versión reducida de Commons; ':'')+'copia PNG y encuadre circular en pantalla.'
})])));
export function coachPortrait(coach){
 // Preserve already accepted provider images; fill only absent portraits.
 if(coach.photo)return {src:coach.photo,provider:'API-Football'};
 return coachPortraitReferences[coach.id]??null;
}

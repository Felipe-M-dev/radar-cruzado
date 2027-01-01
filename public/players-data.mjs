import {historicalMediaPhoto} from './historical-media.mjs';
import {managedPlayerPhotos} from './player-portraits-managed.mjs';
import {historicalPortraits2024} from './historical-portraits-2024.mjs';
import {apiProfileData} from './api-profile-data.mjs';
const originalPlayerPhotos = {
  zampedri: { photo: "players/zampedri.webp", photoSource: "https://commons.wikimedia.org/wiki/File:Fernando_Zampedri_Universidad_Cat%C3%B3lica_v_Coquimbo_Unido_20230723_01.jpg", photoAuthor: "Carlos yo", photoLicense: "CC BY-SA 4.0", photoChanges: "Imagen redimensionada y comprimida a WebP." },
  ampuero: {"photo": "players/ampuero.webp", "photoSource": "https://commons.wikimedia.org/wiki/Special:Redirect/page/140937771", "photoAuthor": "Carlos yo", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  montes: {"photo": "players/montes.webp", "photoSource": "https://commons.wikimedia.org/wiki/Special:Redirect/page/140937782", "photoAuthor": "Carlos yo", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  pavez: {"photo": "players/pavez.webp", "photoSource": "https://commons.wikimedia.org/wiki/Special:Redirect/page/140843527", "photoAuthor": "Carlos yo", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  martinez: {"photo": "players/martinez.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:Jimmy_Mart%C3%ADnez_Uni%C3%B3n_Espa%C3%B1ola_v_Huachipato_20230812_01.jpg", "photoAuthor": "Carlos yo", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  cuevas: {"photo": "players/cuevas.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:Cristi%C3%A1n_Cuevas_Universidad_Cat%C3%B3lica_v_Coquimbo_Unido_20230723_01.jpg", "photoAuthor": "Carlos yo", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  ruiz: {"photo": "players/ruiz.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:Pablo_Ru%C3%ADz.jpg", "photoAuthor": "Keiteay", "photoLicense": "CC BY 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  palavecino: {"photo": "players/palavecino.webp", "photoSource": "https://commons.wikimedia.org/wiki/Special:Redirect/page/77409807", "photoAuthor": "Carlos Figueroa Rojas", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  salinas: {"photo": "players/salinas.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:Francisco_Salinas_Everton_v_Uni%C3%B3n_La_Calera_20230716_02.jpg", "photoAuthor": "Carlos yo", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Imagen redimensionada y comprimida a WebP."},
  medel: {"photo": "players/medel.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:Gary_Medel_Chile.JPG", "photoAuthor": "jikatu (Jimmy Baikovicius)", "photoLicense": "CC BY-SA 2.0", "photoChanges": "Fotografía de 2011; recortada, redimensionada y comprimida a WebP."},
  zuqui: {"photo": "players/zuqui.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:InddelVal-Boca_(5).jpg", "photoAuthor": "Agencia de Noticias ANDES", "photoLicense": "CC BY-SA 2.0", "photoChanges": "Fotografía de 2016; recortada, redimensionada y comprimida a WebP."},
  mena: {"photo": "players/mena.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:Eugenio_Mena_Footballteam_of_Chile_-_Spain_vs._Chile,_10th_September_2013_(cropped).jpg", "photoAuthor": "Fanny Schertzer", "photoLicense": "CC BY-SA 3.0", "photoChanges": "Fotografía de 2013; recortada, redimensionada y comprimida a WebP."},
  farias: {"photo": "players/farias.webp", "photoSource": "https://commons.wikimedia.org/wiki/File:Agust%C3%ADn_Far%C3%ADas_Palestino_v_Deportes_Copiap%C3%B3_20230730_01.jpg", "photoAuthor": "Carlos yo", "photoLicense": "CC BY-SA 4.0", "photoChanges": "Fotografía de 2023; recortada, redimensionada y comprimida a WebP."},
};

// Reuse a historical asset in any UC season only through a previously
// accepted provider-to-local identity. Never infer from an abbreviated name.
export function historicalPhotoAliases(historical=historicalPortraits2024,records=apiProfileData.records){
 const links=new Map(), ambiguous=new Set();
 for(const r of records){
  const id=r.link?.localId;
  if(r.link?.status!=='linked'||typeof id!=='string'||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(id)||!Number.isSafeInteger(r.id)||r.id<=0)continue;
  const ref=Object.hasOwn(historical,r.id)?historical[r.id]:null;
  if(ref?.photo!=='players/historical-2024/'+r.id+'.webp')continue;
  if(links.has(id)&&links.get(id)!==ref){ambiguous.add(id);continue}
  links.set(id,ref);
 }
 return Object.fromEntries([...links].filter(([id])=>!ambiguous.has(id)));
}
export function providerMediaAliases(records,mediaIndex){
 const ids=new Map();
 for(const r of records){
  const id=r.link?.localId;
  if(r.link?.status!=='linked'||typeof id!=='string'||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(id)||!Number.isSafeInteger(r.id)||r.id<=0)continue;
  if(!ids.has(id))ids.set(id,new Set());
  ids.get(id).add(r.id);
 }
 const result={};
 for(const [id,candidates] of ids){
  if(candidates.size!==1)continue;
  const photo=historicalMediaPhoto([...candidates][0],mediaIndex);
  if(photo)result[id]=photo;
 }
 return result;
}
export function mergedPlayerPhotos(historical=historicalPortraits2024,managed=managedPlayerPhotos,original=originalPlayerPhotos,records=apiProfileData.records,mediaIndex){
 return {...providerMediaAliases(records,mediaIndex),...historicalPhotoAliases(historical,records),...managed,...original};
}
// Existing local photographs take precedence without duplicating new files.
export const playerPhotos = mergedPlayerPhotos();

export function photoLicenseUrl(license){
 if(license==='CC0 1.0')return 'https://creativecommons.org/publicdomain/zero/1.0/';
 const match=typeof license==="string"&&license.match(/^CC (BY(?:-SA)?) (2\.0|3\.0|4\.0)$/);
 return match?"https://creativecommons.org/licenses/"+match[1].toLowerCase()+"/"+match[2]+"/":null;
}

// The provider distributes the portrait; it is not necessarily the author.
export function photoCreditLabel(photo){
 return photo?.photoProvider?'Referencia: '+photo.photoProvider+' · '+(photo.photoAuthor||'Autor no identificado'):(photo?.photoAuthor||'Fuente original');
}

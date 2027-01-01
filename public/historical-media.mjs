import {historicalMedia} from './historical-media-index.mjs';
const extension=(kind,id,index)=>Number.isSafeInteger(id)&&id>0&&Object.hasOwn(index[kind]??{},id)&&['png','jpg'].includes(index[kind][id])?index[kind][id]:null;
export function historicalMediaPhoto(id,index=historicalMedia){
 const ext=extension('players',id,index);
 return ext?{photo:'players/provider-history/'+id+'.'+ext,photoSource:'https://media.api-sports.io/football/players/'+id+'.png',photoProvider:'API-Football',photoAuthor:'Autor no identificado',photoLicense:'Derechos de terceros no verificados',photoTerms:'https://www.api-football.com/terms',photoChanges:'Retrato de referencia del proveedor; temporada e identidad visual no contrastadas individualmente.'}:null;
}
export function historicalMediaCrest(id,index=historicalMedia){
 const ext=extension('teams',id,index);
 return ext?'crests/api-'+id+'.'+ext:null;
}

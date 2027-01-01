// Normalize the countries present in the historical coach archive for display only.
// Preserve unknown values and never use place of birth as nationality.
const countries=[
 ['CL','Chile'],['AR','Argentina'],['UY','Uruguay'],['BR','Brasil','Brazil'],
 ['PT','Portugal'],['ES','España','Spain'],['VE','Venezuela'],['PY','Paraguay'],
 ['CO','Colombia'],['PE','Perú','Peru'],['BO','Bolivia'],['CR','Costa Rica'],
 ['PS','Palestina','Palestine']
];
const normalize=value=>String(value??'').trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const byName=new Map();
for(const [code,label,...aliases] of countries){
 const info=Object.freeze({code,label,flag:'flags/'+code.toLowerCase()+'.png'});
 for(const name of [code,label,...aliases])byName.set(normalize(name),info);
}
export function nationalityInfo(value){
 const label=String(value??'').trim();
 return label?(byName.get(normalize(label))??{code:null,label,flag:null}):null;
}
export function sameCountry(a,b){
 if(!a||!b)return false;
 const x=nationalityInfo(a),y=nationalityInfo(b);
 if(!x||!y)return false;
 return x.code&&y.code?x.code===y.code:normalize(x.label)===normalize(y.label);
}

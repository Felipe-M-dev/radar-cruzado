// Contemporary lineup reports, scoped to exact match and team IDs. Starter
// identities must match the archive exactly before using a reported shape.
// Text reports corroborate lines, not exact pitch coordinates. Left/right
// ordering here is an estimate (teams attack towards the top).
const report=(label,url)=>({label,url});
const temuco=report('La Tercera · crónica y ficha','https://www.latercera.com/el-deportivo/noticia/la-uc-abraza-la-estrella-13-sur/427434/');
const classic=report('Cooperativa · oncenas confirmadas','https://www.cooperativa.cl/noticias/deportes/futbol/liga-de-primera/universidad-catolica-y-colo-colo-protagonizan-el-clasico-175-en-san/2018-09-30/072723.html');
const super19=report('ANFP · memoria y once inicial','https://www.anfp.cl/?jet_download=9709a3d50c40172afee6952ce6416cf49c60464a#page=42');
const super19Shape=report('RedGol · mediapuntas y once inicial','https://redgol.cl/ucatolica/Formacion-Universidad-Catolica-repetira-la-oncena-ganadora-del-clasico-este-sabado-en-la-final-de-Supercopa-ante-Palestino-20190322-0026.html');
const wanderers=report('AS · formación confirmada','https://chile.as.com/chile/2020/01/26/futbol/1580042540_078436.html?outputType=amp');
const iquique=report('ADN · once inicial','https://www.adnradio.cl/futbol/2020/02/21/universidad-catolica-ya-tiene-formacion-para-enfrentar-a-deportes-iquique.html');
const super20=report('AS · formaciones del partido','https://chile.as.com/chile/2021/03/21/futbol/1616354435_171278.html');
const everton=report('24 Horas · formaciones','https://www.24horas.cl/deportes/futbol-nacional/everton-vs-u-catolica-horario-formaciones-y-donde-ver-el-partido-por-el-campeonato-nacional-5089022');
const evertonMatch=report('Infobae · crónica y alineaciones','https://www.infobae.com/america/agencias/2021/12/03/u-catolica-enfrenta-a-everton-buscando-seguir-en-la-cima-de-la-tabla/');
const super21=report('Memoria Ñublense · once inicial','https://www.cmfchile.cl/sitio/aplic/serdoc/ver_sgd.php?s567=8cf1d86b4f97a53969b06e331fa96812VFdwQmVVMXFRVEZOUkVVelQxUkJkMDVCUFQwPQ%3D%3D&secuencia=-1&t=1699313028#page=45');
const super21Shape=report('Radio Sago · esquema de referencia','https://www.radiosago.cl/hoy-habra-campeon-asi-formaran-la-uc-y-nublense-en-la-definicion-de-la-supercopa/');
const super22=report('AS · formaciones confirmadas','https://chile.as.com/chile/2022/01/23/futbol/1642968782_596309.html?outputType=amp');
const super22Shape=report('RedGol · centrales y ataque','https://redgol.cl/amp/chile/Formacion-de-Universidad-Catolica-en-la-Supercopa-ante-Colo-Colo-20220123-0064.html');
const coquimbo=report('AS · once inicial del encuentro','https://chile.as.com/chile/2022/02/05/futbol/1644100634_485571.html');
const colo22=report('AS · laterales y mediapunta','https://chile.as.com/futbol/formacion-probable-de-u-catolica-ante-colo-colo-por-el-clasico-n/');
const copa22=report('AS · once confirmado Copa Chile','https://chile.as.com/futbol/formacion-probable-de-u-catolica-ante-u-de-chile-por-el-clasico-universitario-de-la-copa-chile-n/');
const entry=(rows,sources)=>({formation:rows.slice(1).map(r=>r.length).join('-'),rows,sources,allowFormationChange:true});
export const historicalReportedLineups={
 // 2018 title decider. Reports differ on the exact depth of the midfield;
 // the shape below follows the lines of the post-match report.
 81534:{
  2994:entry([[11346],[11732,11365,11353,11356],[11359,11371,11360],[11435,11376,11364]],[temuco]),
  2317:entry([[12062],[80793,11659,12065,11532],[12089,11804,74912,51668],[11712,12093]],[temuco])
 },
 81582:{
  2994:entry([[11346],[80794,11365,11353,11354],[11359,11371],[11367,11360,11364],[11376]],[classic]),
  2315:entry([[11412],[11417,11414,11422],[6605,44435,11425,2555],[11430],[11434,6188]],[classic])
 },
 362353:{2994:entry([[11346],[11349,11365,11352,11354],[11359,11363],[11369,11368,11364],[11376]],[super19,super19Shape])},
 317500:{2994:entry([[11346],[6504,11352,11365,11364],[11359,11371,11360],[11369,6529,35956]],[wanderers])},
 320893:{2994:entry([[11346],[6504,11352,11365,11364],[11359,11371,11368],[11369,6529,35956]],[iquique])},
 679644:{
  2994:entry([[11346],[6504,11352,11764,11364],[11359,11371,11393],[201909,6529,35956]],[super20]),
  2315:entry([[2548],[11421,67896,11415,201910],[11426,11363,11424],[194906,2565,11432]],[super20])
 },
 688307:{
  2994:entry([[11690],[6504,11352,11353,11364],[11359,11371,195121],[143574,6529,11377]],[everton,evertonMatch]),
  2325:entry([[92808],[237074,11530,11414,27591],[11643,11828,11638],[190475,51648,11640]],[everton,evertonMatch])
 },
 812433:{2994:entry([[11690],[6504,11352,11353,11757],[11359,11371,11393],[143574,6529,11377]],[super21,super21Shape])},
 821011:{
  2994:entry([[11690],[6504,11352,11764,11364],[51260,11543,195121],[143574,6529,11377]],[super22,super22Shape]),
  2315:entry([[2548],[11421,67896,6259,2555],[6511,2559,11363],[11426,6326,194906]],[super22])
 },
 828395:{2994:entry([[11690],[6504,11353,11764,11364],[51260,11371,11393],[143574,6529,11377]],[coquimbo])},
 828465:{2994:entry([[11690],[6504,11757,11764,11356],[51260,11393],[7599,47390,11364],[6529]],[colo22])},
 958810:{2994:entry([[11346],[6504,11764,8528,1344],[11359,11371,11368],[201909,6529,11364]],[copa22])}
};
// Habitual role evidence only: a player may occupy a different slot in
// another fixture. The source's lines and conventional bands are a guide.
export const additionalRoleEvidence={
 2018:{2994:{roles:{11354:['RB'],80794:['LB'],11371:['DM','CM']},sources:[classic,temuco]}},
 2019:{2994:{roles:{11349:['LB'],11354:['RB'],11352:['CB'],11365:['CB'],11363:['DM','CM'],11359:['CM','DM'],11368:['AM','CM'],11364:['RW','RM','RB'],11369:['LW','AM'],11376:['CF']},sources:[super19,super19Shape]}},
 2020:{2994:{roles:{6504:['LB','CB'],11352:['CB'],11365:['CB'],11364:['RB','RW','RM'],11371:['DM','CM'],11359:['CM','DM'],11368:['CM','AM'],11360:['AM','CM'],6529:['CF'],11369:['LW','AM'],35956:['RW','WF'],11764:['CB'],11393:['CM'],201909:['WF']},sources:[wanderers,iquique,super20]}},
 2021:{2994:{roles:{6504:['LB','CB'],11352:['CB'],11353:['CB'],11757:['RB','CB'],11364:['RB','RW','RM'],11371:['DM','CM'],11359:['CM','DM'],11393:['CM'],195121:['CM','AM'],6529:['CF'],11377:['RW','CF'],143574:['LW','WF']},sources:[everton,evertonMatch,super21,super21Shape]}},
 2022:{2994:{roles:{6504:['LB','CB'],11352:['CB'],11353:['CB'],11764:['CB'],11757:['CB','RB'],11356:['RB','LB'],11364:['RB','RW','RM'],1344:['RB'],8528:['CB'],11371:['DM','CM'],11543:['DM','CM'],51260:['CM','AM'],195121:['CM','AM'],11393:['CM'],11359:['CM','DM'],11368:['AM','CM'],47390:['AM','WF'],7599:['LW','LB'],6529:['CF'],11377:['RW','CF'],143574:['LW','WF'],201909:['WF']},sources:[super22,super22Shape,coquimbo,colo22,copa22]}}
};

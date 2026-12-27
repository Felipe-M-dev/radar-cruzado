// Positional evidence, independent of market status. Reviewed 2026-12-27.
// Editorial ranks are selection preferences, not measured ability.
const tm=(slug,id)=>'https://www.transfermarkt.es/'+slug+'/profil/spieler/'+id;
export const positionEvidence={
  palavecino:{primary:'MO',secondary:['EI','MC'],source:tm('matias-palavecino',657219)},
  metilli:{primary:'MO',secondary:['ED','EI'],source:'https://www.transfermarkt.com.ar/francisco-gonzalez-metilli/profil/spieler/442679'},
  giani:{primary:'EI',secondary:['MO','ED'],source:'https://www.transfermarkt.com/justo-giani/profil/spieler/539164'},
  martinez:{primary:'MC',secondary:['MO','MCD'],source:tm('jimmy-martinez',366142)},
  ruiz:{primary:'MC',secondary:['MCD','LI'],source:'https://www.transfermarkt.com/pablo-ruiz/profil/spieler/401580'},
  valencia:{primary:'MCD',secondary:['MC'],source:tm('jhojan-valencia',388289)},
  corral:{primary:'EI',secondary:['ED'],source:'https://www.transfermarkt.com/diego-corral/profil/spieler/1113154'}
};
export function withPositions(player){
 const evidence=Object.hasOwn(positionEvidence,player.id)?positionEvidence[player.id]:null;
 if(!evidence)return player;
 const roles=[...new Set([...player.roles,evidence.primary,...evidence.secondary])];
 const ranks={...player.ranks};
 for(const role of roles)if(ranks[role]==null)ranks[role]=role===evidence.primary?95:65;
 return {...player,roles,ranks};
}
export function enrichPlayers(players){return players.map(withPositions)}

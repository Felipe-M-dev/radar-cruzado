// Only an exact future kickoff from an official source can have a countdown.
import {validKickoff} from './calendar.mjs';
import {officialSportSource} from './competition.mjs';

export function countdownFor(match,now=Date.now()){
  if(match?.status!=='scheduled'||!validKickoff(match.kickoff)||!officialSportSource(match.source)||!Number.isFinite(now))return null;
  const remaining=Date.parse(match.kickoff)-now;
  if(remaining<=0)return null;
  const total=Math.floor(remaining/60000);
  return {days:Math.floor(total/1440),hours:Math.floor(total%1440/60),minutes:total%60,underMinute:total===0};
}

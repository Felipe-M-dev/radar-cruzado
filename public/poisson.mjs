const near=(a,b)=>Math.abs(a-b)<1e-9;
function poissonMass(lambda){
 let p=Math.exp(-lambda),sum=p;
 const values=[p];
 // At the allowed range the discarded probability is negligible; explicitly bound the tail.
 for(let k=1;k<=160&&1-sum>1e-13;k++){p*=lambda/k;values.push(p);sum+=p}
 return values;
}
export function poissonOutcomes(uc,rival){
 if(![uc,rival].every(n=>Number.isFinite(n)&&n>=0&&n<=20))return null;
 const a=poissonMass(uc),b=poissonMass(rival);let win=0,draw=0,loss=0;
 for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
  const p=a[i]*b[j];if(i>j)win+=p;else if(i===j)draw+=p;else loss+=p;
 }
 const total=win+draw+loss;
 if(!near(total,1))return null;
 return {win:win/total,draw:draw/total,loss:loss/total};
}
export function roundedProbabilities(prob){
 if(!prob)return null;
 const keys=['win','draw','loss'];
 if(!keys.every(k=>Number.isFinite(prob[k])&&prob[k]>=0&&prob[k]<=1)||!near(keys.reduce((n,k)=>n+prob[k],0),1))return null;
 const raw=keys.map(k=>prob[k]*100),rounded=raw.map(Math.floor);
 const order=raw.map((v,i)=>({i,fraction:v-rounded[i]})).sort((a,b)=>b.fraction-a.fraction||a.i-b.i);
 const remaining=100-rounded.reduce((n,v)=>n+v,0);
 for(let i=0;i<remaining;i++)rounded[order[i].i]++;
 return Object.fromEntries(keys.map((k,i)=>[k,rounded[i]]));
}

export type RuleStatus='confirmed'|'extracted'|'inferred'|'missing'|'conflicting'|'unsupported';
export type Rule={id:string; label:string; value:string; source:string; status:RuleStatus};
export type Draft={name:string; narrative:string; artifacts:string[]; rules:Rule[]; approved:boolean};

const patterns=[
  {id:'universe',label:'Universe', rx:/nifty\s*500/i, value:'Nifty 500'},
  {id:'lookback',label:'Lookback', rx:/(\d+)\s*[- ]?(month|months|m)\b/i, value:(m:RegExpMatchArray)=>`${m[1]} months`},
  {id:'selection',label:'Portfolio size',rx:/top\s*(\d+)/i,value:(m:RegExpMatchArray)=>`Top ${m[1]}`},
  {id:'rebalance',label:'Rebalancing',rx:/\b(monthly|quarterly|weekly|annually)\b/i,value:(m:RegExpMatchArray)=>m[1][0].toUpperCase()+m[1].slice(1)},
  {id:'weighting',label:'Weighting',rx:/equal(?:ly)?\s*weight(?:ed|ing)?/i,value:'Equal weight'},
  {id:'momentum',label:'Signal',rx:/\bmomentum\b/i,value:'Momentum'},
  {id:'fip',label:'Behavioural signal',rx:/\b(?:fip|frog in the pan)\b/i,value:'FIP'}
];

export function extractDraft(narrative:string, artifacts:string[]):Draft {
  const rules:Rule[]=[];
  for(const p of patterns){
    const m=narrative.match(p.rx);
    if(m){const value=typeof p.value==='function'?p.value(m):p.value; rules.push({id:p.id,label:p.label,value,source:'User description',status:'extracted'});}
  }
  for(const required of [
    ['universe','Universe'],['selection','Portfolio size'],['rebalance','Rebalancing'],['weighting','Weighting']
  ]) if(!rules.some(r=>r.id===required[0])) rules.push({id:required[0],label:required[1],value:'Not specified',source:'None',status:'missing'});
  return {name:'User-defined equity strategy',narrative,artifacts,rules,approved:false};
}

export function readiness(d:Draft){
  const blockers=d.rules.filter(r=>['missing','conflicting','unsupported'].includes(r.status));
  return {ready:blockers.length===0,blockers};
}

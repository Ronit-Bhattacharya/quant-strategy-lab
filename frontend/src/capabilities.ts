import type { Indicator, IndicatorType, StrategyDefinitionV1 } from './sdl';

export type PriceBar = {
  date: string;
  close: number;
  adjustedClose?: number;
  volume?: number;
};

export type IndicatorRequest = {
  indicator: Indicator;
  bars: PriceBar[];
};

export type IndicatorResult = {
  indicatorId: string;
  type: IndicatorType;
  value: number;
  asOf: string;
  observations: number;
  method: string;
};

export type CapabilityDefinition = {
  name: IndicatorType;
  description: string;
  requiredParameters: string[];
  minimumObservations: (parameters: Record<string, string | number | boolean>) => number;
  calculate: (request: IndicatorRequest) => IndicatorResult;
};

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const positiveInt = (v: unknown, label: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${label} must be a positive integer.`);
  return n;
};

function sortedBars(bars: PriceBar[]) {
  const out = bars
    .filter(b => b.date && finite(b.adjustedClose ?? b.close) && (b.adjustedClose ?? b.close) > 0)
    .slice()
    .sort((a,b) => a.date.localeCompare(b.date));
  if (!out.length) throw new Error('No valid positive price observations.');
  return out;
}
function prices(bars: PriceBar[]) { return sortedBars(bars).map(b => b.adjustedClose ?? b.close); }
function returns(xs: number[]) {
  const r:number[]=[];
  for(let i=1;i<xs.length;i++) r.push(xs[i]/xs[i-1]-1);
  return r;
}
function sampleStd(xs:number[]) {
  if(xs.length<2) throw new Error('At least two returns are required for volatility.');
  const mean=xs.reduce((a,b)=>a+b,0)/xs.length;
  return Math.sqrt(xs.reduce((s,x)=>s+(x-mean)**2,0)/(xs.length-1));
}
function result(req:IndicatorRequest,value:number,method:string,obs:number):IndicatorResult {
  const b=sortedBars(req.bars);
  if(!Number.isFinite(value)) throw new Error('Indicator produced a non-finite value.');
  return {indicatorId:req.indicator.id,type:req.indicator.type,value,asOf:b[b.length-1].date,observations:obs,method};
}
function lookbackObs(p:Record<string,string|number|boolean>) {
  const v=positiveInt(p.lookbackValue,'lookbackValue');
  const u=String(p.lookbackUnit||'day');
  if(u==='day') return v;
  if(u==='month') return Math.ceil(v*21);
  if(u==='year') return Math.ceil(v*252);
  throw new Error(`Unsupported lookbackUnit '${u}'.`);
}

const momentum:CapabilityDefinition={
  name:'momentum', description:'Total adjusted-price return over the supplied lookback window.',
  requiredParameters:['lookbackValue','lookbackUnit'], minimumObservations:p=>Math.max(2,lookbackObs(p)),
  calculate:req=>{const x=prices(req.bars); if(x.length<2) throw new Error('Momentum requires at least two prices.'); return result(req,x[x.length-1]/x[0]-1,'total_return',x.length);}
};
const fip:CapabilityDefinition={
  name:'fip', description:'Frog-in-the-Pan persistence: negative-return frequency minus positive-return frequency.',
  requiredParameters:['lookbackValue','lookbackUnit'], minimumObservations:p=>Math.max(3,lookbackObs(p)),
  calculate:req=>{const r=returns(prices(req.bars)); if(!r.length) throw new Error('FIP requires daily returns.'); const eps=Number(req.indicator.parameters.zeroReturnEpsilon ?? 1e-10); let pos=0,neg=0; for(const x of r){if(x>eps)pos++;else if(x<-eps)neg++;} return result(req,(neg-pos)/r.length,'negative_frequency_minus_positive_frequency',r.length);}
};
const sma:CapabilityDefinition={
  name:'sma', description:'Simple moving average.', requiredParameters:['period'], minimumObservations:p=>positiveInt(p.period,'period'),
  calculate:req=>{const n=positiveInt(req.indicator.parameters.period,'period'); const x=prices(req.bars); if(x.length<n)throw new Error(`SMA(${n}) requires ${n} observations.`); const w=x.slice(-n); return result(req,w.reduce((a,b)=>a+b,0)/n,`sma_${n}`,n);}
};
const ema:CapabilityDefinition={
  name:'ema', description:'Exponential moving average with alpha 2/(period+1).', requiredParameters:['period'], minimumObservations:p=>positiveInt(p.period,'period'),
  calculate:req=>{const n=positiveInt(req.indicator.parameters.period,'period'); const x=prices(req.bars); if(x.length<n)throw new Error(`EMA(${n}) requires ${n} observations.`); const w=x.slice(-n); const a=2/(n+1); let e=w[0]; for(let i=1;i<w.length;i++)e=a*w[i]+(1-a)*e; return result(req,e,`ema_${n}`,n);}
};
const rsi:CapabilityDefinition={
  name:'rsi', description:'Wilder RSI.', requiredParameters:['period'], minimumObservations:p=>positiveInt(p.period,'period')+1,
  calculate:req=>{const n=positiveInt(req.indicator.parameters.period,'period'); const x=prices(req.bars); if(x.length<n+1)throw new Error(`RSI(${n}) requires at least ${n+1} observations.`); const d=x.slice(-(n+1)).map((v,i,a)=>i?v-a[i-1]:0).slice(1); const gains=d.map(v=>Math.max(v,0)); const losses=d.map(v=>Math.max(-v,0)); const ag=gains.reduce((a,b)=>a+b,0)/n; const al=losses.reduce((a,b)=>a+b,0)/n; const value=al===0?100:ag===0?0:100-(100/(1+ag/al)); return result(req,value,`rsi_wilder_seed_${n}`,n);}
};
const volatility:CapabilityDefinition={
  name:'volatility', description:'Annualized sample standard deviation of daily returns.', requiredParameters:['lookbackValue','lookbackUnit'], minimumObservations:p=>Math.max(3,lookbackObs(p)),
  calculate:req=>{const r=returns(prices(req.bars)); const ann=sampleStd(r)*Math.sqrt(252); return result(req,ann,'daily_sample_std_annualized_252',r.length);}
};

export const capabilityRegistry:Partial<Record<IndicatorType,CapabilityDefinition>>={momentum,fip,sma,ema,rsi,volatility};

export function resolveCapability(indicator:Indicator){
  const cap=capabilityRegistry[indicator.type];
  if(!cap) throw new Error(`Indicator '${indicator.type}' is not available as a deterministic local capability.`);
  for(const key of cap.requiredParameters) if(indicator.parameters[key]===undefined) throw new Error(`${indicator.type} requires parameter '${key}'.`);
  return cap;
}
export function calculateIndicator(request:IndicatorRequest){
  const cap=resolveCapability(request.indicator);
  const valid=sortedBars(request.bars);
  const needed=cap.minimumObservations(request.indicator.parameters);
  if(valid.length<needed) throw new Error(`${request.indicator.type} needs at least ${needed} valid price observations; received ${valid.length}.`);
  return cap.calculate({...request,bars:valid});
}
export function capabilityAudit(strategy:StrategyDefinitionV1){
  return strategy.indicators.map(indicator=>{
    try{const c=resolveCapability(indicator);return {indicatorId:indicator.id,type:indicator.type,status:'local' as const,capability:c.name};}
    catch(e){return {indicatorId:indicator.id,type:indicator.type,status:'unsupported' as const,message:e instanceof Error?e.message:'Unsupported capability'};}
  });
}

export type SiteActionEffect='read'|'compute'|'write'|'irreversible';
export type SiteAction={name:string;purpose:string;effect:SiteActionEffect;inputSchema:object;outputSchema:object;requiresConfirmation:boolean;handler:(args:any)=>unknown|Promise<unknown>};

export const siteActions=new Map<string,SiteAction>();
export function registerSiteAction(action:SiteAction){if(siteActions.has(action.name))throw new Error(`Site action '${action.name}' is already registered.`);siteActions.set(action.name,action);}
export async function invokeSiteAction(name:string,args:unknown){const a=siteActions.get(name);if(!a)throw new Error(`Unknown site action '${name}'.`);if(a.effect==='write'||a.effect==='irreversible')throw new Error(`Action '${name}' requires runtime-controlled confirmation before invocation.`);return a.handler(args);}

registerSiteAction({
  name:'calculate_indicator', purpose:'Calculate one approved deterministic market indicator from supplied price bars.', effect:'compute', requiresConfirmation:false,
  inputSchema:{type:'object',required:['indicator','bars'],properties:{indicator:{type:'object'},bars:{type:'array',items:{type:'object',required:['date','close'],properties:{date:{type:'string'},close:{type:'number'},adjustedClose:{type:'number'},volume:{type:'number'}}}}}},
  outputSchema:{type:'object',required:['indicatorId','type','value','asOf','observations','method']},
  handler:(args:IndicatorRequest)=>calculateIndicator(args)
});

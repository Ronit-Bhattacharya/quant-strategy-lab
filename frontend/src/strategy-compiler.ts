import type {
  Condition,
  Indicator,
  RankingRule,
  SourceRef,
  StrategyDefinitionV1,
} from './sdl';
import { compileStrategyV1 } from './sdl';

const source = (excerpt:string):SourceRef => ({sourceType:'user',sourceName:'Strategy description',excerpt});
const id = (text:string) => text.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');

function period(text:string, token:string){
  const escaped=token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const m=text.match(new RegExp(`(?:${escaped})\\s*[-( ]?\\s*(\\d+)\\s*(day|days|d|month|months|m)?`, 'i'));
  if(!m)return null;
  return {value:Number(m[1]),unit:(m[2]||'day').toLowerCase().replace(/days?|d$/,'day').replace(/months?|m$/,'month')};
}
function addIndicator(list:Indicator[], indicator:Indicator){if(!list.some(x=>x.id===indicator.id))list.push(indicator)}
function operand(ref:string){return {kind:'indicator' as const,ref};}
function constant(value:number|string|boolean){return {kind:'constant' as const,value};}

export function compileProductionStrategy(text:string):StrategyDefinitionV1{
  const s=compileStrategyV1(text);
  const indicators:Indicator[]=[...s.indicators];
  const filters:Condition[]=[]; const entries:Condition[]=[]; const exits:Condition[]=[];
  const ranking:RankingRule[]=[];

  // PRICE
  if(/\bprice\b/i.test(text)) addIndicator(indicators,{id:'price',type:'price',parameters:{},outputField:'price',provenance:[source('price')]});

  // SMA / EMA / RSI
  for(const kind of ['sma','ema','rsi'] as const){
    const p=period(text,kind);
    if(p){const iid=`${kind}_${p.value}`;addIndicator(indicators,{id:iid,type:kind,parameters:{period:p.value},outputField:iid,provenance:[source(`${kind.toUpperCase()} ${p.value}`)]});}
  }

  // Momentum lookback, supports "6-month momentum" and "momentum over 6 months".
  const mm=text.match(/(\d+)\s*[- ]?(day|days|month|months|year|years)\s+momentum|momentum(?:\s+over|\s+for)?\s+(\d+)\s*[- ]?(day|days|month|months|year|years)/i);
  if(mm){const value=Number(mm[1]||mm[3]);const raw=(mm[2]||mm[4]).toLowerCase();const unit=raw.startsWith('month')?'month':raw.startsWith('year')?'year':'day';const iid=`momentum_${value}${unit[0]}`;indicators.splice(0,indicators.length,...indicators.filter(x=>x.type!=='momentum'));addIndicator(indicators,{id:iid,type:'momentum',parameters:{lookbackValue:value,lookbackUnit:unit,method:'total_return'},outputField:iid,provenance:[source(mm[0])]});}

  // FIP uses the longest recognized momentum lookback if present.
  if(/\b(fip|frog in the pan)\b/i.test(text)){
    const momentum=indicators.find(x=>x.type==='momentum');
    const lbv=momentum?.parameters.lookbackValue;
    const lbu=momentum?.parameters.lookbackUnit;
    addIndicator(indicators,{id:'fip_1',type:'fip',parameters:{formula:'negative_frequency_minus_positive_frequency',...(lbv?{lookbackValue:lbv}:{lookbackValue:126}),...(lbu?{lookbackUnit:lbu}:{lookbackUnit:'day'})},outputField:'fip',provenance:[source('FIP')]});
  }

  // Price above/below MA filters.
  const maFilter=text.match(/price\s+(?:is\s+)?(above|below|>|<)\s+(?:the\s+)?(sma|ema)\s*[-( ]?\s*(\d+)/i);
  if(maFilter){const op=['above','>'].includes(maFilter[1].toLowerCase())?'gt':'lt';const iid=`${maFilter[2].toLowerCase()}_${maFilter[3]}`;addIndicator(indicators,{id:'price',type:'price',parameters:{},outputField:'price',provenance:[source('price')]});filters.push({id:`filter_price_${op}_${iid}`,left:operand('price'),operator:op,right:operand(iid),provenance:[source(maFilter[0])]});}

  // RSI threshold as filter/entry.
  const rsiRule=text.match(/rsi\s*[-( ]?\s*(\d+)?\s*(?:is\s+)?(below|above|<|>)\s*(\d+(?:\.\d+)?)/i);
  if(rsiRule){const p=Number(rsiRule[1]||14),iid=`rsi_${p}`,op=['below','<'].includes(rsiRule[2].toLowerCase())?'lt':'gt';addIndicator(indicators,{id:iid,type:'rsi',parameters:{period:p},outputField:iid,provenance:[source(rsiRule[0])]});filters.push({id:`filter_${iid}_${op}`,left:operand(iid),operator:op,right:constant(Number(rsiRule[3])),provenance:[source(rsiRule[0])]});}

  // Exit crossings such as price crosses below SMA-200.
  const cross=text.match(/exit\s+(?:when|if)\s+price\s+cross(?:es)?\s+(above|below)\s+(sma|ema)\s*[-( ]?\s*(\d+)/i);
  if(cross){const iid=`${cross[2].toLowerCase()}_${cross[3]}`;addIndicator(indicators,{id:'price',type:'price',parameters:{},outputField:'price',provenance:[source('price')]});exits.push({id:`exit_price_${cross[1]}_${iid}`,left:operand('price'),operator:cross[1].toLowerCase()==='above'?'crosses_above':'crosses_below',right:operand(iid),provenance:[source(cross[0])]});}

  // Ranking by recognized indicator.
  const rank=text.match(/rank(?:\s+them|\s+stocks)?\s+by\s+([a-z]+)(?:[^,.]*?)\s+(ascending|descending|highest|lowest|strongest|weakest)?/i);
  if(rank){const type=rank[1].toLowerCase();const candidate=indicators.find(x=>x.type===type||x.id.startsWith(type+'_'));if(candidate){const dir=/lowest|ascending|weakest/i.test(rank[2]||'')?'ascending':'descending';ranking.push({id:`rank_${candidate.id}`,indicatorRef:candidate.id,direction:dir,weight:1,provenance:[source(rank[0])]});}}
  if(!ranking.length){for(const r of s.ranking.rules){const old=s.indicators.find(i=>i.id===r.indicatorRef);const replacement=old?indicators.find(i=>i.type===old.type):undefined;if(replacement)ranking.push({...r,indicatorRef:replacement.id});}}

  s.indicators=indicators;
  s.filters=filters;
  s.entryRules=entries;
  s.exitRules=exits;
  s.ranking={...s.ranking,rules:ranking,method:ranking.length>1?{value:'weighted_rank_sum',status:'extracted',sources:[source('ranking')]}:ranking.length===1?{value:'single',status:'extracted',sources:[source('ranking')]}:{value:null,status:'missing',sources:[]}};
  s.approval={approved:false};
  return s;
}

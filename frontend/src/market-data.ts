/** Market Data Contract V1: provider-neutral, point-in-time aware, no synthetic data. */
export type ISODate = string;
export type MarketDataField = 'open'|'high'|'low'|'close'|'adjusted_close'|'volume';
export type DataFrequency = 'daily';

export type InstrumentId = {
  symbol: string;
  exchange: string;
  currency: string;
  providerSymbol?: string;
};

export type MarketBar = {
  instrument: InstrumentId;
  date: ISODate;
  open?: number;
  high?: number;
  low?: number;
  close: number;
  adjustedClose?: number;
  volume?: number;
  source: string;
  retrievedAt: string;
};

export type UniverseMember = {
  instrument: InstrumentId;
  effectiveFrom: ISODate;
  effectiveTo?: ISODate | null;
  source: string;
};

export type UniverseSnapshot = {
  universeId: string;
  asOf: ISODate;
  pointInTime: boolean;
  members: UniverseMember[];
  source: string;
};

export type MarketDataRequest = {
  instruments: InstrumentId[];
  startDate: ISODate;
  endDate: ISODate;
  frequency: DataFrequency;
  fields: MarketDataField[];
  adjustment: 'raw'|'split_adjusted'|'total_return_adjusted';
};

export type MarketDataResponse = {
  request: MarketDataRequest;
  bars: MarketBar[];
  metadata: {
    provider: string;
    retrievedAt: string;
    adjustmentNotes: string;
    licensingNotes?: string;
  };
};

export type DataQualityIssue = {
  code: 'BAD_DATE'|'OUT_OF_RANGE'|'DUPLICATE_BAR'|'BAD_PRICE'|'BAD_OHLC'|'MISSING_FIELD'|'UNSORTED'|'NOT_POINT_IN_TIME';
  severity: 'error'|'warning';
  symbol?: string;
  date?: ISODate;
  message: string;
};

export type MarketDataProvider = {
  id: string;
  description: string;
  capabilities: {
    priceHistory: boolean;
    adjustedClose: boolean;
    volume: boolean;
    pointInTimeUniverse: boolean;
  };
  getBars(request: MarketDataRequest): Promise<MarketDataResponse>;
  getUniverseSnapshot?(universeId:string, asOf:ISODate):Promise<UniverseSnapshot>;
};

const providers = new Map<string,MarketDataProvider>();
export function registerMarketDataProvider(provider:MarketDataProvider){
  if(providers.has(provider.id)) throw new Error(`Market-data provider '${provider.id}' already registered.`);
  providers.set(provider.id,provider);
}
export function getMarketDataProvider(id:string){
  const p=providers.get(id); if(!p) throw new Error(`Market-data provider '${id}' is not registered.`); return p;
}
export function listMarketDataProviders(){return [...providers.values()].map(p=>({id:p.id,description:p.description,capabilities:p.capabilities}));}

const iso=/^\d{4}-\d{2}-\d{2}$/;
function finitePositive(x:unknown){return typeof x==='number'&&Number.isFinite(x)&&x>0;}

export function validateMarketData(response:MarketDataResponse):DataQualityIssue[]{
  const issues:DataQualityIssue[]=[];
  const {request,bars}=response;
  if(!iso.test(request.startDate)||!iso.test(request.endDate)||request.startDate>request.endDate)
    issues.push({code:'BAD_DATE',severity:'error',message:'Request date range is invalid.'});
  const seen=new Set<string>(); let prior='';
  for(const b of bars){
    const key=`${b.instrument.exchange}:${b.instrument.symbol}:${b.date}`;
    if(!iso.test(b.date)) issues.push({code:'BAD_DATE',severity:'error',symbol:b.instrument.symbol,date:b.date,message:'Bar date is not ISO YYYY-MM-DD.'});
    if(b.date<request.startDate||b.date>request.endDate) issues.push({code:'OUT_OF_RANGE',severity:'error',symbol:b.instrument.symbol,date:b.date,message:'Bar is outside requested range.'});
    if(seen.has(key)) issues.push({code:'DUPLICATE_BAR',severity:'error',symbol:b.instrument.symbol,date:b.date,message:'Duplicate instrument/date bar.'});
    seen.add(key);
    if(!finitePositive(b.close)) issues.push({code:'BAD_PRICE',severity:'error',symbol:b.instrument.symbol,date:b.date,message:'Close must be finite and > 0.'});
    if(b.adjustedClose!==undefined&&!finitePositive(b.adjustedClose)) issues.push({code:'BAD_PRICE',severity:'error',symbol:b.instrument.symbol,date:b.date,message:'Adjusted close must be finite and > 0.'});
    if(['open','high','low'].every(k=>(b as any)[k]!==undefined)){
      const {open,high,low,close}=b as Required<Pick<MarketBar,'open'|'high'|'low'|'close'>>;
      if(![open,high,low].every(finitePositive)||high<Math.max(open,close,low)||low>Math.min(open,close,high))
        issues.push({code:'BAD_OHLC',severity:'error',symbol:b.instrument.symbol,date:b.date,message:'OHLC relationship is invalid.'});
    }
    if(request.fields.includes('adjusted_close')&&b.adjustedClose===undefined)
      issues.push({code:'MISSING_FIELD',severity:'error',symbol:b.instrument.symbol,date:b.date,message:'Adjusted close was requested but is missing.'});
    const sortable=`${b.instrument.exchange}:${b.instrument.symbol}:${b.date}`;
    if(prior&&sortable<prior) issues.push({code:'UNSORTED',severity:'warning',message:'Bars are not sorted by instrument/date.'});
    prior=sortable;
  }
  return issues;
}

export function validateUniverseSnapshot(snapshot:UniverseSnapshot){
  const issues:DataQualityIssue[]=[];
  if(!snapshot.pointInTime) issues.push({code:'NOT_POINT_IN_TIME',severity:'warning',message:`Universe '${snapshot.universeId}' is not point-in-time. Historical tests may suffer survivorship bias.`});
  for(const m of snapshot.members){
    if(!iso.test(m.effectiveFrom)||(m.effectiveTo!=null&&!iso.test(m.effectiveTo))) issues.push({code:'BAD_DATE',severity:'error',symbol:m.instrument.symbol,message:'Universe membership dates are invalid.'});
    if(m.effectiveTo&&m.effectiveFrom>m.effectiveTo) issues.push({code:'BAD_DATE',severity:'error',symbol:m.instrument.symbol,message:'Membership effectiveFrom is after effectiveTo.'});
  }
  return issues;
}

export async function fetchValidatedMarketData(providerId:string, request:MarketDataRequest){
  const provider=getMarketDataProvider(providerId);
  if(request.fields.includes('adjusted_close')&&!provider.capabilities.adjustedClose) throw new Error(`Provider '${providerId}' cannot supply adjusted close.`);
  const response=await provider.getBars(request);
  const issues=validateMarketData(response);
  const errors=issues.filter(i=>i.severity==='error');
  if(errors.length) throw new Error(`Market data failed validation: ${errors.slice(0,5).map(e=>e.message).join(' | ')}`);
  return {response,issues};
}

/** Explicit adapter into the existing deterministic indicator contract. */
export function toIndicatorBars(response:MarketDataResponse, symbol:string){
  return response.bars.filter(b=>b.instrument.symbol===symbol).sort((a,b)=>a.date.localeCompare(b.date)).map(b=>({date:b.date,close:b.close,adjustedClose:b.adjustedClose,volume:b.volume}));
}

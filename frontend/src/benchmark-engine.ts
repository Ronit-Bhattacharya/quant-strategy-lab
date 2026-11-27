import type {MarketDataResponse} from './market-data';
import type {NavPoint} from './backtest-engine';
export type BenchmarkComparison={benchmarkNav:NavPoint[];benchmarkTotalReturn:number;benchmarkCagr:number;excessReturn:number;strategyCagr:number};
const DAY=86400000;
export function buildBenchmarkComparison(strategyNav:NavPoint[],data:MarketDataResponse,symbol:string):BenchmarkComparison{
 const bars=data.bars.filter(b=>b.instrument.symbol===symbol).sort((a,b)=>a.date.localeCompare(b.date));if(strategyNav.length<2||bars.length<2)throw new Error('Strategy and benchmark require at least two observations.');
 const first=bars.find(b=>b.date>=strategyNav[0].date);if(!first)throw new Error('Benchmark has no aligned start observation.');const base=first.adjustedClose??first.close;const startNav=strategyNav[0].nav;
 const benchmarkNav=strategyNav.map(p=>{const bar=[...bars].reverse().find(b=>b.date<=p.date);return{date:p.date,nav:bar?startNav*((bar.adjustedClose??bar.close)/base):startNav,cashWeight:0}});
 const years=Math.max((new Date(strategyNav.at(-1)!.date).getTime()-new Date(strategyNav[0].date).getTime())/(365.25*DAY),1/365.25);
 const strategyCagr=Math.pow(strategyNav.at(-1)!.nav/strategyNav[0].nav,1/years)-1;const benchmarkTotalReturn=benchmarkNav.at(-1)!.nav/benchmarkNav[0].nav-1;const benchmarkCagr=Math.pow(benchmarkNav.at(-1)!.nav/benchmarkNav[0].nav,1/years)-1;
 return{benchmarkNav,benchmarkTotalReturn,benchmarkCagr,excessReturn:strategyCagr-benchmarkCagr,strategyCagr};
}

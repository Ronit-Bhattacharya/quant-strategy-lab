import {useMemo} from 'react';
import {Activity, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Wallet} from 'lucide-react';
import type {BacktestResult} from './backtest-engine';

type Props={result:BacktestResult|null};
const pct=(v:number|null|undefined,d=2)=>v==null?'N/A':`${(v*100).toFixed(d)}%`;
const num=(v:number|null|undefined,d=2)=>v==null?'N/A':v.toFixed(d);

export default function BacktestResults({result}:Props){
 const latest=useMemo(()=>result?.rebalances.at(-1),[result]);
 if(!result)return <section className="panel backtestResults"><div className="panelTitle"><div><span>05</span><h2>Backtest Results</h2></div><BarChart3/></div><div className="resultsEmpty"><Activity/><b>No backtest has been run</b><p>Results appear only after an approved strategy executes against validated market data.</p></div></section>;
 const m=result.metrics;
 const nav=result.nav;
 const minNav=Math.min(...nav.map(x=>x.nav));const maxNav=Math.max(...nav.map(x=>x.nav));const range=Math.max(maxNav-minNav,1e-9);
 const points=nav.map((x,i)=>`${(i/Math.max(nav.length-1,1))*100},${100-((x.nav-minNav)/range)*100}`).join(' ');
 return <section className="panel backtestResults">
  <div className="panelTitle"><div><span>05</span><h2>Backtest Results</h2></div><BarChart3/></div>
  <div className={`resultStatus ${result.status}`}><b>{result.status.toUpperCase()}</b><span>{result.rebalances.length} rebalances · {result.nav.length} NAV observations</span></div>
  {m&&<div className="metricGrid">
    <article><span>Total return</span><b>{pct(m.totalReturn)}</b></article><article><span>CAGR</span><b>{pct(m.cagr)}</b></article><article><span>Volatility</span><b>{pct(m.annualizedVolatility)}</b></article><article><span>Sharpe</span><b>{num(m.sharpe)}</b></article><article><span>Sortino</span><b>{num(m.sortino)}</b></article><article><span>Max drawdown</span><b>{pct(m.maxDrawdown)}</b></article><article><span>Total turnover</span><b>{pct(m.turnover)}</b></article>
  </div>}
  {nav.length>1&&<div className="resultBlock"><h3>NAV History</h3><div className="navChart"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Strategy NAV history"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/></svg></div><div className="chartMeta"><span>{nav[0].date} · {num(nav[0].nav)}</span><span>{nav.at(-1)!.date} · {num(nav.at(-1)!.nav)}</span></div></div>}
  {latest&&<div className="resultBlock"><h3><Wallet size={15}/>Latest Portfolio</h3><div className="holdingGrid">{latest.selected.map(h=><div className="holding" key={h.symbol}><b>{h.symbol}</b><span>{pct(h.weight)}</span></div>)}</div><div className="changeGrid"><div><ArrowUpRight/>Entries <b>{latest.entries.length}</b><small>{latest.entries.join(', ')||'None'}</small></div><div><ArrowRight/>Holds <b>{latest.holds.length}</b><small>{latest.holds.join(', ')||'None'}</small></div><div><ArrowDownRight/>Exits <b>{latest.exits.length}</b><small>{latest.exits.join(', ')||'None'}</small></div></div><p className="muted">Signal {latest.signalDate} · execution {latest.executionDate} · turnover {pct(latest.turnover)} · cost {num(latest.cost)}</p></div>}
  <div className="resultBlock"><h3>Rebalance History</h3><div className="tableScroll"><table><thead><tr><th>Signal</th><th>Execution</th><th>Entries</th><th>Holds</th><th>Exits</th><th>Turnover</th><th>Cost</th></tr></thead><tbody>{result.rebalances.slice().reverse().map((r,i)=><tr key={`${r.executionDate}-${i}`}><td>{r.signalDate}</td><td>{r.executionDate}</td><td>{r.entries.length}</td><td>{r.holds.length}</td><td>{r.exits.length}</td><td>{pct(r.turnover)}</td><td>{num(r.cost)}</td></tr>)}</tbody></table></div></div>
  {Object.keys(result.signals).length>0&&<div className="resultBlock"><h3>Latest Signal Ranking</h3>{(()=>{const date=Object.keys(result.signals).sort().at(-1)!;const rows=result.signals[date].slice(0,20);return <><p className="muted">Signal date {date} · showing top {rows.length}</p><div className="tableScroll"><table><thead><tr><th>Symbol</th><th>Composite</th><th>Factors</th><th>Ranks</th></tr></thead><tbody>{rows.map(r=><tr key={r.symbol}><td><b>{r.symbol}</b></td><td>{num(r.composite)}</td><td>{Object.entries(r.values).map(([k,v])=>`${k}: ${num(v,4)}`).join(' · ')}</td><td>{Object.entries(r.ranks).map(([k,v])=>`${k}: ${num(v)}`).join(' · ')}</td></tr>)}</tbody></table></div></>})()}</div>}
  {result.issues.length>0&&<div className="resultBlock warnings"><h3><AlertTriangle size={15}/>Warnings & Data Quality</h3>{result.issues.map((x,i)=><div className={`resultIssue ${x.severity}`} key={`${x.code}-${i}`}><b>{x.code}</b><span>{[x.date,x.symbol,x.message].filter(Boolean).join(' · ')}</span></div>)}</div>}
  <div className="resultBlock"><h3>Backtest Assumptions</h3><ul className="assumptions">{result.assumptions.map(a=><li key={a}>{a}</li>)}</ul></div>
 </section>
}

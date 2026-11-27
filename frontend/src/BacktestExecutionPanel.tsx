import {useState} from 'react';
import {Database, PlayCircle, ShieldAlert} from 'lucide-react';
import type { StrategyDefinitionV1 } from './sdl';
import type { BacktestResult } from './backtest-engine';
import {executeBacktest,type BacktestExecutionProgress} from './backtest-controller';
import type { UniverseSnapshot } from './market-data';
type Props = {
  strategy: StrategyDefinitionV1 | null;
  universeSnapshots: UniverseSnapshot[];
  onResult: (r: BacktestResult) => void;
};

export default function BacktestExecutionPanel({
  strategy,
  universeSnapshots,
  onResult,
}: Props) {
 const [key,setKey]=useState('');const [symbols,setSymbols]=useState('');const [busy,setBusy]=useState(false);const [progress,setProgress]=useState<BacktestExecutionProgress|null>(null);const [error,setError]=useState('');const [warnings,setWarnings]=useState<string[]>([]);
 const approved=!!strategy?.approval.approved;
async function run() {
  if (!strategy) return;

  setBusy(true);
  setError('');
  setWarnings([]);

  try {
    const instruments = symbols
      .split(/[\s,]+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((raw) => {
        const [symbol, providerSymbol] =
          raw.includes('=')
            ? raw.split('=', 2)
            : [raw, raw];

        return {
          symbol: symbol.toUpperCase(),
          exchange: 'NSE',
          currency: 'INR',
          providerSymbol,
        };
      });

    const out = await executeBacktest(
      strategy,
      {
        provider: 'alpha_vantage',
        apiKey: key,
        instruments,
        universeSnapshots,
      },
      setProgress
    );

    onResult(out.result);
    setWarnings(out.marketDataWarnings);
  } catch (e) {
    setError(
      e instanceof Error
        ? e.message
        : 'Backtest execution failed.'
    );
  } finally {
    setBusy(false);
  }
}
 return <section className="panel executionPanel"><div className="panelTitle"><div><span>04</span><h2>Run Backtest</h2></div><Database/></div>
 {!approved&&<div className="executionNotice"><ShieldAlert size={16}/><span>Approve the complete strategy before market data can be requested.</span></div>}
 <label>Alpha Vantage API key</label><input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)} placeholder="Stored only in component memory"/>
 <label>Instruments</label><textarea value={symbols} onChange={e=>setSymbols(e.target.value)} placeholder={'CanonicalSymbol=ProviderSymbol, one or more\nExample: RELIANCE=RELIANCE.BSE'} />
 <small className="executionHelp">Provider symbols must be verified for the provider. Do not assume Yahoo Finance-style .NS symbols apply to Alpha Vantage.</small>
 <button type="button" className="primary" disabled={!approved||busy||!key.trim()||!symbols.trim()} onClick={run}><PlayCircle size={16}/>{busy?'Running…':'Run real-data backtest'}</button>
 {progress&&<div className="executionProgress" aria-live="polite"><b>{progress.stage.replaceAll('_',' ')}</b><span>{progress.message}</span></div>}
 {warnings.map((w,i)=><div className="executionWarning" key={i}>{w}</div>)}
 {error&&<div className="architectError" role="alert">{error}</div>}
 </section>
}

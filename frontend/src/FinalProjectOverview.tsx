import {
  Activity,
  Bot,
  CheckCircle2,
  Database,
  Globe2,
  LockKeyhole,
  Network,
  ShieldCheck,
  Waypoints,
} from 'lucide-react';
import type { NetworkDefinition } from './runtime';
import type { StrategyDefinitionV1 } from './sdl';
import type { BacktestResult } from './backtest-engine';

type Props = {
  network?: NetworkDefinition;
  strategy: StrategyDefinitionV1 | null;
  backtestResult: BacktestResult | null;
  runtimeError?: string;
};

const steps = [
  ['Define', 'Describe logic or upload research'],
  ['Validate', 'Resolve ambiguity and provenance'],
  ['Approve', 'Human confirmation gate'],
  ['Backtest', 'Deterministic walk-forward simulation'],
  ['Evaluate', 'Portfolio, risk and performance'],
];

export default function FinalProjectOverview({
  network,
  strategy,
  backtestResult,
  runtimeError,
}: Props) {
  const approved = Boolean(strategy?.approval.approved);
  const completed = backtestResult?.status === 'success';

  return (
    <>
      <section className="judgeStrip" aria-label="Project workflow">
        {steps.map(([title, detail], index) => (
          <div className="judgeStep" key={title}>
            <span>{String(index + 1).padStart(2, '0')}</span>
            <div>
              <b>{title}</b>
              <small>{detail}</small>
            </div>
          </div>
        ))}
      </section>

      <section className="overviewGrid">
        <article className="overviewCard productCard">
          <div className="overviewIcon"><Waypoints /></div>
          <div>
            <span className="cardEyebrow">Product</span>
            <h3>Investor-defined strategy research</h3>
            <p>
              Users bring their own quantitative logic and artifacts. The
              Strategy Architect converts the methodology into explicit,
              reviewable rules instead of forcing a fixed stock-picking model.
            </p>
          </div>
        </article>

        <article className="overviewCard">
          <div className="overviewIcon"><Bot /></div>
          <div>
            <span className="cardEyebrow">Agent responsibility</span>
            <h3>Interpret, clarify and explain</h3>
            <p>
              Agents structure the strategy, surface missing assumptions and
              explain outputs. Agents do not fabricate prices, indicators,
              portfolio returns or risk metrics.
            </p>
          </div>
        </article>

        <article className="overviewCard">
          <div className="overviewIcon"><Database /></div>
          <div>
            <span className="cardEyebrow">Quant responsibility</span>
            <h3>Calculate deterministically</h3>
            <p>
              Typed browser capabilities compute indicators, rankings,
              rebalances, NAV, turnover, Sharpe, Sortino and drawdown from
              validated historical data.
            </p>
          </div>
        </article>
      </section>

      <section className="agenticInspector">
        <div className="inspectorIntro">
          <span className="cardEyebrow"><Globe2 size={14} /> Open Agentic Web</span>
          <h2>Published, inspectable agent network</h2>
          <p>
            A declarative network is loaded and validated by the browser. The
            runtime exposes registered deterministic site actions while keeping
            credentials and private context outside public artifacts.
          </p>
        </div>

        <div className="inspectorFacts">
          <div><Network /><span>Network</span><b>{network?.metadata?.name || 'quant_strategy_lab'}</b></div>
          <div><Activity /><span>Runtime</span><b>{runtimeError ? 'Validation error' : 'Browser validated'}</b></div>
          <div><ShieldCheck /><span>Approval</span><b>{approved ? 'Strategy approved' : 'Human gate active'}</b></div>
          <div><LockKeyhole /><span>Private context</span><b>Deny by default</b></div>
        </div>

        <div className="agentRoster">
          {(network?.tools || []).map(agent => (
            <span key={agent.name}><CheckCircle2 size={13} />{agent.name}</span>
          ))}
        </div>

        <div className="deliveryState">
          <div className={approved ? 'done' : ''}>
            <span>Strategy</span><b>{approved ? 'Approved' : 'Awaiting approval'}</b>
          </div>
          <div className={completed ? 'done' : ''}>
            <span>Backtest</span><b>{completed ? 'Completed' : 'Not run'}</b>
          </div>
          <div>
            <span>Calculations</span><b>Deterministic</b>
          </div>
          <div>
            <span>Data warnings</span><b>Always visible</b>
          </div>
        </div>
      </section>
    </>
  );
}

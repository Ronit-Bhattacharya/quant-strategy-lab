import { useEffect, useMemo, useState } from 'react';

import {
  Activity,
  BookOpen,
  CheckCircle2,
  CircleAlert,
  FileText,
  Network,
  ShieldCheck,
  Sparkles,
  Upload,
  Waypoints,
} from 'lucide-react';

import {
  validateStrategyV1,
  approveStrategyV1,
  type StrategyDefinitionV1,
} from './sdl';

import {
  AgenticBrowserRuntime,
  type NetworkDefinition,
} from './runtime';

import type { ArtifactSummary } from './architect';
import type { BacktestResult } from './backtest-engine';
import type { UniverseSnapshot } from './market-data';

import { parseArtifact } from './artifact-parser';

import StrategyArchitectPanel from './components/StrategyArchitectPanel';
import UniverseSnapshotPanel from './UniverseSnapshotPanel';
import BacktestExecutionPanel from './BacktestExecutionPanel';
import BacktestResults from './BacktestResults';
import FinalProjectOverview from './FinalProjectOverview';

// @ts-ignore CSS side-effect imports are handled by the bundler.
import './components/strategy-architect.css';
// @ts-ignore CSS side-effect imports are handled by the bundler.
import './backtest-results.css';
// @ts-ignore CSS side-effect imports are handled by the bundler.
import './backtest-execution.css';
// @ts-ignore CSS side-effect imports are handled by the bundler.
import './universe-cache.css';

/*
 * Keep final-polish.css LAST.
 * It intentionally overrides some earlier presentation styles.
 */
// @ts-ignore CSS side-effect imports are handled by the bundler.
import './final-polish.css';

const example = `
From the Nifty 500, calculate six-month momentum.
For positive-momentum stocks, use FIP to prefer gradual trends.
Combine momentum and FIP ranks, select the top 10,
rebalance monthly, and equally weight the portfolio.
`;

export default function App() {
  const [text, setText] = useState('');

  const [artifacts, setArtifacts] =
    useState<ArtifactSummary[]>([]);

  const [strategy, setStrategy] =
    useState<StrategyDefinitionV1 | null>(null);

  const [network, setNetwork] =
    useState<NetworkDefinition>();

  const [runtimeError, setRuntimeError] =
    useState('');

  const [backtestResult, setBacktestResult] =
    useState<BacktestResult | null>(null);

  const [
    universeSnapshots,
    setUniverseSnapshots,
  ] = useState<UniverseSnapshot[]>([]);

  /*
   * Load and validate our publicly published
   * Agentic Web network.
   */
  useEffect(() => {
    const runtime =
      new AgenticBrowserRuntime();

    runtime
      .load()
      .then(setNetwork)
      .catch((error) => {
        setRuntimeError(
          error instanceof Error
            ? error.message
            : 'Agent network validation failed.'
        );
      });
  }, []);

  /*
   * Revalidate the SDL any time the strategy
   * definition changes.
   */
  const validation = useMemo(
    () =>
      strategy
        ? validateStrategyV1(strategy)
        : null,
    [strategy]
  );

  /*
   * Artifact handler.
   *
   * artifact-parser.ts handles:
   * PDF
   * DOCX
   * XLSX / XLS
   * CSV
   * TXT
   * PY
   * JSON
   * Markdown
   */
  async function handleFiles(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const selected = Array.from(
      event.target.files || []
    );

    try {
      const parsed = await Promise.all(
        selected.map(parseArtifact)
      );

      setArtifacts(
        parsed.map((artifact) => ({
          name: artifact.name,
          mediaType: artifact.mediaType,
          size: artifact.size,
          text: artifact.text,
        }))
      );
    } catch (error) {
      console.error(
        'Artifact parsing failed:',
        error
      );
    }
  }

  /*
   * Generic update helper for string SDL fields.
   */
  function updateSimpleField(
    section: string,
    field: string,
    value: string
  ) {
    if (!strategy) return;

    const updated =
      structuredClone(strategy) as any;

    const target = section
      .split('.')
      .reduce(
        (
          object: any,
          key: string
        ) => object[key],
        updated
      );

    target[field].value =
      value === ''
        ? null
        : value;

    target[field].status =
      value === ''
        ? 'missing'
        : 'confirmed';

    target[field].sources =
      value === ''
        ? []
        : [
            {
              sourceType: 'user',
              sourceName:
                'User confirmation',
            },
          ];

    /*
     * Any substantive change invalidates
     * previous approval.
     */
    updated.approval = {
      approved: false,
    };

    setStrategy(updated);

    /*
     * Previous backtest results no longer
     * represent the modified strategy.
     */
    setBacktestResult(null);
  }

  /*
   * Generic numeric SDL update.
   */
  function updateNumberField(
    section: string,
    field: string,
    value: string
  ) {
    if (!strategy) return;

    const updated =
      structuredClone(strategy) as any;

    const target = section
      .split('.')
      .reduce(
        (
          object: any,
          key: string
        ) => object[key],
        updated
      );

    target[field].value =
      value === ''
        ? null
        : Number(value);

    target[field].status =
      value === ''
        ? 'missing'
        : 'confirmed';

    target[field].sources =
      value === ''
        ? []
        : [
            {
              sourceType: 'user',
              sourceName:
                'User confirmation',
            },
          ];

    updated.approval = {
      approved: false,
    };

    setStrategy(updated);
    setBacktestResult(null);
  }

  /*
   * Structured universe update.
   */
  function updateUniverse(
    value: string
  ) {
    if (!strategy) return;

    const updated =
      structuredClone(strategy);

    const cleaned =
      value.trim().toUpperCase();

    updated.universe = {
      value:
        cleaned !== ''
          ? {
              type: 'index',
              id: cleaned,
              exchange: 'NSE',
              currency: 'INR',
            }
          : null,

      status:
        cleaned !== ''
          ? 'confirmed'
          : 'missing',

      sources:
        cleaned !== ''
          ? [
              {
                sourceType: 'user',
                sourceName:
                  'User confirmation',
              },
            ]
          : [],
    };

    updated.approval = {
      approved: false,
    };

    setStrategy(updated);
    setBacktestResult(null);
  }

  /*
   * Human approval boundary.
   */
  function handleApproval() {
    if (!strategy) return;

    try {
      const approved =
        approveStrategyV1(strategy);

      setStrategy(approved);
    } catch (error) {
      console.error(
        'Strategy approval failed:',
        error
      );
    }
  }

  /*
   * Point-in-time universe snapshot handler.
   */
  function handleUniverseSnapshot(
    snapshot: UniverseSnapshot
  ) {
    setUniverseSnapshots(
      (current) => [
        ...current.filter(
          (item) =>
            !(
              item.universeId ===
                snapshot.universeId &&
              item.asOf ===
                snapshot.asOf
            )
        ),

        snapshot,
      ]
    );

    /*
     * Changing historical membership invalidates
     * old portfolio results.
     */
    setBacktestResult(null);
  }

  function statusLabel() {
    if (!validation) {
      return '';
    }

    switch (validation.status) {
      case 'approved':
        return 'Strategy approved';

      case 'ready_for_approval':
        return 'Ready for approval';

      case 'needs_input':
        return 'Needs user input';

      case 'unsupported':
        return 'Unsupported capability';

      case 'invalid':
        return 'Strategy invalid';

      default:
        return 'Unknown status';
    }
  }

  const strategyIsReady =
    validation?.status ===
      'ready_for_approval' ||
    validation?.status ===
      'approved';

  return (
    <div className="app">
      {/* HEADER */}

      <header>
        <div className="brand">
          <div className="logo">
            <Waypoints />
          </div>

          <div>
            <b>
              Quant Strategy Lab
            </b>

            <span>
              Open Agentic Equity Research
            </span>
          </div>
        </div>

        <div
          className={`runtime ${
            runtimeError
              ? 'bad'
              : 'good'
          }`}
        >
          <span />

          {runtimeError
            ? 'Runtime error'
            : 'Network validated'}
        </div>
      </header>

      <main>
        {/* HERO */}

        <section className="hero">
          <div className="eyebrow">
            <Sparkles size={16} />

            Your logic. Explicit rules.
            Reproducible research.
          </div>

          <h1>
            Turn your investment logic
            into a{' '}
            <em>
              testable quantitative strategy.
            </em>
          </h1>

          <p>
            Bring your own
            equity-investment logic,
            research or model. The
            browser-based agent network
            converts the methodology into
            explicit quantitative rules,
            asks for missing assumptions,
            and runs an evidence-visible
            walk-forward portfolio
            simulation using deterministic
            calculations.
          </p>
        </section>

        {/* JUDGE-FRIENDLY PROJECT OVERVIEW */}

        <FinalProjectOverview
          network={network}
          strategy={strategy}
          backtestResult={
            backtestResult
          }
          runtimeError={
            runtimeError
          }
        />

        {/* STRATEGY WORKSPACE */}

        <div className="layout">
          {/* STRATEGY INTAKE */}

          <section className="panel intake">
            <div className="panelTitle">
              <div>
                <span>01</span>

                <h2>
                  Strategy intake
                </h2>
              </div>

              <BookOpen />
            </div>

            <label>
              Describe your investment
              logic
            </label>

            <textarea
              value={text}
              onChange={(event) =>
                setText(
                  event.target.value
                )
              }
              placeholder={`Example:

From the Nifty 500, keep stocks above their 200-day SMA.

Rank them by six-month momentum.

Select the top 15, rebalance quarterly, and exit when price crosses below SMA-200.`}
            />

            <button
              type="button"
              className="example"
              onClick={() =>
                setText(example)
              }
            >
              Use Momentum + FIP example
            </button>

            {/* ARTIFACT INTAKE */}

            <label>
              Supporting artifacts

              <small>
                optional unless required
                to define the strategy
              </small>
            </label>

            <label className="drop">
              <Upload />

              <b>
                Add research or strategy
                material
              </b>

              <span>
                PDF, DOCX, XLSX, CSV,
                Python, JSON, Markdown
                or TXT
              </span>

              <input
                multiple
                type="file"
                onChange={
                  handleFiles
                }
              />
            </label>

            {artifacts.map(
              (artifact) => (
                <div
                  className="file"
                  key={
                    artifact.name
                  }
                >
                  <FileText
                    size={16}
                  />

                  <div>
                    <b>
                      {
                        artifact.name
                      }
                    </b>

                    <span>
                      {Math.ceil(
                        artifact.size /
                          1024
                      )}{' '}
                      KB
                    </span>
                  </div>
                </div>
              )
            )}

            {/* STRATEGY ARCHITECT */}

            <StrategyArchitectPanel
              narrative={text}
              artifacts={artifacts}
              strategy={strategy}
              onStrategy={(
                nextStrategy
              ) => {
                setStrategy(
                  nextStrategy
                );

                setBacktestResult(
                  null
                );
              }}
            />
          </section>

          {/* REVIEW + VALIDATION */}

          <section className="panel review">
            <div className="panelTitle">
              <div>
                <span>02</span>

                <h2>
                  Review & Validate
                </h2>
              </div>

              <ShieldCheck />
            </div>

            {!strategy ? (
              <div className="empty">
                <Network />

                <h3>
                  No strategy
                  extracted
                </h3>

                <p>
                  Start the Strategy
                  Architect. The resulting
                  SDL V1 definition,
                  provenance and
                  clarification requirements
                  will appear here.
                </p>
              </div>
            ) : (
              <>
                {/* STATUS */}

                <div
                  className={`summary ${
                    strategyIsReady
                      ? 'ready'
                      : 'needs'
                  }`}
                >
                  {strategyIsReady ? (
                    <CheckCircle2 />
                  ) : (
                    <CircleAlert />
                  )}

                  <div>
                    <b>
                      {
                        statusLabel()
                      }
                    </b>

                    <span>
                      {validation
                        ?.issues
                        .length === 0
                        ? 'All required SDL fields are resolved.'
                        : `${validation?.issues.length || 0} item(s) require attention.`}
                    </span>
                  </div>
                </div>

                {/* STRATEGY IDENTITY */}

                <div className="strategyBlock">
                  <h3>
                    Strategy Definition
                  </h3>

                  <div className="rule">
                    <label>
                      SDL Version
                    </label>

                    <input
                      value={
                        strategy.schemaVersion
                      }
                      disabled
                    />

                    <small>
                      Strategy Definition
                      Language V1
                    </small>
                  </div>

                  <div className="rule">
                    <label>
                      Universe
                    </label>

                    <input
                      value={
                        strategy
                          .universe
                          .value
                          ?.id || ''
                      }
                      placeholder="Example: NIFTY_500"
                      onChange={(
                        event
                      ) =>
                        updateUniverse(
                          event
                            .target
                            .value
                        )
                      }
                    />

                    <small>
                      Status:{' '}
                      {
                        strategy
                          .universe
                          .status
                      }
                    </small>
                  </div>

                  <div className="rule">
                    <label>
                      Portfolio size
                    </label>

                    <input
                      type="number"
                      min="1"
                      value={
                        strategy
                          .selection
                          .count
                          .value ??
                        ''
                      }
                      placeholder="10"
                      onChange={(
                        event
                      ) =>
                        updateNumberField(
                          'selection',
                          'count',
                          event.target
                            .value
                        )
                      }
                    />

                    <small>
                      Status:{' '}
                      {
                        strategy
                          .selection
                          .count
                          .status
                      }
                    </small>
                  </div>
                </div>

                {/* INDICATORS */}

                <div className="strategyBlock">
                  <h3>
                    Indicators / Factors
                  </h3>

                  {strategy
                    .indicators
                    .length === 0 ? (
                    <p className="muted">
                      No deterministic
                      indicator has been
                      identified yet.
                    </p>
                  ) : (
                    <div className="agentchips">
                      {strategy.indicators.map(
                        (
                          indicator
                        ) => (
                          <span
                            key={
                              indicator.id
                            }
                          >
                            {
                              indicator.type
                            }

                            {indicator
                              .parameters
                              .period
                              ? `(${indicator.parameters.period})`
                              : ''}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* FILTERS */}

                <div className="strategyBlock">
                  <h3>
                    Filters
                  </h3>

                  {strategy.filters
                    .length === 0 ? (
                    <p className="muted">
                      No filters defined.
                    </p>
                  ) : (
                    <div className="rules">
                      {strategy.filters.map(
                        (filter) => (
                          <div
                            className="rule"
                            key={
                              filter.id
                            }
                          >
                            <label>
                              {
                                filter.id
                              }
                            </label>

                            <small>
                              {
                                filter.operator
                              }
                            </small>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* RANKING */}

                <div className="strategyBlock">
                  <h3>
                    Ranking
                  </h3>

                  <p className="muted">
                    Method:{' '}
                    {strategy
                      .ranking
                      .method
                      .value ||
                      'Not specified'}
                  </p>

                  {strategy
                    .ranking
                    .rules
                    .length === 0 ? (
                    <p className="muted">
                      No ranking rules
                      defined.
                    </p>
                  ) : (
                    <div className="rules">
                      {strategy.ranking.rules.map(
                        (
                          rule
                        ) => (
                          <div
                            className="rule"
                            key={
                              rule.id
                            }
                          >
                            <label>
                              {
                                rule.indicatorRef
                              }
                            </label>

                            <input
                              value={`${rule.direction} · weight ${rule.weight}`}
                              disabled
                            />
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* ENTRY / EXIT */}

                <div className="strategyBlock">
                  <h3>
                    Entry / Exit Rules
                  </h3>

                  <p className="muted">
                    Entry rules:{' '}
                    {
                      strategy
                        .entryRules
                        .length
                    }
                    {' · '}
                    Exit rules:{' '}
                    {
                      strategy
                        .exitRules
                        .length
                    }
                  </p>

                  {strategy.exitRules.map(
                    (rule) => (
                      <div
                        className="rule"
                        key={rule.id}
                      >
                        <label>
                          Exit:{' '}
                          {
                            rule.operator
                          }
                        </label>

                        <small>
                          {rule.id}
                        </small>
                      </div>
                    )
                  )}
                </div>

                {/* PORTFOLIO */}

                <div className="strategyBlock">
                  <h3>
                    Portfolio Construction
                  </h3>

                  <label>
                    Weighting
                  </label>

                  <select
                    value={
                      strategy
                        .portfolio
                        .weighting
                        .value || ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateSimpleField(
                        'portfolio',
                        'weighting',
                        event.target
                          .value
                      )
                    }
                  >
                    <option value="">
                      Select
                    </option>

                    <option value="equal_weight">
                      Equal weight
                    </option>

                    <option value="signal_weighted">
                      Signal weighted
                    </option>

                    <option value="inverse_volatility">
                      Inverse volatility
                    </option>
                  </select>

                  <label>
                    Rebalancing
                  </label>

                  <select
                    value={
                      strategy
                        .rebalance
                        .frequency
                        .value || ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateSimpleField(
                        'rebalance',
                        'frequency',
                        event.target
                          .value
                      )
                    }
                  >
                    <option value="">
                      Select
                    </option>

                    <option value="daily">
                      Daily
                    </option>

                    <option value="weekly">
                      Weekly
                    </option>

                    <option value="monthly">
                      Monthly
                    </option>

                    <option value="quarterly">
                      Quarterly
                    </option>

                    <option value="annually">
                      Annually
                    </option>

                    <option value="signal_driven">
                      Signal driven
                    </option>
                  </select>
                </div>

                {/* CLARIFICATION */}

                {validation &&
                  validation
                    .questions.length >
                    0 && (
                    <div className="questionBlock">
                      <h3>
                        Strategy Architect
                        needs clarification
                      </h3>

                      <p>
                        These assumptions
                        are not clear enough
                        to become executable
                        investment rules.
                      </p>

                      {validation.questions
                        .slice(0, 4)
                        .map(
                          (
                            question,
                            index
                          ) => (
                            <div
                              className="question"
                              key={`${question}-${index}`}
                            >
                              <span>
                                {index +
                                  1}
                              </span>

                              {
                                question
                              }
                            </div>
                          )
                        )}
                    </div>
                  )}

                {/* EXECUTION */}

                <div className="strategyBlock">
                  <h3>
                    Execution Assumptions
                  </h3>

                  <label>
                    Signal generated at
                  </label>

                  <select
                    value={
                      strategy
                        .execution
                        .signalTiming
                        .value || ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateSimpleField(
                        'execution',
                        'signalTiming',
                        event.target
                          .value
                      )
                    }
                  >
                    <option value="">
                      Select
                    </option>

                    <option value="close">
                      Market close
                    </option>
                  </select>

                  <label>
                    Trade executed at
                  </label>

                  <select
                    value={
                      strategy
                        .execution
                        .tradeTiming
                        .value || ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateSimpleField(
                        'execution',
                        'tradeTiming',
                        event.target
                          .value
                      )
                    }
                  >
                    <option value="">
                      Select
                    </option>

                    <option value="next_open">
                      Next trading day
                      open
                    </option>

                    <option value="next_close">
                      Next trading day
                      close
                    </option>
                  </select>
                </div>

                {/* BACKTEST CONFIG */}

                <div className="strategyBlock">
                  <h3>
                    Backtest Assumptions
                  </h3>

                  <label>
                    Start date
                  </label>

                  <input
                    type="date"
                    value={
                      strategy
                        .backtest
                        .startDate
                        .value || ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateSimpleField(
                        'backtest',
                        'startDate',
                        event.target
                          .value
                      )
                    }
                  />

                  <label>
                    Initial simulated
                    capital
                  </label>

                  <input
                    type="number"
                    min="1"
                    placeholder="1000000"
                    value={
                      strategy
                        .backtest
                        .initialCapital
                        .value ??
                      ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateNumberField(
                        'backtest',
                        'initialCapital',
                        event.target
                          .value
                      )
                    }
                  />

                  <label>
                    Transaction cost
                    (bps)
                  </label>

                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={
                      strategy
                        .backtest
                        .transactionCostBps
                        .value ??
                      ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateNumberField(
                        'backtest',
                        'transactionCostBps',
                        event.target
                          .value
                      )
                    }
                  />

                  <label>
                    Slippage (bps)
                  </label>

                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={
                      strategy
                        .backtest
                        .slippageBps
                        .value ??
                      ''
                    }
                    onChange={(
                      event
                    ) =>
                      updateNumberField(
                        'backtest',
                        'slippageBps',
                        event.target
                          .value
                      )
                    }
                  />
                </div>

                {/* ISSUES */}

                {validation &&
                  validation
                    .issues.length >
                    0 && (
                    <div className="issues">
                      <h3>
                        Validation
                      </h3>

                      {validation.issues.map(
                        (
                          issue,
                          index
                        ) => (
                          <div
                            className="issue"
                            key={`${issue.code}-${issue.path}-${index}`}
                          >
                            <CircleAlert
                              size={15}
                            />

                            <div>
                              <b>
                                {
                                  issue.path
                                }
                              </b>

                              <span>
                                {
                                  issue.message
                                }
                              </span>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  )}

                {/* HUMAN APPROVAL */}

                <div className="gate">
                  <b>
                    Human approval gate
                  </b>

                  <p>
                    No extracted or
                    inferred strategy can
                    reach the quantitative
                    engine until all
                    blocking assumptions
                    have been resolved and
                    the definition is
                    explicitly approved.
                  </p>

                  <button
                    type="button"
                    className="primary"
                    disabled={
                      validation?.status !==
                      'ready_for_approval'
                    }
                    onClick={
                      handleApproval
                    }
                  >
                    {strategy
                      .approval
                      .approved
                      ? 'Strategy approved'
                      : 'Approve strategy'}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>

        {/* EXECUTION BOUNDARY */}

        <section className="lower">
          <div className="panel flow">
            <div className="panelTitle">
              <div>
                <span>03</span>

                <h2>
                  Execution boundary
                </h2>
              </div>

              <Activity />
            </div>

            <div className="flowline">
              <b>
                Agent
              </b>

              <span>
                extract · clarify ·
                structure
              </span>

              <i>→</i>

              <b>
                Validator
              </b>

              <span>
                schema · semantic ·
                data · temporal
              </span>

              <i>→</i>

              <b>
                Quant engine
              </b>

              <span>
                calculate · rank ·
                backtest
              </span>
            </div>
          </div>

          {/* PUBLISHED NETWORK */}

          <div className="panel network">
            <div className="panelTitle">
              <div>
                <span>OA</span>

                <h2>
                  Published network
                </h2>
              </div>

              <Network />
            </div>

            <p>
              <b>
                {network?.metadata
                  ?.name ||
                  'Loading network…'}
              </b>
            </p>

            <p>
              {
                network?.metadata
                  ?.description
              }
            </p>

            <div className="agentchips">
              {network?.tools?.map(
                (agent) => (
                  <span
                    key={
                      agent.name
                    }
                  >
                    {
                      agent.name
                    }
                  </span>
                )
              )}
            </div>
          </div>
        </section>

        {/* HISTORICAL UNIVERSE */}

        <UniverseSnapshotPanel
          onSnapshot={
            handleUniverseSnapshot
          }
        />

        {/* REAL-DATA EXECUTION */}

        <BacktestExecutionPanel
          strategy={strategy}
          universeSnapshots={
            universeSnapshots
          }
          onResult={
            setBacktestResult
          }
        />

        {/* PERFORMANCE DASHBOARD */}

        <BacktestResults
          result={
            backtestResult
          }
        />
      </main>

      <footer>
        Quant Strategy Lab is designed
        for quantitative research and
        education. Strategy extraction,
        historical simulation and
        performance evaluation do not
        constitute investment advice.
        Historical performance does not
        guarantee future results.
      </footer>
    </div>
  );
}
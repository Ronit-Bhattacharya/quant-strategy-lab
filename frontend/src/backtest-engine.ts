import type { Indicator, StrategyDefinitionV1 } from './sdl';
import { calculateIndicator, type PriceBar } from './capabilities';
import type { MarketDataResponse, UniverseSnapshot } from './market-data';
import { evaluateAllConditions, evaluateAnyCondition } from './condition-engine';

export type BacktestIssue = {
  code: string;
  severity: 'warning' | 'error';
  date?: string;
  symbol?: string;
  message: string;
};

export type SignalRow = {
  symbol: string;
  values: Record<string, number>;
  ranks: Record<string, number>;
  composite: number;
};

export type Holding = { symbol: string; weight: number };

export type RebalanceRecord = {
  signalDate: string;
  executionDate: string;
  selected: Holding[];
  entries: string[];
  holds: string[];
  exits: string[];
  turnover: number;
  cost: number;
};

export type NavPoint = {
  date: string;
  nav: number;
  cashWeight: number;
};

export type BacktestMetrics = {
  totalReturn: number;
  cagr: number;
  annualizedVolatility: number;
  sharpe: number | null;
  sortino: number | null;
  maxDrawdown: number;
  turnover: number;
};

export type BacktestResult = {
  status: 'success' | 'partial' | 'failed';
  nav: NavPoint[];
  rebalances: RebalanceRecord[];
  signals: Record<string, SignalRow[]>;
  metrics?: BacktestMetrics;
  issues: BacktestIssue[];
  assumptions: string[];
};

export type BacktestInput = {
  strategy: StrategyDefinitionV1;
  marketData: MarketDataResponse;
  universeSnapshots?: UniverseSnapshot[];
  riskFreeRate?: number;
};

type Series = Map<string, PriceBar[]>;
type SignalValues = Record<string, string | number | boolean>;

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

function addMonths(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return iso(d);
}

function assertApproved(strategy: StrategyDefinitionV1) {
  if (!strategy.approval.approved) {
    throw new Error('Backtest requires an approved strategy.');
  }
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function price(bar: PriceBar) {
  return bar.adjustedClose ?? bar.close;
}

function group(data: MarketDataResponse): Series {
  const grouped: Series = new Map();

  for (const bar of data.bars) {
    const items = grouped.get(bar.instrument.symbol) || [];
    items.push({
      date: bar.date,
      close: bar.close,
      adjustedClose: bar.adjustedClose,
      volume: bar.volume,
    });
    grouped.set(bar.instrument.symbol, items);
  }

  for (const items of grouped.values()) {
    items.sort((a, b) => a.date.localeCompare(b.date));
  }

  return grouped;
}

function allDates(series: Series) {
  return [
    ...new Set(
      [...series.values()].flatMap(items => items.map(bar => bar.date)),
    ),
  ].sort();
}

function monthEnds(dates: string[]) {
  const out: string[] = [];
  for (let i = 0; i < dates.length; i += 1) {
    if (
      i === dates.length - 1 ||
      dates[i].slice(0, 7) !== dates[i + 1].slice(0, 7)
    ) {
      out.push(dates[i]);
    }
  }
  return out;
}

function quarterEnds(dates: string[]) {
  return monthEnds(dates).filter(date =>
    [3, 6, 9, 12].includes(Number(date.slice(5, 7))),
  );
}

function annualEnds(dates: string[]) {
  return monthEnds(dates).filter(date => date.slice(5, 7) === '12');
}

function schedule(strategy: StrategyDefinitionV1, dates: string[]) {
  switch (strategy.rebalance.frequency.value) {
    case 'monthly':
      return monthEnds(dates);
    case 'quarterly':
      return quarterEnds(dates);
    case 'annually':
      return annualEnds(dates);
    case 'weekly':
      return dates.filter(
        (date, i) =>
          i === dates.length - 1 ||
          new Date(date).getUTCDay() >= new Date(dates[i + 1]).getUTCDay(),
      );
    case 'daily':
      return dates;
    default:
      throw new Error(
        `Unsupported walk-forward rebalance frequency '${strategy.rebalance.frequency.value}'.`,
      );
  }
}

function nextDate(dates: string[], date: string) {
  return dates.find(candidate => candidate > date);
}

function barOnOrBefore(bars: PriceBar[], date: string) {
  for (let i = bars.length - 1; i >= 0; i -= 1) {
    if (bars[i].date <= date) return bars[i];
  }
  return undefined;
}

function windowFor(
  bars: PriceBar[],
  indicator: Indicator,
  signalDate: string,
) {
  const parameters = indicator.parameters;
  let start = '0000-01-01';

  if (parameters.lookbackValue !== undefined) {
    const value = Number(parameters.lookbackValue);
    const unit = String(parameters.lookbackUnit || 'day');

    if (unit === 'month') start = addMonths(signalDate, -value);
    else if (unit === 'year') start = addMonths(signalDate, -12 * value);
    else {
      start = iso(
        new Date(
          new Date(`${signalDate}T00:00:00Z`).getTime() - value * DAY,
        ),
      );
    }
  }

  return bars.filter(bar => bar.date >= start && bar.date <= signalDate);
}

function membersAt(
  symbols: string[],
  snapshots: UniverseSnapshot[] | undefined,
  date: string,
  issues: BacktestIssue[],
) {
  if (!snapshots?.length) {
    issues.push({
      code: 'NON_POINT_IN_TIME_UNIVERSE',
      severity: 'warning',
      date,
      message:
        'No point-in-time universe snapshot supplied; available market-data symbols were used.',
    });
    return symbols;
  }

  const candidates = snapshots
    .filter(snapshot => snapshot.asOf <= date)
    .sort((a, b) => b.asOf.localeCompare(a.asOf));

  const snapshot = candidates[0];

  if (!snapshot) {
    issues.push({
      code: 'NO_UNIVERSE_SNAPSHOT',
      severity: 'error',
      date,
      message: 'No universe snapshot is available on or before signal date.',
    });
    return [];
  }

  if (!snapshot.pointInTime) {
    issues.push({
      code: 'NON_POINT_IN_TIME_UNIVERSE',
      severity: 'warning',
      date,
      message:
        'Universe snapshot is not point-in-time; survivorship bias may exist.',
    });
  }

  return snapshot.members
    .filter(
      member =>
        member.effectiveFrom <= date &&
        (!member.effectiveTo || member.effectiveTo >= date),
    )
    .map(member => member.instrument.symbol);
}

function averageRanks(
  items: { symbol: string; value: number }[],
  direction: 'ascending' | 'descending',
) {
  const sorted = items.slice().sort((a, b) =>
    direction === 'ascending' ? a.value - b.value : b.value - a.value,
  );

  const ranks = new Map<string, number>();
  let i = 0;

  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].value === sorted[i].value) {
      j += 1;
    }

    const averageRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k += 1) {
      ranks.set(sorted[k].symbol, averageRank);
    }
    i = j;
  }

  return ranks;
}

function metrics(
  nav: NavPoint[],
  turnover: number,
  riskFreeRate = 0,
): BacktestMetrics {
  if (nav.length < 2) {
    throw new Error('At least two NAV points are required.');
  }

  const returns: number[] = [];
  for (let i = 1; i < nav.length; i += 1) {
    returns.push(nav[i].nav / nav[i - 1].nav - 1);
  }

  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.length > 1
      ? returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
        (returns.length - 1)
      : 0;

  const annualizedVolatility = Math.sqrt(variance) * Math.sqrt(252);

  const years = Math.max(
    (new Date(nav.at(-1)!.date).getTime() -
      new Date(nav[0].date).getTime()) /
      (365.25 * DAY),
    1 / 365.25,
  );

  const totalReturn = nav.at(-1)!.nav / nav[0].nav - 1;
  const cagr = Math.pow(nav.at(-1)!.nav / nav[0].nav, 1 / years) - 1;

  const downside = returns.filter(value => value < 0);
  const downsideDeviation = downside.length
    ? Math.sqrt(
        downside.reduce((sum, value) => sum + value * value, 0) /
          downside.length,
      ) * Math.sqrt(252)
    : 0;

  let peak = nav[0].nav;
  let maxDrawdown = 0;

  for (const point of nav) {
    peak = Math.max(peak, point.nav);
    maxDrawdown = Math.min(maxDrawdown, point.nav / peak - 1);
  }

  return {
    totalReturn,
    cagr,
    annualizedVolatility,
    sharpe:
      annualizedVolatility > 0
        ? (mean * 252 - riskFreeRate) / annualizedVolatility
        : null,
    sortino:
      downsideDeviation > 0
        ? (mean * 252 - riskFreeRate) / downsideDeviation
        : null,
    maxDrawdown,
    turnover,
  };
}

export function runWalkForwardBacktest(
  input: BacktestInput,
): BacktestResult {
  const { strategy, marketData } = input;
  assertApproved(strategy);

  const issues: BacktestIssue[] = [];
  const series = group(marketData);
  const dates = allDates(series);

  if (dates.length < 2) {
    return {
      status: 'failed',
      nav: [],
      rebalances: [],
      signals: {},
      issues: [
        {
          code: 'INSUFFICIENT_DATA',
          severity: 'error',
          message: 'Insufficient market data.',
        },
      ],
      assumptions: [],
    };
  }

  const start = strategy.backtest.startDate.value!;
  const end = strategy.backtest.endDate.value || dates.at(-1)!;
  const liveDates = dates.filter(date => date >= start && date <= end);

  if (liveDates.length < 2) {
    return {
      status: 'failed',
      nav: [],
      rebalances: [],
      signals: {},
      issues: [
        {
          code: 'INSUFFICIENT_BACKTEST_DATES',
          severity: 'error',
          message: 'The selected backtest range contains fewer than two market dates.',
        },
      ],
      assumptions: [],
    };
  }

  const signalDates = schedule(strategy, liveDates);
  const initialCapital = Number(strategy.backtest.initialCapital.value);
  const costRate =
    (Number(strategy.backtest.transactionCostBps.value || 0) +
      Number(strategy.backtest.slippageBps.value || 0)) /
    10_000;

  let holdings = new Map<string, number>();
  let cashWeight = 1;
  let navValue = initialCapital;
  let priorDate = liveDates[0];
  let totalTurnover = 0;

  let previousSignalValues = new Map<string, SignalValues>();

  const nav: NavPoint[] = [
    {
      date: priorDate,
      nav: navValue,
      cashWeight,
    },
  ];

  const rebalances: RebalanceRecord[] = [];
  const signals: Record<string, SignalRow[]> = {};

  for (const signalDate of signalDates) {
    const executionDate = nextDate(liveDates, signalDate);
    if (!executionDate) continue;

    // Mark existing holdings forward to execution date.
    let grossPortfolioGrowth = cashWeight;

    for (const [symbol, weight] of holdings) {
      const securitySeries = series.get(symbol) || [];
      const previousBar = barOnOrBefore(securitySeries, priorDate);
      const executionBar = barOnOrBefore(securitySeries, executionDate);

      if (previousBar && executionBar) {
        grossPortfolioGrowth +=
          weight * (price(executionBar) / price(previousBar));
      } else {
        grossPortfolioGrowth += weight;
        issues.push({
          code: 'MISSING_HOLDING_PRICE',
          severity: 'warning',
          date: executionDate,
          symbol,
          message: 'Holding price missing; position carried flat.',
        });
      }
    }

    navValue *= grossPortfolioGrowth;

    const members = membersAt(
      [...series.keys()],
      input.universeSnapshots,
      signalDate,
      issues,
    );

    const rows: SignalRow[] = [];

    for (const symbol of members) {
      const securitySeries = series.get(symbol);
      if (!securitySeries) continue;

      const values: Record<string, number> = {};
      let calculationSucceeded = true;

      for (const indicator of strategy.indicators) {
        try {
          const bars = windowFor(securitySeries, indicator, signalDate);
          values[indicator.id] = calculateIndicator({
            indicator,
            bars,
          }).value;
        } catch (error) {
          calculationSucceeded = false;

          issues.push({
            code: 'INDICATOR_FAILED',
            severity: 'warning',
            date: signalDate,
            symbol,
            message:
              error instanceof Error
                ? error.message
                : 'Indicator calculation failed.',
          });

          break;
        }
      }

      if (!calculationSucceeded) continue;

      const latestBar = barOnOrBefore(securitySeries, signalDate);
      if (latestBar) {
        values.price = price(latestBar);
      }

      try {
        const filterEvaluation = evaluateAllConditions(strategy.filters, {
          current: values,
        });

        const entryEvaluation = evaluateAllConditions(strategy.entryRules, {
          current: values,
        });

        if (filterEvaluation.passed && entryEvaluation.passed) {
          rows.push({
            symbol,
            values,
            ranks: {},
            composite: 0,
          });
        }
      } catch (error) {
        issues.push({
          code: 'CONDITION_EVALUATION_FAILED',
          severity: 'warning',
          date: signalDate,
          symbol,
          message:
            error instanceof Error
              ? error.message
              : 'Filter or entry condition evaluation failed.',
        });
      }
    }

    for (const rule of strategy.ranking.rules) {
      const ranked = averageRanks(
        rows
          .map(row => ({
            symbol: row.symbol,
            value: row.values[rule.indicatorRef],
          }))
          .filter(item => finite(item.value)),
        rule.direction,
      );

      for (const row of rows) {
        row.ranks[rule.id] =
          ranked.get(row.symbol) ?? Number.POSITIVE_INFINITY;
      }
    }

    for (const row of rows) {
      row.composite = strategy.ranking.rules.reduce(
        (sum, rule) =>
          sum + (row.ranks[rule.id] ?? Number.POSITIVE_INFINITY) * rule.weight,
        0,
      );
    }

    rows.sort(
      (a, b) => a.composite - b.composite || a.symbol.localeCompare(b.symbol),
    );

    signals[signalDate] = rows;

    const currentSignalValues = new Map<string, SignalValues>(
      rows.map(row => [row.symbol, row.values]),
    );

    const selectionCount =
      strategy.selection.method.value === 'top_n'
        ? Number(strategy.selection.count.value)
        : rows.length;

    const selected = rows
      .slice(0, selectionCount)
      .map(row => row.symbol);

    const selectedAfterExitRules = selected.filter(symbol => {
      if (!strategy.exitRules.length || !holdings.has(symbol)) {
        return true;
      }

      const current = currentSignalValues.get(symbol);
      const previous = previousSignalValues.get(symbol);

      if (!current) return false;

      try {
        const exitEvaluation = evaluateAnyCondition(strategy.exitRules, {
          current,
          previous,
        });

        return !exitEvaluation.passed;
      } catch (error) {
        issues.push({
          code: 'EXIT_RULE_FAILED',
          severity: 'warning',
          date: signalDate,
          symbol,
          message:
            error instanceof Error
              ? error.message
              : 'Exit rule evaluation failed.',
        });

        // Fail closed. Do not continue holding a position if its exit
        // policy cannot be evaluated safely.
        return false;
      }
    });

    if (strategy.portfolio.weighting.value !== 'equal_weight') {
      throw new Error(
        'Walk-forward V1 currently supports equal_weight only.',
      );
    }

    const target = new Map<string, number>();

    /*
     * If cash is allowed and fewer securities survive than the intended
     * Top-N size, retain the unused target slots as cash.
     */
    const targetWeight = selectedAfterExitRules.length
      ? strategy.portfolio.cashAllowed.value
        ? 1 / Math.max(selectionCount, selectedAfterExitRules.length)
        : 1 / selectedAfterExitRules.length
      : 0;

    for (const symbol of selectedAfterExitRules) {
      target.set(symbol, targetWeight);
    }

    const targetCashWeight = Math.max(
      0,
      1 - [...target.values()].reduce((a, b) => a + b, 0),
    );

    const union = new Set([...holdings.keys(), ...target.keys()]);
    let turnover = 0;

    for (const symbol of union) {
      turnover += Math.abs(
        (target.get(symbol) || 0) - (holdings.get(symbol) || 0),
      );
    }

    // One-way turnover.
    turnover /= 2;

    const cost = navValue * turnover * costRate;
    navValue -= cost;
    totalTurnover += turnover;

    const previousSymbols = new Set(holdings.keys());
    const currentSymbols = new Set(target.keys());

    const entries = [...currentSymbols].filter(
      symbol => !previousSymbols.has(symbol),
    );

    const holds = [...currentSymbols].filter(symbol =>
      previousSymbols.has(symbol),
    );

    const exits = [...previousSymbols].filter(
      symbol => !currentSymbols.has(symbol),
    );

    holdings = target;
    cashWeight = targetCashWeight;
    priorDate = executionDate;

    rebalances.push({
      signalDate,
      executionDate,
      selected: [...target].map(([symbol, weight]) => ({
        symbol,
        weight,
      })),
      entries,
      holds,
      exits,
      turnover,
      cost,
    });

    nav.push({
      date: executionDate,
      nav: navValue,
      cashWeight,
    });

    previousSignalValues = currentSignalValues;
  }

  // Final mark-to-market.
  const finalDate = liveDates.at(-1)!;

  if (finalDate > priorDate) {
    let grossPortfolioGrowth = cashWeight;

    for (const [symbol, weight] of holdings) {
      const securitySeries = series.get(symbol) || [];
      const previousBar = barOnOrBefore(securitySeries, priorDate);
      const finalBar = barOnOrBefore(securitySeries, finalDate);

      grossPortfolioGrowth +=
        previousBar && finalBar
          ? weight * (price(finalBar) / price(previousBar))
          : weight;
    }

    navValue *= grossPortfolioGrowth;

    nav.push({
      date: finalDate,
      nav: navValue,
      cashWeight,
    });
  }

  const fatal = issues.some(issue => issue.severity === 'error');

  return {
    status: fatal ? 'partial' : 'success',
    nav,
    rebalances,
    signals,
    metrics:
      nav.length > 1
        ? metrics(nav, totalTurnover, input.riskFreeRate)
        : undefined,
    issues,
    assumptions: [
      'Signals use only data available on or before signalDate.',
      'Trades occur on the next available market date.',
      'Adjusted close is used for portfolio valuation.',
      'All SDL filters must pass.',
      'All SDL entry rules must pass.',
      'Any SDL exit rule can force an exit.',
      'V1 supports equal-weight portfolios.',
      'Transaction costs and slippage are applied to one-way turnover.',
      'Missing held-security prices are carried flat and reported as warnings.',
    ],
  };
}

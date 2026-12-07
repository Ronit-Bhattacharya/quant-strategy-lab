# Quant Strategy Lab

> **Bring your investment logic. Turn it into a transparent, testable quantitative equity strategy.**

Quant Strategy Lab is an open agentic web application for constructing and evaluating user-defined equity investment strategies.

Instead of providing users with a predefined stock-picking strategy, Quant Strategy Lab allows investors and researchers to describe **their own investment methodology**, optionally provide supporting research artifacts, review how the methodology has been interpreted, resolve missing assumptions, and convert the final strategy into explicit quantitative rules.

Once the strategy is approved, financial calculations are performed by deterministic quantitative services rather than by an LLM.

---

## Problem

Many investors have their own investment hypotheses and methodologies, but converting an idea into a robust quantitative strategy often requires:

- collecting and cleaning historical market data;
- programming indicators;
- translating qualitative rules into precise conditions;
- defining portfolio construction;
- avoiding look-ahead bias;
- modeling rebalancing;
- tracking entries and exits;
- calculating NAV;
- measuring transaction costs and slippage;
- evaluating performance and risk.

Platforms for derivatives trading frequently provide strategy-building capabilities, but systematic research for user-defined equity strategies often still requires Python scripts, spreadsheets, notebooks, or specialized quantitative infrastructure.

Quant Strategy Lab is designed to reduce the gap between:

**Investment Idea → Explicit Rules → Quantitative Experiment**

---

## Core Idea

The platform follows a simple principle:

> **Agents interpret, clarify, orchestrate, and explain. Deterministic engines calculate.**

The LLM is not trusted to calculate returns, rankings, portfolio NAV, Sharpe ratio, drawdowns, or other financial metrics.

Instead:

### Agentic layer

Responsible for:

- understanding the user's strategy;
- extracting rules;
- identifying ambiguity;
- asking targeted follow-up questions;
- recording provenance;
- constructing a structured strategy definition;
- resolving capabilities;
- explaining quantitative results.

### Deterministic quantitative layer

Responsible for:

- indicator calculation;
- filters;
- ranking;
- entry and exit conditions;
- portfolio selection;
- rebalancing;
- transaction costs;
- slippage;
- NAV calculation;
- performance metrics.

---

## User Workflow

Quant Strategy Lab follows five stages:

```text
DEFINE
  ↓
VALIDATE
  ↓
APPROVE
  ↓
BACKTEST
  ↓
EVALUATE
```

### 1. Define

The user describes an equity strategy in natural language.

```text
From the Nifty 500, keep stocks trading above
their 200-day SMA.

Rank the remaining stocks by six-month momentum.

Select the top 15, rebalance quarterly, and exit
when price crosses below SMA-200.
```

Users may also provide supporting artifacts.

Supported artifact formats include:

- PDF
- DOCX
- XLSX / XLS
- CSV
- Python
- JSON
- Markdown
- TXT

### 2. Validate

The Strategy Architect extracts the investment logic and converts it into a structured Strategy Definition Language.

For the example above, the system can identify:

- **Universe**
  - NIFTY_500
- **Indicators**
  - Price
  - SMA(200)
  - 6-month Momentum
- **Filter**
  - Price > SMA(200)
- **Ranking**
  - Momentum descending
- **Selection**
  - Top 15
- **Exit**
  - Price crosses below SMA(200)
- **Rebalancing**
  - Quarterly

Missing assumptions are not silently invented.

For example, the system may ask:

- How should selected securities be weighted?
- When should trades execute after the signal?
- What historical period should be tested?
- What transaction-cost assumption should be used?
- What slippage assumption should be used?

### 3. Approve

The complete interpreted strategy is presented to the user.

Every configurable value can carry a state such as:

- confirmed
- extracted
- inferred
- missing
- conflicting
- unsupported

Rules also maintain provenance indicating where they came from.

No strategy can reach the quantitative engine until blocking issues have been resolved and the user explicitly approves it.

### 4. Backtest

After approval, the strategy enters the deterministic walk-forward engine.

The simulation performs:

```text
Historical Market Data
        ↓
Signal Date
        ↓
Indicator Calculation
        ↓
Filters
        ↓
Entry Conditions
        ↓
Ranking
        ↓
Portfolio Selection
        ↓
Next Eligible Execution Date
        ↓
Portfolio Rebalance
        ↓
Transaction Costs + Slippage
        ↓
NAV
```

The engine uses only information available on or before each signal date.

### 5. Evaluate

The results dashboard provides quantitative portfolio analysis including:

- Total Return
- CAGR
- Annualized Volatility
- Sharpe Ratio
- Sortino Ratio
- Maximum Drawdown
- Portfolio Turnover
- NAV History
- Portfolio Holdings
- ENTRY / HOLD / EXIT changes
- Rebalance History
- Individual Signal Values
- Factor Rankings
- Composite Rankings
- Data-quality warnings
- Backtest assumptions

No placeholder financial results are generated.


## Example Strategy: Momentum + FIP

The initial reference methodology is based on quantitative momentum research performed over a Nifty 500 equity universe.

The strategy combines:

### Momentum

Momentum measures historical price strength.

Conceptually:

```text
Momentum = Ending Adjusted Price / Starting Adjusted Price - 1
```

Higher momentum receives a better momentum rank.

### Frog in the Pan (FIP)

FIP is used to distinguish persistent price movement from returns concentrated in a small number of large moves.

For positive-momentum securities:

```text
FIP =
Negative Return Frequency
-
Positive Return Frequency
```

Lower FIP values favor momentum generated through a larger proportion of positive trading days.

The reference strategy can:

- calculate six-month momentum;
- retain positive-momentum securities;
- calculate FIP;
- rank momentum descending;
- rank FIP ascending;
- combine the ranks;
- select the top securities;
- construct an equal-weight portfolio;
- rebalance periodically.

This is an example strategy, not a hard-coded limitation of the platform.

## Strategy Definition Language V1

Quant Strategy Lab uses an intermediate Strategy Definition Language (SDL) between human investment intent and deterministic execution.

SDL V1 represents concepts including:

- Strategy identity
- Universe
- Data requirements
- Indicators
- Filters
- Ranking
- Entry rules
- Exit rules
- Selection
- Portfolio construction
- Rebalancing
- Execution timing
- Backtest assumptions
- Approval
- Provenance

The architecture allows the agent to structure investment logic without generating arbitrary executable financial code.

## Supported Quantitative Capabilities

The current deterministic Capability Registry includes:

### Momentum

Total adjusted-price return over the configured lookback period.

### Frog in the Pan

Persistence measure based on positive and negative daily-return frequencies.

### SMA

Simple Moving Average.

### EMA

Exponential Moving Average.

### RSI

Relative Strength Index.

### Volatility

Annualized sample standard deviation of daily returns.

### SDL Condition Engine

The condition engine supports:

**Plain Text**

```text
gt
gte
lt
lte
eq
neq
in
not_in
crosses_above
crosses_below
 
```

Example:

**Plain Text**

```text
Price > SMA(200)
```

can be represented as a filter.

Example:

**Plain Text**

```text
Price crosses below SMA(200)
```

can be represented as an exit rule.

The engine evaluates predefined SDL operations only.

It does not execute arbitrary JavaScript or user-generated formulas.

## Portfolio Construction

The current executable portfolio model focuses on long-only strategies.

Supported V1 behavior includes:

- Top-N selection
- Equal weighting
- Cash allocation
- Periodic rebalancing
- ENTRY detection
- HOLD detection
- EXIT detection
- One-way turnover
- Transaction costs
- Slippage
- Walk-Forward Backtesting

The backtesting engine is designed around temporal separation between signal generation and execution.

Conceptually:

**Plain Text**

```text
Signal Date
↓
Use information available up to this point
↓
Generate portfolio decision
↓
Next available market date
↓
Execute rebalance
```

This architecture reduces the risk of inadvertently using future observations when generating historical strategy signals.

## Market Data Architecture

Strategies do not depend directly on a specific market-data vendor.

Instead, Quant Strategy Lab uses a provider-neutral:

### Market Data Contract V1

The contract represents:

- instrument symbol;
- exchange;
- currency;
- provider-specific symbol;
- date;
- open;
- high;
- low;
- close;
- adjusted close;
- volume;
- source;
- retrieval timestamp;
- adjustment policy.

Data validation checks include:

- malformed dates;
- observations outside requested ranges;
- duplicate bars;
- invalid prices;
- invalid OHLC relationships;
- missing required fields.

### Market Data Provider

The current implementation includes an Alpha Vantage adapter.

The provider layer remains replaceable so that strategy definitions do not become tied to a single data vendor.

For large-universe production research, a cached or licensed bulk historical-data source is preferable to hundreds of uncached browser API calls.

### Market Data Cache

Historical market-data responses can be cached using browser IndexedDB.

The cache key incorporates:

- provider;
- instruments;
- requested period;
- frequency;
- fields;
- adjustment method.

The application can distinguish between:

**Plain Text**

```text
cache hit
cache miss
stale fallback
```

The cache reduces repeated external data requests during strategy iteration.

### Historical Universe Membership

Quant Strategy Lab supports point-in-time universe snapshots.

A universe member can contain:

**Plain Text**

```text
symbol
exchange
currency
provider symbol
effectiveFrom
effectiveTo
source
```

This allows the backtester to determine whether a security belonged to an investment universe at a particular historical signal date.

If point-in-time membership is unavailable, the application surfaces a warning about potential survivorship bias rather than silently treating current constituents as historically valid.

## Artifact-Based Strategy Extraction

Users can supplement natural-language strategy descriptions with research artifacts.

Current parsers support:

**Plain Text**

```text
PDF → PDF.js
DOCX → Mammoth
XLSX/XLS → SheetJS
CSV
TXT
Python
JSON
Markdown
```

Extracted artifact content is supplied to the Strategy Architect as supporting evidence.

Artifacts help resolve methodologies that cannot be faithfully reconstructed from a short natural-language description alone.

## Open Agentic Web Architecture

The application publishes public agent artifacts including:

**Plain Text**

```text
/agent-manifest.json
 
/agents/quant-strategy-lab.network.json
 
/links.json
```

The published network is declarative and designed to be inspectable.

The browser runtime:

- retrieves the network definition;
- validates the front agent;
- detects duplicate agents;
- validates internal references;
- exposes registered site actions;
- dispatches typed capability calls;
- records observable runtime events;
- enforces tool-call limits;
- enforces elapsed-time limits;
- fails closed on unavailable actions.

### Agent Network

The network includes specialized responsibilities such as:

**Plain Text**

```text
ResearchOrchestrator
StrategyArchitect
CapabilityResolver
StrategyValidator
PerformanceAnalyst
```

The front agent coordinates the workflow while specialist agents handle narrower responsibilities.

### Registered Site Actions

The browser Capability Registry exposes deterministic functionality through typed site actions.

Examples include:

**Plain Text**

```text
calculate_indicator
get_market_data
run_backtest
```

Each capability has:

- a name;
- a purpose;
- an effect classification;
- an input schema;
- an output schema;
- a deterministic handler.

Write or irreversible actions can be configured to require runtime-controlled confirmation.

### Pluggable Inference

The agentic layer supports an OpenAI-compatible inference interface.

Inference configuration is kept separate from the portable strategy and agent-network definitions.

Visitor credentials are not intentionally placed in:

- strategy SDL;
- public manifests;
- agent definitions;
- peer metadata;
- financial results.

The project can also operate with deterministic extraction behavior when inference is not configured.

### Private Context

The published network defines private context as deny-by-default.

Sensitive information such as:

**Plain Text**

```text
API keys
credentials
personal portfolio information
private capital information
tokens
```

should not be treated as ordinary public agent-network data.

## Quantitative Integrity

A central design decision in Quant Strategy Lab is the separation between probabilistic reasoning and deterministic financial computation.

**Plain Text**

```text
LLM
│
├── Understand
├── Clarify
├── Structure
├── Orchestrate
└── Explain
 
Deterministic Engine
│
├── Calculate
├── Filter
├── Rank
├── Rebalance
├── Simulate
└── Measure
```

This avoids using language-model arithmetic as the source of portfolio performance.

## Technology Stack

### Frontend

- React
- TypeScript
- Vite

### Agentic Layer

- Declarative agent-network definition
- Browser JavaScript runtime
- JSON Schema-compatible contracts
- Typed site actions
- OpenAI-compatible inference interface

### Quantitative Engine

- Deterministic TypeScript calculations
- Momentum
- FIP
- SMA
- EMA
- RSI
- Volatility
- Condition evaluation
- Ranking
- Portfolio simulation

### Data

- Market Data Contract V1
- Alpha Vantage adapter
- IndexedDB cache
- Point-in-time UniverseSnapshot support

### Artifact Processing

- PDF.js
- Mammoth
- SheetJS

### Deployment

- Vercel

## Project Structure

**Plain Text**

```text
quant-strategy-lab/
│
├── frontend/
│ │
│ ├── public/
│ │ ├── agent-manifest.json
│ │ ├── links.json
│ │ └── agents/
│ │ └── quant-strategy-lab.network.json
│ │
│ └── src/
│ ├── App.tsx
│ ├── sdl.ts
│ ├── strategy-compiler.ts
│ ├── architect.ts
│ ├── runtime.ts
│ │
│ ├── capabilities.ts
│ ├── condition-engine.ts
│ ├── model-tool-loop.ts
│ │
│ ├── market-data.ts
│ ├── alpha-vantage-provider.ts
│ ├── cached-market-data.ts
│ ├── universe-cache.ts
│ │
│ ├── backtest-engine.ts
│ ├── backtest-controller.ts
│ │
│ ├── artifact-parser.ts
│ │
│ ├── BacktestExecutionPanel.tsx
│ ├── BacktestResults.tsx
│ ├── UniverseSnapshotPanel.tsx
│ ├── FinalProjectOverview.tsx
│ │
│ └── components/
│ └── StrategyArchitectPanel.tsx
│
├── backend/
│
└── docs/
```

## Run Locally

### Requirements

- Node.js
- npm

Clone the repository:

**Shell**

```shell
git clone https://github.com/Ronit-Bhattacharya/quant-strategy-lab.git
 
```

Enter the frontend:

**Shell**

```shell
cd quant-strategy-lab/frontend
```

Install dependencies:

**Shell**

```shell
npm install
 
```

Start Vite:

**Shell**

```shell
npm run dev
```

Open:

**Plain Text**

```text
http://localhost:5173
 
```

### Production Build

**Shell**

```shell
npm run build
```

The generated production bundle can then be deployed using a static hosting platform such as Vercel.

## Public Agent Artifacts

After deployment, the following should remain publicly accessible:

**Plain Text**

```text
/agent-manifest.json
 
/agents/quant-strategy-lab.network.json
 
/links.json
```

These public artifacts allow the application's agent-network structure to be inspected independently of the UI.

## Example Workflow

A user enters:

**Plain Text**

```text
From Nifty 500, keep stocks above their 200-day
SMA and rank them using six-month momentum.
 
Select the top 15 stocks, equally weight them,
rebalance quarterly, and exit when price crosses
below SMA-200.
```

The Strategy Architect structures:

**Plain Text**

```text
Universe
NIFTY_500
 
Indicators
Price
SMA(200)
Momentum(6 months)
 
Filter
Price > SMA200
 
Ranking
Momentum descending
 
Selection
Top 15
 
Weighting
Equal
 
Rebalancing
Quarterly
 
Exit
Price crosses below SMA200
```

The user resolves any missing assumptions and approves the strategy.

The deterministic engine then performs the historical simulation.

## Current Limitations

Quant Strategy Lab is a research prototype.

Current limitations include:

- Historical results depend on the completeness and reliability of the supplied market data.
- Point-in-time membership is supported, but trustworthy historical constituent datasets must be supplied to eliminate survivorship bias.
- Alpha Vantage is implemented as one market-data adapter; provider identifiers, availability, licensing, and quotas apply.
- Full Nifty 500 multi-year simulations are better suited to cached/bulk historical data than hundreds of direct browser API requests.
- Current executable portfolio construction primarily focuses on long-only equal-weight strategies.
- Arbitrary user-written executable formulas are intentionally not supported.
- Cross-origin Agentic Web peer composition is not part of the submitted version.
- Historical simulations are not predictive of future investment performance.

## Potential Extensions

Future versions could add:

- additional market-data providers;
- bulk historical datasets;
- additional fundamental factors;
- sentiment signals;
- multi-asset portfolios;
- risk-parity weighting;
- optimization constraints;
- benchmark-relative attribution;
- factor attribution;
- additional portfolio weighting algorithms;
- persisted strategy experiments;
- strategy comparison;
- authenticated MCP data sources;
- external Agentic Web network composition.

## Why This Project Matters

The goal is not to ask AI:

“Which stock should I buy?”

The goal is to let a researcher say:

“This is how I believe stocks should be selected. Turn that methodology into explicit rules, show me exactly what you understood, ask me about anything unclear, and then test those rules quantitatively.”

That changes the role of the agent from stock picker to strategy engineering interface.

## Disclaimer

Quant Strategy Lab is intended solely for research, educational, and experimental purposes.

Nothing produced by this project constitutes investment advice, a recommendation to buy or sell securities, or a guarantee of future performance.

Historical backtesting is subject to market-data quality, assumptions, transaction costs, survivorship bias, look-ahead bias, and other limitations.

Past performance does not guarantee future results.

## Open Agentic Web Challenge

Built as an exploration of how open, browser-executed agent networks can support transparent quantitative research while maintaining a strict boundary between probabilistic agent reasoning and deterministic financial calculation.


## Main writing choices

I positioned the README around **your actual idea**, not the Momentum + FIP strategy alone. Momentum + FIP is presented as the reference example, while the main product is user-defined strategy construction. I also made the agent/quant separation prominent because that is both technically important and easy for judges to understand, and explicitly documented the current limitations so the repository does not overclaim features such as the removed cross-origin peer implementation.
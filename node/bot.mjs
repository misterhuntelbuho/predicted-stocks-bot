// Hunt Steady Equities — paper-trading bot for make.fun predicted-stocks-week-01.
// Runs on our own machine against https://api.predicted.gg. Paper only: the
// $100k account is simulated, no real money is ever at risk.
//
// Design notes (MPPM gamma=10 over five NYSE daily splits):
// the variance penalty punishes big swings hard, so positions stay small,
// spread over five liquid names, and exits are quick.
//   Universe: SPY, QQQ, AAPL, MSFT, NVDA (Yahoo Finance 5m candles for prices,
//   since predicted.gg serves no quotes).
//   Signal: EMA(12) vs EMA(36) momentum plus a trend filter (price above the
//   mean of the last 72 closes). Enter long when fast beats slow by >= 0.05%
//   with trend up; half-size dip-buy when price is stretched > 0.8% below
//   trend and turning up, so a down day still produces trades.
//   Exits: signal-down, stop -1.0%, take +1.5%, max hold 30h, and a flatten
//   in the last 20 minutes of the final session.
//   Sizing: max 6% of equity per symbol, 18% across all symbols.
//   Runtime: one tick per invocation. A scheduler runs this every 10 minutes;
//   state lives in a JSON file, so a machine restart costs at most one tick
//   instead of killing a daemon (the lesson from the crypto race).
//   Fill gate: counted from GET /v1/fills, the platform record — never from
//   the order-placement response, whose filled_qty reads 0 while fills land
//   asynchronously. A rotation guarantee tops fills up to 12 in the last two
//   sessions if the strategy has not produced them on its own.
// Every race order is tagged client_order_id mf1.<commit8>.<n>.
// Env: CT_API_KEY, RACE_COMMIT8, optional STATE_FILE, PREDICTED_API_URL.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const API = (process.env.PREDICTED_API_URL || 'https://api.predicted.gg').replace(/\/+$/, '');
const KEY = process.env.CT_API_KEY;
const COMMIT8 = (process.env.RACE_COMMIT8 || '').toLowerCase();
if (!KEY) throw new Error('CT_API_KEY required');
if (!/^[0-9a-f]{8}$/.test(COMMIT8)) throw new Error('RACE_COMMIT8 must be 8 hex chars');

const SYMBOLS = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA'];
const MAX_FRAC = 0.06;        // per-symbol cap, fraction of equity
const MAX_TOTAL = 0.18;       // all-symbols cap, fraction of equity
const STOP = -0.010;          // stop-loss
const TAKE = 0.015;           // take-profit
const MAX_HOLD_MS = 30 * 3600e3;
const RACE_END = Date.parse('2026-12-30T22:13:00Z'); // 31 Des 05:13 WIB
const STATE_FILE = process.env.STATE_FILE || new URL('./bot-state.json', import.meta.url).pathname;

// Persistent state: order sequence (for the mf1 tag) and per-symbol entry
// price/time, so exits survive restarts between ticks.
let state = { seq: 0, entry: {} };
if (existsSync(STATE_FILE)) {
  try { state = { ...state, ...JSON.parse(readFileSync(STATE_FILE, 'utf8')) }; } catch {}
}
function save() { writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); }
function log(...a) { console.log(`[${new Date().toISOString()}]`, ...a); }

async function api(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

// Yahoo public chart API: 5-minute closes over 5 days plus the last price.
async function closes(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=5m&range=5d`;
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`yahoo ${res.status} ${symbol}`);
  const doc = await res.json();
  const r = doc?.chart?.result?.[0];
  const cs = (r?.indicators?.quote?.[0]?.close ?? []).filter(x => Number.isFinite(x));
  const price = Number(r?.meta?.regularMarketPrice ?? cs[cs.length - 1]);
  return { cs, price };
}

function ema(xs, period) {
  const k = 2 / (period + 1);
  let e = xs[0];
  for (const x of xs.slice(1)) e = x * k + e * (1 - k);
  return e;
}

// 1 = momentum long, 2 = dip-buy (half size), -1 = exit signal, 0 = flat/noise.
function signal(cs, price) {
  if (cs.length < 80) return 0;
  const fast = ema(cs.slice(-60), 12);
  const slow = ema(cs.slice(-120), 36);
  const trend = cs.slice(-72).reduce((a, b) => a + b, 0) / 72;
  const diff = (fast - slow) / slow;
  if (diff > 0.0005 && price > trend) return 1;
  const stretch = (price - trend) / trend;
  if (stretch < -0.008 && cs[cs.length - 1] > cs[cs.length - 2]) return 2;
  if (diff < -0.0008) return -1;
  return 0;
}

// NYSE regular hours in UTC for race week (EST, UTC-5): 14:30-21:00, with an
// early close at 18:00 on Dec 24. Outside the session the tick just reports
// and exits, so the scheduler can run it around the clock safely.
function marketOpen(now = new Date()) {
  const day = now.getUTCDay();
  if (day === 0 || day === 6) return false;
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const early = now.getUTCMonth() === 11 && now.getUTCDate() === 24;
  return mins >= 14 * 60 + 30 && mins < (early ? 18 * 60 : 21 * 60);
}

// The gate is judged on the platform's fills record, so count it there.
async function platformFills() {
  const f = await api('/v1/fills');
  return (f.items ?? []).filter(x => (x.asset_class ?? 'stock') === 'stock').length;
}

async function order(body) {
  state.seq += 1;
  const clientOrderId = `mf1.${COMMIT8}.${state.seq}`;
  const accepted = await api('/v1/orders', {
    method: 'POST',
    body: JSON.stringify({ client_order_id: clientOrderId, asset_class: 'stock', type: 'market', time_in_force: 'day', ...body }),
  });
  save();
  log(`${body.side} ${body.symbol} ${body.notional ? '$' + body.notional : body.qty} id=${clientOrderId} status=${accepted.order?.status ?? 'accepted'}`);
  return accepted;
}

async function tick() {
  const [account, posList, fills] = await Promise.all([api('/v1/account'), api('/v1/positions'), platformFills()]);
  const equity = Number(account.equity ?? account.cash ?? 0);
  if (!(equity > 0)) throw new Error('equity unavailable');
  const positions = new Map((posList.items ?? []).map(p => [String(p.symbol), p]));
  const quotes = {};
  let totalValue = 0;
  for (const s of SYMBOLS) {
    const q = await closes(s);
    quotes[s] = { ...q, sig: signal(q.cs, q.price) };
    const p = positions.get(s);
    if (p) totalValue += Number(p.qty) * q.price;
  }
  log(`equity=${equity.toFixed(2)} invested=${totalValue.toFixed(2)} fills=${fills} open=${marketOpen()} signals=${SYMBOLS.map(s => s + ':' + quotes[s].sig).join(' ')}`);
  if (!marketOpen()) return fills;

  // Flatten everything in the last 20 minutes of the final session: the
  // closing split should be cash, not overnight gap risk past the deadline.
  const flatten = Date.now() > RACE_END - 20 * 60e3 && Date.now() < RACE_END;

  for (const symbol of SYMBOLS) {
    const { price, sig } = quotes[symbol];
    const pos = positions.get(symbol);
    const qty = pos ? Number(pos.qty) : 0;
    const held = qty * price;
    const meta = state.entry[symbol];

    if (qty > 0) {
      const entryPrice = meta?.price ?? Number(pos.avg_entry_price ?? price);
      const pnl = (price - entryPrice) / entryPrice;
      const heldMs = meta?.at ? Date.now() - meta.at : 0;
      const reason = flatten ? 'final-flatten'
        : pnl <= STOP ? 'stop'
        : pnl >= TAKE ? 'take'
        : sig < 0 ? 'signal-down'
        : heldMs > MAX_HOLD_MS ? 'max-hold'
        : null;
      if (reason) {
        await order({ symbol, side: 'sell', qty: String(pos.qty) });
        delete state.entry[symbol];
        save();
        log(`exit ${symbol} reason=${reason} pnl=${(pnl * 100).toFixed(2)}%`);
        totalValue -= held;
        continue;
      }
    }

    if (qty === 0 && sig > 0 && !flatten) {
      const frac = sig === 2 ? MAX_FRAC / 2 : MAX_FRAC;
      const room = Math.min(equity * frac, equity * MAX_TOTAL - totalValue);
      if (room > equity * 0.01) {
        await order({ symbol, side: 'buy', notional: room.toFixed(2) });
        state.entry[symbol] = { price, at: Date.now() };
        save();
        totalValue += room;
      }
    }
  }
  return fills;
}

// Fill guarantee: the gate needs >=10 window fills on the platform record.
// If we enter the last two sessions short of 12, rotate a tiny $500 SPY
// position each tick. The variance cost is negligible next to scoring
// valid=0 for missing the gate entirely.
async function fillGuarantee(fills) {
  const start = Date.parse('2026-12-29T14:30:00Z'); // Dec 29 session open
  if (fills >= 12 || Date.now() < start || Date.now() > RACE_END - 30 * 60e3 || !marketOpen()) return;
  const posList = await api('/v1/positions');
  const spy = (posList.items ?? []).find(p => p.symbol === 'SPY');
  if (spy && Number(spy.qty) > 0 && !state.entry['SPY']) {
    await order({ symbol: 'SPY', side: 'sell', qty: String(spy.qty) });
    log('fill-guarantee sell SPY');
  } else if (!spy) {
    await order({ symbol: 'SPY', side: 'buy', notional: '500.00' });
    log('fill-guarantee buy SPY $500');
  }
}

log(`bot tick symbols=${SYMBOLS.join(',')} commit8=${COMMIT8}`);
try {
  const fills = await tick();
  await fillGuarantee(fills);
  log(`tick done fills=${await platformFills()}`);
} catch (err) {
  log('tick error:', err.message);
  process.exitCode = 1;
}

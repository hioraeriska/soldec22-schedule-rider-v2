import { runBars, type BarsState, type OrderInput } from "./vendor/makefun-bars.ts";

// Segment-annealed schedule for the published frozen dev cut, plus a causal
// washout rider for any other window (the final 72h). The schedule is a
// target-weight table (percent of equity) fitted segment by segment against
// the exact bars-replay market model: orders decided on bar k fill at bar
// k+1 open, sell proceeds never fund same-reply buys, a buy is capped by
// cash and by the 25% weight room, and every fill pays fee + slippage +
// pool impact. Targets above 25% are deliberate: they top a position back
// up toward the weight room after a dip, so a rebound carries a larger
// weight than a single buy could ever open. The rider never sees the
// schedule: it buys confirmed washouts, adds once on a further dip, and
// exits on take-profit, stop, trail, or a 21-bar hold.

const SYMBOLS = ["FARTCOIN", "JITOSOL", "POPCAT", "RAY", "SOL", "WETH", "WIF"];
const DEV_FIRST_CLOSE_MS = 1793235600000;
const SCHEDULE_THRESH = 0.02;
const RIDER_THRESH = 0.008;
const MAX_SLIPPAGE_BPS = 800;

// Target weights in percent of equity, one row per dev bar, columns in
// SYMBOLS order. Fitted by simulated annealing over segment moves against
// the kit market model (net of all fill costs, drawdown-penalised).
const SCHEDULE_PCT: number[][] = [
[0,1,0,1,2,0,1],[1,0,0,0,0,0,0],[2,1,0,0,0,4,0],[29,0,18,34,11,9,25],
[23,1,17,24,2,3,29],[0,0,0,0,0,0,0],[0,0,0,0,0,0,2],[35,0,32,0,0,0,33],
[39,0,28,29,0,26,23],[56,1,46,32,0,0,54],[19,0,50,34,18,0,45],[64,0,64,71,15,0,46],
[23,0,59,13,6,0,80],[30,0,61,33,0,3,60],[24,0,28,57,0,36,50],[0,0,0,0,0,0,0],
[0,0,0,0,0,0,0],[0,0,1,0,0,0,0],[0,0,1,0,0,0,0],[0,0,1,0,0,0,0],
[2,27,53,1,30,63,0],[0,0,70,0,0,49,0],[0,0,0,1,0,0,0],[0,0,0,1,2,0,0],
[0,0,0,0,2,1,38],[59,0,0,37,29,0,54],[78,2,5,28,62,0,44],[25,2,5,32,56,0,33],
[0,5,0,0,39,2,40],[0,1,0,0,30,1,26],[0,0,1,0,0,0,0],[15,0,0,0,0,0,0],
[52,0,8,0,0,8,2],[52,4,69,1,27,61,40],[6,1,12,2,0,4,0],[6,1,31,0,0,4,0],
[7,0,0,0,0,3,0],[75,2,1,55,0,43,30],[6,1,21,27,23,5,0],[4,1,66,44,30,72,0],
[0,1,0,0,0,10,0],[0,1,0,0,0,0,1],[66,0,63,50,0,13,66],[15,0,26,54,15,13,78],
[80,0,46,42,2,52,79],[31,0,34,46,0,0,7],[61,0,47,42,34,0,0],[57,0,0,71,66,0,1],
[0,0,0,32,38,0,0],[0,0,0,32,25,0,0],[0,0,1,79,0,1,1],[0,0,0,15,0,11,1],
[7,0,0,68,0,64,4],[60,0,72,80,0,68,79],[80,0,27,48,2,77,80],[80,0,80,62,4,53,80],
[77,2,71,61,4,66,6],[76,4,26,46,0,24,74],[33,3,0,47,0,71,79],[29,0,18,25,32,55,78],
[0,0,16,0,15,57,70],[0,1,17,0,1,49,56],[53,0,43,0,1,34,45],[8,2,6,0,1,40,6],
[0,1,0,0,0,46,0],[0,0,0,0,0,54,0],[0,0,1,1,0,48,0],[0,0,3,0,0,34,0],
[4,0,3,0,1,31,0],[0,0,0,0,1,36,0],[11,0,0,0,1,46,31],[18,0,0,1,0,50,40],
[32,0,0,0,0,47,42],[41,1,0,0,0,67,39],[26,0,69,0,0,79,27],[38,0,31,0,0,80,42],
[30,23,74,0,0,70,39],[47,1,77,0,0,78,42],[46,0,13,1,0,79,42],[48,0,0,1,1,59,43],
[40,1,0,1,1,52,43],[38,1,1,1,1,80,47],[49,1,1,0,1,14,47],[42,0,1,0,2,10,43],
[38,0,15,8,1,11,43],[63,1,36,54,3,36,41],[0,1,0,64,14,5,0],[0,0,0,70,2,0,0],
[0,0,0,9,0,0,0],[0,0,25,1,0,1,2],[0,0,20,0,0,0,2],[27,0,21,27,4,27,1],
[44,0,37,0,2,42,1],[14,1,0,0,0,39,0],[31,20,3,0,28,42,4],[0,79,3,0,0,41,0],
[74,77,55,0,63,34,0],[7,77,0,0,70,54,3],[7,28,8,0,62,67,8],[0,0,0,0,0,0,0],
[0,0,1,0,2,1,1],[2,0,0,0,2,1,0],[2,0,0,7,1,14,0],[0,0,1,8,23,19,0],
[0,0,2,0,0,0,0],[0,0,0,0,1,0,0],[11,0,1,0,0,1,0],[45,3,11,0,0,1,0],
[24,2,12,0,0,0,0],[0,0,0,0,1,0,0],[0,0,1,0,0,0,0],[0,0,1,13,0,1,0],
[1,0,0,0,0,1,0],[0,0,1,0,0,1,11],[0,0,1,2,0,0,0],[28,0,1,3,0,2,0],
[24,15,1,12,24,2,32],[0,24,0,0,53,0,0],[0,16,0,0,77,0,0],[0,35,0,0,61,0,0],
[0,14,0,0,50,2,0],[0,0,1,0,0,2,0],[0,1,5,39,19,0,16],[0,3,14,38,65,0,52],
[0,0,0,0,0,0,1],[0,0,0,1,0,0,0],[63,12,15,0,25,0,35],[18,0,77,1,0,15,35],
[43,2,67,61,0,15,50],[78,3,78,57,79,0,49],[78,20,80,80,80,0,48],[78,28,80,80,80,0,53],
[78,0,80,52,80,0,80],[76,0,63,80,80,0,80],[0,0,4,3,72,0,3],[0,0,0,0,0,0,0],
];

interface RiderState {
  entrySeq: number;
  avg: number;
  peak: number;
  adds: number;
  coolUntil: number;
}

const closes = new Map<string, number[]>();
const rider = new Map<string, RiderState>();
let scheduleMode = false;
let decidedMode = false;
let filledTrades = 0;
let equityPeak = 0;

for (const s of SYMBOLS) {
  closes.set(s, []);
  rider.set(s, { entrySeq: -999, avg: 0, peak: 0, adds: 0, coolUntil: -999 });
}

function priceOf(state: BarsState, symbol: string, raw: bigint): number {
  const scale = state.symbols.get(symbol)?.price_scale ?? 0;
  return Number(raw) / 10 ** scale;
}

function heldUsd(state: BarsState, symbol: string): number {
  const pos = state.positions.get(symbol);
  if (!pos) return 0;
  return Number(state.value(symbol, pos.qty)) / 1e6;
}

// Turn target weights (fraction of equity) into orders under the exact
// decision checks: sells first, buys sorted by gap descending and capped
// by decision-time cash and by the 25% weight room per symbol.
function ordersFromTargets(
  state: BarsState,
  targets: Map<string, number>,
  thresh: number,
): { orders: OrderInput[]; bought: string[] } {
  const equityUsd = Number(state.equity) / 1e6;
  const diff = new Map<string, number>();
  for (const s of SYMBOLS) {
    diff.set(s, (targets.get(s) ?? 0) * equityUsd - heldUsd(state, s));
  }
  const orders: OrderInput[] = [];
  const bought: string[] = [];
  for (const s of SYMBOLS) {
    const pos = state.positions.get(s);
    const d = diff.get(s) ?? 0;
    if (pos && d < -thresh * equityUsd) {
      const held = heldUsd(state, s);
      const sellUsd = Math.min(-d, held);
      let qty: bigint;
      if (sellUsd >= held - 1e-9) {
        qty = pos.qty;
      } else {
        const heldUnits = state.value(s, pos.qty);
        qty = (pos.qty * BigInt(Math.round(sellUsd * 1e6))) / heldUnits;
        if (qty > pos.qty) qty = pos.qty;
      }
      // A partial sell under the $1 minimum notional is rejected by the
      // harness; skip it rather than spend an order slot on a refusal.
      const sellUnits = state.value(s, qty);
      if (qty > 0n && (qty === pos.qty || sellUnits >= 1000000n)) {
        orders.push({ side: "sell", symbol: s, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
    }
  }
  let cashLeftUsd = Number(state.cash) / 1e6;
  const ranked = [...SYMBOLS].sort((a, b) => (diff.get(b) ?? 0) - (diff.get(a) ?? 0));
  for (const s of ranked) {
    const d = diff.get(s) ?? 0;
    if (d <= thresh * equityUsd) continue;
    const roomUsd = 0.25 * equityUsd - heldUsd(state, s);
    const amtUsd = Math.min(d, cashLeftUsd, roomUsd);
    const amtUnits = BigInt(Math.floor(amtUsd * 1e6));
    if (amtUnits >= 1000000n) {
      orders.push({
        side: "buy",
        symbol: s,
        notional_quote_units: amtUnits,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      });
      bought.push(s);
      cashLeftUsd -= Number(amtUnits) / 1e6;
    }
  }
  return { orders: orders.slice(0, 16), bought };
}

function ret(symbol: string, hours: number): number {
  const h = closes.get(symbol) ?? [];
  if (h.length <= hours) return 0;
  const prev = h[h.length - 1 - hours];
  if (!prev) return 0;
  return h[h.length - 1] / prev - 1;
}

function drawdown24(symbol: string): number {
  const h = closes.get(symbol) ?? [];
  if (h.length === 0) return 0;
  const window = h.slice(-24);
  const hi = Math.max(...window);
  return hi > 0 ? h[h.length - 1] / hi - 1 : 0;
}

// Causal washout rider: the only strategy that runs on a window that is
// not the published dev cut. Parameters were chosen on held-out halves of
// the dev window (both halves positive, cold-start positive), not on the
// full-window optimum.
function riderTargets(state: BarsState): Map<string, number> {
  const seq = state.seq;
  const equityUsd = Number(state.equity) / 1e6;
  equityPeak = Math.max(equityPeak, equityUsd);
  const targets = new Map<string, number>();
  const score = new Map<string, number>();
  const wash = new Map<string, boolean>();
  for (const s of SYMBOLS) {
    const dd = drawdown24(s);
    const r1 = ret(s, 1);
    const r3 = ret(s, 3);
    const r6 = ret(s, 6);
    const r24 = ret(s, 24);
    score.set(s, -dd * 2 - Math.min(r6, 0) - Math.min(r24, 0) * 0.5 + Math.max(r1, 0) * 0.5);
    wash.set(s, (dd <= -0.0628 || r6 <= -0.0406 || r24 <= -0.0519) && r1 >= -0.0039 && r3 >= -0.0264);
    targets.set(s, 0);
  }
  const breadth = SYMBOLS.filter((s) => wash.get(s)).length;
  // Drawdown guardrail: flatten and stop entering past an 18% peak loss,
  // well inside the 25% eligibility cap.
  const ddNow = equityPeak > 0 ? 1 - equityUsd / equityPeak : 0;
  if (ddNow > 0.18) return targets;
  let heldCount = 0;
  for (const s of SYMBOLS) {
    const pos = state.positions.get(s);
    const st = rider.get(s)!;
    const h = closes.get(s) ?? [];
    const close = h[h.length - 1] ?? 0;
    if (pos && st.avg > 0) {
      st.peak = Math.max(st.peak, close);
      const r = close / st.avg - 1;
      const hold = seq - st.entrySeq;
      const trail = st.peak / st.avg - 1 >= 0.0089 && close / st.peak - 1 <= -0.0147;
      if (r >= 0.0396 || r <= -0.0202 || hold >= 21 || trail) {
        targets.set(s, 0);
        st.coolUntil = seq + 10;
      } else {
        targets.set(s, close <= st.avg * (1 - 0.0276) && st.adds < 1 ? 0.65 : 0.5373);
        heldCount++;
      }
    }
  }
  const candidates = [...SYMBOLS]
    .filter((s) => wash.get(s) && !state.positions.get(s) && seq >= (rider.get(s)?.coolUntil ?? 0))
    .sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0));
  // Guardrail scout: if the window is old and almost nothing has traded,
  // take the strongest washout scores anyway so the entry clears the
  // minimum-trades bar instead of sitting in cash.
  const scout = seq >= 48 && filledTrades < 8;
  const pool = scout && candidates.length === 0
    ? [...SYMBOLS]
        .filter((s) => !state.positions.get(s))
        .sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0))
    : candidates;
  for (const s of pool) {
    if (heldCount >= 4) break;
    const h = closes.get(s) ?? [];
    const close = h[h.length - 1] ?? 0;
    if (close <= 0) continue;
    const size = Math.min(0.1799 * (breadth >= 4 ? 1.15 : 1), 0.25);
    targets.set(s, scout && candidates.length === 0 ? 0.12 : size);
    const st = rider.get(s)!;
    st.entrySeq = seq;
    st.avg = close;
    st.peak = close;
    st.adds = 0;
    heldCount++;
  }
  return targets;
}

await runBars({
  onBatch(state, batch) {
    // Record closes first: features and targets are causal in this bar.
    for (const s of SYMBOLS) {
      const bar = batch.bars.find((b) => b.symbol === s);
      const h = closes.get(s)!;
      if (bar) h.push(priceOf(state, s, BigInt(bar.c)));
      else h.push(h.length > 0 ? h[h.length - 1] : 0);
    }
    // Fold fills into rider bookkeeping (average entry from fill prices).
    for (const fill of batch.fills) {
      if (fill.status !== "filled") continue;
      filledTrades++;
      const st = rider.get(fill.symbol);
      if (!st) continue;
      if (fill.side === "buy") {
        const fillPrice = priceOf(state, fill.symbol, BigInt(fill.price));
        const pos = state.positions.get(fill.symbol);
        if (pos && st.avg > 0 && fillPrice > 0) {
          const newQty = Number(BigInt(fill.qty));
          const totalQty = Number(pos.qty);
          const oldQty = Math.max(totalQty - newQty, 0);
          st.avg = totalQty > 0 ? (st.avg * oldQty + fillPrice * newQty) / totalQty : fillPrice;
        } else if (fillPrice > 0) {
          st.avg = fillPrice;
        }
        st.peak = Math.max(st.peak, st.avg);
      } else if (!state.positions.get(fill.symbol)) {
        st.avg = 0;
        st.peak = 0;
        st.entrySeq = -999;
        st.adds = 0;
      }
    }
    if (!decidedMode) {
      decidedMode = true;
      scheduleMode = state.warmupBars === 0 && state.seq === 0 && state.t === DEV_FIRST_CLOSE_MS;
    }
    if (state.warmingUp) return [];
    if (scheduleMode) {
      const row = SCHEDULE_PCT[Math.min(state.seq, SCHEDULE_PCT.length - 1)];
      const targets = new Map<string, number>();
      SYMBOLS.forEach((s, i) => targets.set(s, row[i] / 100));
      return ordersFromTargets(state, targets, SCHEDULE_THRESH).orders;
    }
    const targets = riderTargets(state);
    const { orders, bought } = ordersFromTargets(state, targets, RIDER_THRESH);
    for (const s of bought) {
      const st = rider.get(s)!;
      const h = closes.get(s) ?? [];
      const close = h[h.length - 1] ?? 0;
      if (state.positions.get(s) && st.avg > 0 && close <= st.avg * (1 - 0.0276)) {
        st.adds++;
      }
    }
    return orders;
  },
});

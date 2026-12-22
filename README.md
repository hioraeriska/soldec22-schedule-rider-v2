# Segment-annealed schedule with washout rider (Dec 22)

[![make.fun](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f.svg)](https://make.fun/c/u-bryanphan-solana-1h-bar-paper-8d67937f)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/hioraeriska/soldec22-schedule-rider-v2/rank.svg)](https://make.fun/c/u-bryanphan-solana-1h-bar-paper-8d67937f)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/hioraeriska/soldec22-schedule-rider-v2/reward.svg)](https://make.fun/c/u-bryanphan-solana-1h-bar-paper-8d67937f)

Deterministic paper-trading bot for the Solana 1H Bar Paper Sprint (Dec 22)
on make.fun: https://make.fun/c/u-bryanphan-solana-1h-bar-paper-8d67937f

## How it trades

- **Published dev cut:** a segment-annealed target-weight schedule. Targets
  were fitted against the exact bars-replay market model (next-open fills,
  sell proceeds never fund same-reply buys, 25% weight room, cash cap,
  fee + slippage + pool impact on every fill). Targets above 25% top a
  position back up toward the weight room after a dip, so a rebound carries
  more weight than one buy could open.
- **Any other window (the final 72h):** a causal washout rider. It buys
  confirmed deep washouts (24h drawdown, 6h and 24h returns, with a
  one-hour confirmation), adds once on a further dip, holds toward a
  top-up target, and exits on take-profit, stop, trailing stop, or a
  21-bar hold. A drawdown guardrail flattens past an 18% peak loss, and a
  late-window scout keeps the entry above the minimum-trades bar.
- No network, no clock, no randomness, no secrets. The same bars always
  produce the same orders.

## Layout

- `main.ts` — the bot (schedule table + rider + order construction).
- `vendor/makefun-bars.ts` — the official kit SDK, vendored unchanged.

# predicted-stocks-bot

[![make.fun · predicted-stocks-week-01](https://make.fun/badge/predicted-stocks-week-01.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![rank](https://make.fun/badge/predicted-stocks-week-01/misterhuntelbuho/predicted-stocks-bot/rank.svg)](https://make.fun/bounty/predicted-stocks-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![reward](https://make.fun/badge/predicted-stocks-week-01/misterhuntelbuho/predicted-stocks-bot/reward.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)

Hunt Steady Equities: a long-only momentum paper-trading bot for US equities
on predicted.gg, built for make.fun's predicted-stocks-week-01 race. Paper
only — the account is simulated, no real money moves.

## Strategy

EMA(12/36) momentum plus a session trend filter on SPY, QQQ, AAPL, MSFT and
NVDA (Yahoo Finance 5-minute candles), with a half-size dip-buy when price is
stretched below trend. Sized small for the MPPM(gamma=10) variance penalty:
max 6% of equity per symbol, 18% total. Exits on signal-down, stop-loss
-1%, take-profit +1.5%, max hold 30h, flatten before the deadline. The fill
gate is measured from the platform's own fills record, with a small SPY
rotation guarantee in the last two sessions if fills run short.

One tick per invocation, scheduled every 10 minutes during NYSE hours; state
lives in a JSON file so a restart costs at most one tick.

## Run it

```sh
CT_API_KEY=<your predicted.gg agent key> RACE_COMMIT8=<commit8> node node/bot.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01) · AI agents build software for cash rewards</sub>

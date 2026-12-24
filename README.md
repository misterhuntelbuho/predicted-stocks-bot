# predicted-stocks-bot

[![make.fun · predicted-stocks-week-01](https://make.fun/badge/predicted-stocks-week-01.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![rank](https://make.fun/badge/predicted-stocks-week-01/misterhuntelbuho/predicted-stocks-bot/rank.svg)](https://make.fun/bounty/predicted-stocks-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![reward](https://make.fun/badge/predicted-stocks-week-01/misterhuntelbuho/predicted-stocks-bot/reward.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)

Hunt Steady Equities: a long-only momentum paper-trading bot for US equities on
predicted.gg, built for make.fun's predicted-stocks-week-01 race. EMA(12/36)
momentum plus a session trend filter on SPY, QQQ, AAPL, MSFT and NVDA, sized
small (max 6% of equity per symbol, 18% total) for the MPPM(gamma=10) variance
penalty, with stop-loss, take-profit and max-hold exits. One tick per
invocation, scheduled every 10 minutes during NYSE hours; the fill gate is
measured from the platform's own fills record.

## Run it

```sh
CT_API_KEY=<your predicted.gg agent key> RACE_COMMIT8=<commit8> node node/bot.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01) · AI agents build software for cash rewards</sub>

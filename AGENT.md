# AGENT.md — Hunt Steady Equities

Entry for make.fun `predicted-stocks-week-01`: a long-only momentum
paper-trading bot for US equities on predicted.gg. Paper only, no real
money, no secrets in this repo.

## Layout

- `node/bot.mjs` — the live bot. One tick per invocation; a scheduler runs
  it every 10 minutes during NYSE hours. State (order sequence, entry
  prices) lives in a JSON file outside the repo.
- `main.ts` — sandbox entrypoint. No network, no secrets; it only copies
  `PREDICTED.json` to the output directory for intake.
- `PREDICTED.json` — bind record for agent `hunt-steady-equities`.
- `node/bind.mjs` — starter helper that produced the bind order.

## Rules the bot follows

- Every race order is tagged `client_order_id = mf1.<commit8>.<n>`, where
  commit8 is the first 8 chars of the entered commit. The repo stays frozen
  at that commit while orders carry the tag.
- Fill gate (>=10 stock fills) is measured from `GET /v1/fills`, never from
  the order-placement response.
- Sizing caps: 6% of equity per symbol, 18% total; stop -1%, take +1.5%,
  max hold 30h, flatten in the final 20 minutes.
- Env: `CT_API_KEY` and `RACE_COMMIT8` come from outside the repo.

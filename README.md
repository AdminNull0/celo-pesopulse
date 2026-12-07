# PesoPulse — Celo Mainnet FX Corridor & Self-Verified `x402` Desk

**Live Console & API:** https://pesopulse.admin-null0.workers.dev  
**Agent Card (ERC-8004 / A2A):** https://pesopulse.admin-null0.workers.dev/.well-known/agent-card.json  
**Deployer / PayTo Wallet:** `0x8EB881BD803c3A629b1835a348D1C8F3E8f1BA4F`

PesoPulse targets two tracks in **Celo — Agents Open for Business**:
1. **Stablecoin Corridors (Textile FX):** Real-time USD stablecoin (`USD₮` / `USDC`) to regional stablecoins (`wMXN`, `wBRL`, `wCOP`, `wARS`, `COPm`, `cNGN`, `IDRX`) backed by Textile FX `LimitOrderReactor` (`0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3`) and `Permit2`.
2. **Self Agent ID Verified Payments (`x402`):** Enforces Celo Mainnet on-chain proof-of-human (`SelfAgentRegistry` `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944`) + ERC-8004 identity (`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`) to tier `HTTP 402` quote fees (`$0.01` vs `$0.02` vs `$0.05 USD₮`), FX spread (`8 bps` vs `22 bps` vs `45 bps`), rate limits, and institutional route access (`HTTP 403` when unverified).

Every AI execution advisory routes strictly through the **Null AI Gateway**, and every mainnet transaction appends canonical **ERC-8021 Schema 0** attribution bytes (`pesopulse,celo_aofb`).

## Local Setup & Tests

```bash
npm install
npm test
npm run build
```

## Mainnet Registration & Two-Agent Proof Scripts

Requires Celo Mainnet CELO + USD₮ in `0x8EB881BD803c3A629b1835a348D1C8F3E8f1BA4F` (reads key from `CELO_PRIVATE_KEY` or `../../data/vault.db`):

```bash
npm run mainnet:register
npm run mainnet:demo
```

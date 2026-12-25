# BasketProof — evidence-bound delivered-price comparison

**Knolo Open-Source Challenge, Lane 3** · original offline Knowledge Image and reference checker  
Release prepared for entry by @webm4t3-cyber, the human entrant. OpenAI Dot authored and tested the original pack and checker on the entrant's behalf. No separate human code review is claimed.

## Why this pack exists

An assistant finds two products at two stores. It picks the lowest displayed price for each line. It forgets that shipping is charged once **per order**, that a shipping waiver may depend on the *seller's* subtotal, and that stale observations, membership-only discounts and unknown fees are not interchangeable with ordinary current offers.

BasketProof demonstrates a reproducible way to avoid those failures. It combines four short, searchable policy cards with machine-readable constraints, actual Knolo query receipts and a small executable checker that compares complete delivered baskets. It is intentionally not an affiliate site, shopping agent that buys things, or proof of a real merchant's prices. All fixture data, identifiers and store names are synthetic.

## A concrete example

Buy exactly four units of a filter and two units of a bag. All admitted observations are EUR, gross, in the same fictional delivery zone:

| Merchant | Four filters | Two bags | Shipping | Shipping waiver |
|---|---:|---:|---:|---:|
| A | €8.00 (two packs) | €14.00 | €6.00 | at €30.00 |
| B | €10.00 (one pack) | €12.00 | €5.00 | at €22.00 |

Choosing the cheapest displayed line at each seller costs €8 + €12 + €6 + €5 = **€31.00**. Buying both from B meets its shipping threshold and costs **€22.00**. A third merchant with unspecified shipping, a membership-only price, a leading-zero product-ID lookalike and a stale €1.00 offer are not admitted. No order is placed. The output says lowest *admitted* total, not cheapest in the actual market.

### Rule cards

| Card | Retrieval query | Decision constraint |
|---|---|---|
| BP-IDENTITY-1 | `basketproof identity exact sku` | exact product ID/unit, whole packs, explicit surplus and stock |
| BP-RECENCY-1 | `basketproof recency timestamp stale offer` | explicit observation and source, time validity |
| BP-CONDITIONS-1 | `basketproof conditions market tax fees` | comparable region/currency, tax-inclusive pricing, known fees, no conditional price |
| BP-BASKET-1 | `basketproof basket shipping threshold total` | per-seller shipping/fee, exact cent arithmetic, bounded exhaustive search |

The cards are in `cards/*/SKILL.md`. Each has a machine-readable rule object and a short human-readable explanation. The checker refuses unsupported rules or absent constraints. A local consumer can inspect the policy, request the fixed public queries and use the exact retrieved rule objects.

## Why verification matters

```
Original policy cards → locally exported pinned skills.v5
                                  ↓
                 copied image mounted via real @knolo/mcp
                                  ↓
             knolo_search → query receipt + knolo_get
                                  ↓
        knolo receipt export --redact / verify / cite
                                  ↓
             bind each verified receipt to intended rule
                                  ↓
  local supplied offer JSON + four rule objects → basket decision
```

The consumer checks the pack pin, the official receipt replay and authorization, exact query plan terms, authorized result object identity, returned full content range, expected source and unique rule marker. It loads the rule through the mounted image; it does not trust a label or policy text attached by an external caller. It issues only fixed public policy queries, never the shopping request or customer data. A receipt proves policy retrieval integrity and authorization, **not** quote accuracy, merchant trustworthiness, product compatibility, a consumer's legal rights, or live availability.

The evidence also includes a controlled counterfactual: only BP-RECENCY-1's permitted offer age is changed from 24 to 36 hours, while the shipping-term age is unchanged. The alternate image has a different hash and state root. The very same checker and inputs now admit the synthetic 30-hour-old €1 quote and produce **€21.00** from A. This is a demonstration of policy dependence, not a recommendation to accept stale offers. The old receipt fails against the changed image.

Four negative controls are executed, not just asserted in prose:
- A valid identity-topic receipt passes the official verifier but the application refuses to use it for the recency rule.
- A one-byte-mutated image is rejected by official verification.
- The old receipt fails on the alternate policy pin.
- A missing rule receipt causes abstention, never a partial answer with a made-up default.

## Reproduce

Tested with Node.js 24.24.0 on Linux. No other runtime language or service account is required.
The packages are pinned to the challenge versions `@knolo/cli@6.2.11`,
`@knolo/box@0.1.2`, `@knolo/mcp@0.2.4`, with explicit compatibility overrides
`@knolo/core@6.2.4`, `@knolo/tools@0.2.2`, `@knolo/exchange@0.1.1`.
The lockfile is included.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
npm run review -- fixtures/scenario.json
npm run demo -- --out regenerated
node verify.mjs regenerated
```

The initial npm install fetches pinned public packages. All subsequent commands run locally. The `demo` command requires a fresh output directory to avoid overwriting evidence. Each receiver and publisher uses a fresh temporary HOME, an explicit skills directory, and an empty managed-skills directory; no real user memory or transcripts, private flags, Hub account, hosted model, or live web request. The MCP connection is stdio only.

To inspect an actual receipt yourself (PowerShell or POSIX shell, from this directory):

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/primary/proof/identity.receipt.json --pack evidence/primary/pack/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/primary/proof/identity.receipt.json --pack evidence/primary/pack/skills.v5
```

### Included evidence

- `evidence/primary/pack/skills.v5`, accompanying `policy.json`, exact `pin.json`
- `evidence/primary/proof/`: four *actual*, redacted portable receipts, CLI verification and citation outputs, and application bindings
- `evidence/primary/decision.json`: exact complete-search result and reason-coded exclusions
- `evidence/variant/`: independent counterfactual image, matching proofs and result
- `evidence/summary.json`: both decisions and four negative-control outcomes
- `fixtures/scenario.json`: original synthetic inputs, ordinary JSON, not embedded in the rule pack
- `test/checker.test.mjs`: 36 executable tests including a seeded independent 100-case enumeration oracle

Primary pin:
- SHA-256 `854cec82fac102e3beae6fe9470b4533fc982b9b82721acd5308d805f5334278`
- stateRoot `sha256-d8d0c7ac93bd4225ff42ed5324dfda8138f891a2ce1abfa691a4e4f060407626`

Counterfactual pin:
- SHA-256 `6a75cdb6ccc9bcc0f250278f2c6b83f055d50d480584d4a8ad306c6e3080842e`
- stateRoot `sha256-f248ce2b82bc6c2b7ba0fd8f529ca90abae85d8149a5dc2c3d72bb6d0ea28c62`

## Scope and limitations

Only explicit, supplied exact identifiers (not fuzzy or intelligent compatibility), indivisible same-unit packs, known stock and disclosed gross two-decimal prices in the same market/currency/delivery zone. There is one offer per requested product line; the checker does not split a single line across stores. Up to eight distinct lines and at most 100,000 combinations, with a refusal when bounds are exceeded. Tiered shipping, coupons, dynamic shipping quotes, exchange-rate conversion, taxes, authenticity and real availability are outside this demo. All accepted results are **for review only**, never instructions to purchase. Stale or contradictory sources are excluded conservatively. The checker is not a large-scale solver.

The package and checker are original AI-assisted work prepared for the human entrant. All fixture data are fictional. See NOTICE.md for provenance and LICENSE for the Apache-2.0 release terms approved by the human entrant. The entrant, not the AI, is responsible for this contribution. No proprietary upstream code, user projects, transcripts, or customer data are distributed.

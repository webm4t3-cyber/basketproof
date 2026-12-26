# Local optimization candidate — 2026-12-26

This code-only revision to the original Lane 3 entry preserves the original submitted snapshot, policy cards, image digests and evidence.

The complete search now updates per-seller subtotals as it traverses the combinations, instead of creating a complete basket at every leaf. It accounts for free-shipping thresholds that can reduce marginal cost, uses exact cents, keeps all admitted combinations, and retains the original tie-break and abstention rules. The full selected result is reconstructed with the original cost helper.

- 39/39 tests pass, including the original 36 (100 independent 2x2 scenarios), 100 additional deterministic 4x4 comparisons against the original implementation, 100000 combinations at the allowed limit, and 65536 tied combinations.
- `npm run verify` passes with the original evidence, including the negative controls; `npm run review -- fixtures/scenario.json` returns the same EUR 22.00 decision with verified receipt bindings.
- Local benchmark: median of five alternating baseline/optimized runs, exact full-output equivalence before timing. 100000 combinations 65.21 ms → 10.53 ms (6.20x); 65536 ordinary combinations 48.34 ms → 5.57 ms (8.68x); 65536 tied combinations 47.77 ms → 4.86 ms (9.83x). These are checker-only measurements on this machine, not end-to-end Knolo runtime and not a universal performance guarantee. Raw elapsed times in performance-comparison.json.
- The original pinned snapshot remains available. The checker baseline is a copy of the original submitted implementation for regression comparisons. This revision is original AI-assisted work authorized by the human entrant under Apache-2.0.

## Stress regression (2026-12-26 11:58 CET)
Run `node stress.mjs`, deterministic seed 0x5c31f230. 1065 comparisons against the original reference, 1003 complete results (5,569,490 visited combinations per implementation), 53 correct abstentions, 9 equivalent rejected input errors. Every complete output, decision and error matched exactly; zero mismatches. Tested repeated 100000-combination limit, 65536-case ties and maximum representable prices/quantities, 250 offers, oversize search, duplicate IDs, missing rules, malformed data, unavailable stock, expired/conditional offers and threshold-induced negative marginal shipping costs. Aggregate measured checker time 3705.24 ms original versus 465.17 ms optimized (7.97x); not an end-to-end benchmark. 39/39 tests and the original evidence verification rerun successfully. Raw summary in stress-results.json.

# Release candidate test report

Local verification on Linux, Node 24.24.0, npm 11.21.3, during the competition window (2026-12-24 UTC).

- 36/36 unit tests passed in the source directory.
- A clean copy excluding node_modules was installed from package-lock.json with lifecycle scripts disabled. The same 36/36 tests passed.
- A seeded independent 2-by-2 enumeration oracle agreed for 100 synthetic cases.
- All eight portable Knolo receipts across two pinned images were checked using the real `knolo receipt verify` and `knolo receipt cite` commands, plus a real mounted MCP `knolo_get` for the full authorized content of the exact result object.
- The primary received basket was reproduced as €22.00 and the variant as €21.00, solely because the quote-age parameter changed from 24 to 36 hours.
- The reusable `review.mjs` entrypoint successfully loaded the supplied JSON fixture and verified all four pinned rule receipts before making a decision.
- The four negative controls succeeded in an independently extracted copy (wrong-topic authentic bundle, tampered image, old receipt on new policy, missing proof).
- Rebuilding both packs from clean source and running verification again produced byte-identical primary and variant V5 images; receipts are regenerated with fresh timestamps and may differ.
- No network, model, marketplace account, secrets or actual shopping data were used by the demo and checker after installation. No Hub publication or GitHub write occurred during the local test runs.
- All eight distributed receipts have redacted caller identity and fixed public policy-search terms.
- Challenge issue and upstream reference docs were reviewed; the pack does not reproduce contestants' examples.
- Windows and macOS native runs not verified. The pack is an illustrative deterministic comparison reference with explicit limits, not an actual comparison service or a guarantee of prices.

---
name: basketproof-conditions
description: BasketProof geographic scope, gross prices, discounts and complete shipping conditions.
---
# BP-CONDITIONS-1 | Geography and comparable conditions

Retrieval phrase: basketproof conditions market tax fees.

Only compare offers and seller terms for the declared country, delivery zone, and currency. No implicit foreign-exchange conversion is allowed. Money arrives as nonnegative decimal strings with exactly two fractional digits, in a supported two-decimal currency. Preserve cents using integer arithmetic.

Require a declared tax-inclusive amount, explicitly in-stock status, and an unconditional ordinary-purchase offer. Do not assume a member or coupon price is available to every buyer. Require known shipping and order fees, including explicitly declared zero. Unknown or contradictory terms cause the quote to be excluded; never replace unknown with zero. Two shipping schedules for the same merchant, market, currency and delivery zone are contradictory unless their relevant terms are identical.

BASKETPROOF_RULE {"id":"BP-CONDITIONS-1","version":1,"currencies":["EUR","GBP","USD"],"grossOnly":true,"unconditionalOnly":true,"requireExactZone":true,"requireKnownFees":true,"rejectConflictingTerms":true}

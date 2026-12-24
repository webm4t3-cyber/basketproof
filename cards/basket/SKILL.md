---
name: basketproof-basket
description: BasketProof optimize delivered basket cost and abstain when the evidence is incomplete.
---
# BP-BASKET-1 | Delivered basket totals

Retrieval phrase: basketproof basket shipping threshold total.

For each allowed combination, multiply each pack price by its required pack count. Group those line totals by seller. Apply each seller's fixed order fee once. Apply its shipping fee once unless a declared free-shipping threshold is met by that seller's merchandise subtotal. Compare delivered totals, not the sum of individually cheapest visible shelf prices. A lower unit price can still make a more expensive basket.

Use exact integer cents; for ties prefer fewer excess units, fewer seller orders, then a stable offer identifier ordering. Report accepted and excluded quotes, and whether the search was complete within the work bound. If a necessary quote is missing or the complete search would exceed the policy limit, abstain instead of pretending an approximate answer is optimal. A verified receipt shows which rule was retrieved; it never authenticates the price, the seller, or the real market.

BASKETPROOF_RULE {"id":"BP-BASKET-1","version":1,"maxCombinations":100000,"shippingBasis":"seller-merchandise-subtotal","orderFeeOnce":true,"shippingOnce":true,"tieBreak":["totalCents","extraUnits","sellerCount","offerIds"]}

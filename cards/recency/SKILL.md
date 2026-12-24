---
name: basketproof-recency
description: BasketProof time validity for product quotes and seller shipping terms.
---
# BP-RECENCY-1 | Quote age and provenance

Retrieval phrase: basketproof recency timestamp stale offer.

A quote and its linked seller shipping terms must both have an explicit, parseable UTC observation time and a nonempty source reference. The comparison uses one declared UTC as-of time rather than the machine clock. Reject observations in the future, malformed dates, or older than the allowed age. The sample policy uses a 24-hour limit for both. Do not repair a stale quote by updating its timestamp.

Even a fresh quote is only an observation. It is not a live reservation, a guarantee of current stock, or evidence that all retailers were found. Display the observation time alongside any accepted result.

BASKETPROOF_RULE {"id":"BP-RECENCY-1","version":1,"maxOfferAgeHours":24,"maxTermsAgeHours":24,"futureAllowed":false,"requireSource":true,"requireExplicitUtc":true}

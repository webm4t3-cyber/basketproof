---
name: basketproof-identity
description: BasketProof exact SKU equality, pack sizing and integer quantity admission.
---
# BP-IDENTITY-1 | Exact item and pack size

Retrieval phrase: basketproof identity exact sku.

Only compare offers whose product identifier and unit match the requested line exactly. A similar name, brand, or approximate size is not evidence that two products are interchangeable. Treat identifiers as strings, including leading zeroes; never coerce them into numbers.

A pack is indivisible. Determine the number of packs needed for the requested units. Reject a pack that would exceed the requested quantity unless the requester explicitly permits surplus; report all extra units. Require sufficient explicitly reported stock for the whole order. Each request uses one offer, not an unsupported split across sellers. These are sample comparison rules, not a guarantee of real-world product compatibility.

BASKETPROOF_RULE {"id":"BP-IDENTITY-1","version":1,"exactProduct":true,"exactUnit":true,"allowSurplusOnlyByRequest":true,"requireStock":true,"oneOfferPerLine":true,"maxLines":8,"maxPackUnits":100000}

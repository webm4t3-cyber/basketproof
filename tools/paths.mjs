// Copyright and licensing are proposed for the entrant's review; no third-party source is included.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const BIN={
  box:path.join(ROOT,'node_modules/@knolo/box/bin/knolo-box.mjs'),
  cli:path.join(ROOT,'node_modules/@knolo/cli/bin/knolo.mjs'),
  mcp:path.join(ROOT,'node_modules/@knolo/mcp/bin/knolo-mcp.mjs')
};
export const RULES=[
  {id:'BP-IDENTITY-1',folder:'identity',query:'basketproof identity exact sku'},
  {id:'BP-RECENCY-1',folder:'recency',query:'basketproof recency timestamp stale offer'},
  {id:'BP-CONDITIONS-1',folder:'conditions',query:'basketproof conditions market tax fees'},
  {id:'BP-BASKET-1',folder:'basket',query:'basketproof basket shipping threshold total'}
];

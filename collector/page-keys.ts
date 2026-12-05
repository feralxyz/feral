// Pages that functions/_middleware.ts patches with "page:<key>" from KV as they are served.
// Keep in step with the builders in collector/page-builders.ts. No imports: this runs on Cloudflare.
export const PAGE_KEYS: string[] = ["crypto/prices", "crypto/exchanges", "crypto/derivatives", "crypto/network", "crypto/stablecoins", "crypto/bitcoin", "fx", "fed-rates", "recession-watch", "central-banks"];

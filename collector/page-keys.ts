// Pages that functions/_middleware.ts patches with "page:<key>" from KV as they are served.
// Keep in step with the builders in collector/page-builders.ts. No imports: this runs on Cloudflare.
export const PAGE_KEYS: string[] = ["crypto/prices", "crypto/exchanges", "crypto/derivatives", "crypto/network", "crypto/stablecoins", "crypto/bitcoin", "fx", "fed-rates", "recession-watch", "central-banks",
  "dashboards/fx-majors", "dashboards/global-indices", "dashboards/sector-heatmap", "dashboards/commodities", "dashboards/credit-spreads",
  "dashboards/volatility-term-structure", "dashboards/cross-asset-correlation", "dashboards/inflation-and-labour", "dashboards",
  "market-history", "market-history/2024-ai-boom-and-the-tariff-shock", "world", "calendar",
];

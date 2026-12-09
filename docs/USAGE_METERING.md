# Usage metering

Usage rows are unique on tenant, dimension, and source event. A repeated reserve returns the existing row and `duplicate: true`. `completeUsage` moves `RESERVED` to `COMPLETED` once. Reserved usage is labeled `RESERVED` until completion. Local model calls with a zero provider price are not treated as zero infrastructure cost; this sprint does not invent a price for them.

/**
 * Search diagnostics.
 *
 * Every search emits one structured event. The registry keeps aggregate
 * counters so the search quality of the app can be watched over time. Nothing
 * here ever contains credentials or personal data.
 */

export interface SearchDiagnostics {
  event: 'music_search_completed';
  query: string;
  provider: string;
  resultCount: number;
  localCount: number;
  providerCount: number;
  fallbackUsed: boolean;
  duplicatesRemoved: number;
  removedDuringValidation: number;
  durationMs: number;
  /** Results already returned before this page. */
  offset: number;
  limit: number;
  hasMore: boolean;
  /** True when this request continued from a cursor. */
  paginated: boolean;
  error?: string;
}

export interface SearchMetrics {
  requests: number;
  emptyResults: number;
  totalResults: number;
  providerErrors: number;
  fallbackUses: number;
  duplicatesRemoved: number;
  removedDuringValidation: number;
  totalDurationMs: number;
}

const metrics: SearchMetrics = {
  requests: 0,
  emptyResults: 0,
  totalResults: 0,
  providerErrors: 0,
  fallbackUses: 0,
  duplicatesRemoved: 0,
  removedDuringValidation: 0,
  totalDurationMs: 0,
};

export function recordSearch(diagnostics: SearchDiagnostics): void {
  metrics.requests += 1;
  metrics.totalResults += diagnostics.resultCount;
  metrics.providerErrors += diagnostics.error ? 1 : 0;
  metrics.fallbackUses += diagnostics.fallbackUsed ? 1 : 0;
  metrics.duplicatesRemoved += diagnostics.duplicatesRemoved;
  metrics.removedDuringValidation += diagnostics.removedDuringValidation;
  metrics.totalDurationMs += diagnostics.durationMs;
  if (!diagnostics.resultCount) metrics.emptyResults += 1;

  // Structured log line — one object per search.
  console.log(JSON.stringify(diagnostics));
}

export function getSearchMetrics(): SearchMetrics & {
  emptyResultRate: number;
  averageLatencyMs: number;
  duplicateRate: number;
} {
  const requests = metrics.requests || 1;
  return {
    ...metrics,
    emptyResultRate: Number((metrics.emptyResults / requests).toFixed(3)),
    averageLatencyMs: Math.round(metrics.totalDurationMs / requests),
    duplicateRate: Number((metrics.duplicatesRemoved / requests).toFixed(3)),
  };
}

export function resetSearchMetrics(): void {
  metrics.requests = 0;
  metrics.emptyResults = 0;
  metrics.totalResults = 0;
  metrics.providerErrors = 0;
  metrics.fallbackUses = 0;
  metrics.duplicatesRemoved = 0;
  metrics.removedDuringValidation = 0;
  metrics.totalDurationMs = 0;
}

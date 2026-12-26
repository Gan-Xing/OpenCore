/** Rejects failed, redirected, incomplete or non-JSON API health responses. */
export function assertHealthResponse(
  response: Response,
  probe: 'live' | 'ready',
): Promise<{
  service: 'opencore-api';
  status: 'ok' | 'ready';
  checks: ReadonlyArray<{
    name: string;
    critical: boolean;
    status: 'ok' | 'failed';
  }>;
}>;

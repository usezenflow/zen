/** zenflow's observability hooks, on the phone: cron runs are plain calls and the session event counter feeds the stats rows. */
export const runCronJob = async (_name: string, fn: () => Promise<unknown>) => { await fn(); };
export const schedulerSessionEvents = { add: (_n: number, _attrs?: Record<string, string>) => {} };

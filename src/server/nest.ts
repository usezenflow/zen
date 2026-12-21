/** The pieces of NestJS the ported services use. An exception carries its HTTP status and body, which the local router answers with. */
export class HttpException extends Error {
  constructor(readonly response: string | Record<string, unknown>, readonly status: number) {
    super(typeof response === "string" ? response : String((response as { message?: unknown }).message ?? "error"));
  }
  getStatus() { return this.status; }
  getResponse() { return this.response; }
}
const http = (status: number) => class extends HttpException {
  constructor(body?: string | Record<string, unknown>) { super(body ?? "error", status); }
};
export const BadRequestException = http(400);
export const NotFoundException = http(404);
export const ConflictException = http(409);
export const InternalServerErrorException = http(500);
export const ServiceUnavailableException = http(503);

export class Logger {
  constructor(readonly context = "") {}
  log(...a: unknown[]) { if (__DEV__) console.log(`[${this.context}]`, ...a); }
  debug(...a: unknown[]) { if (__DEV__) console.debug(`[${this.context}]`, ...a); }
  warn(...a: unknown[]) { console.warn(`[${this.context}]`, ...a); }
  error(...a: unknown[]) { console.warn(`[${this.context}]`, ...a); }
}

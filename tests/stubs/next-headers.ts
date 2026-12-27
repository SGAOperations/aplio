// Alias target for next/headers (db project only).
let clientIp: string | null = null;

export function setClientIp(ip: string | null): void {
  clientIp = ip;
}

export async function headers(): Promise<Headers> {
  return new Headers(clientIp ? { 'x-forwarded-for': clientIp } : {});
}

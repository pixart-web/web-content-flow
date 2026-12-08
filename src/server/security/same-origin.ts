/** True when a browser request comes from this app's own pages: the Origin
 * header must match the Host the request was sent to (or the configured app
 * URL). Requests without an Origin are refused. */
export function isSameOrigin(request: Request, appUrl?: string) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host && originHost === host) return true;
  if (originHost === new URL(request.url).host) return true;
  if (appUrl) {
    try {
      return new URL(appUrl).host === originHost;
    } catch {
      return false;
    }
  }
  return false;
}

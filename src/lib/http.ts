import { NextResponse } from "next/server";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    const requestUrl = new URL(request.url);
    const originUrl = new URL(origin);
    const host = (request.headers.get("x-forwarded-host") || request.headers.get("host"))
      ?.split(",")[0]
      .trim();

    if (host) {
      const forwardedProto = request.headers.get("x-forwarded-proto");
      const requestProtocol = forwardedProto
        ? `${forwardedProto.replace(/:$/, "")}:`
        : requestUrl.protocol;
      return originUrl.protocol === requestProtocol
        && originUrl.host === host;
    }

    for (const configuredOrigin of [process.env.APP_ORIGIN, process.env.NEXT_PUBLIC_APP_URL]) {
      if (configuredOrigin) {
        try {
          if (originUrl.origin === new URL(configuredOrigin).origin) return true;
        } catch {
          // Ignore malformed optional configuration.
        }
      }
    }

    return originUrl.origin === requestUrl.origin;
  } catch {
    return false;
  }
}

export function noStoreJson(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

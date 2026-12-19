export async function readApiResponse<T extends Record<string, unknown>>(
  response: Response,
  action: string,
): Promise<T> {
  const body = await response.text();
  if (!body.trim()) {
    const status = response.ok ? "" : ` (HTTP ${response.status})`;
    throw new Error(`${action} returned an empty response${status}. Refresh the sales list before retrying.`);
  }

  let result: unknown;
  try {
    result = JSON.parse(body);
  } catch {
    const status = response.ok ? "" : ` (HTTP ${response.status})`;
    throw new Error(`${action} returned an invalid response${status}.`);
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error(`${action} returned an invalid response.`);
  }
  return result as T;
}

export function apiErrorMessage(result: Record<string, unknown>, fallback: string): string {
  return typeof result.error === "string" ? result.error : fallback;
}

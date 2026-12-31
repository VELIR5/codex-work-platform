import { createHash } from "node:crypto";

function requestDigest(body) {
  // HTTP inputs are JSON. Preserve array order but tolerate reordered object keys.
  try {
    const json = JSON.stringify(body, (_key, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, value[key]]),
          )
        : value,
    );
    return createHash("sha256").update(json).digest("hex");
  } catch {
    throw Error("REQUEST_BODY_INVALID");
  }
}

export function createIdempotencyExecutor({
  state,
  save,
  cleanSnapshot,
  now = () => new Date().toISOString(),
  createKey,
  maxEntries = 2000,
}) {
  if (typeof createKey !== "function")
    throw Error("IDEMPOTENCY_KEY_FACTORY_REQUIRED");
  const inflight = new Map();

  return async function execute({
    method,
    url,
    suppliedKey,
    status,
    handler,
    input = {},
  }) {
    const normalizedKey = String(suppliedKey ?? "").trim();
    if (normalizedKey.length > 200) throw Error("IDEMPOTENCY_KEY_TOO_LONG");
    if (/[\r\n\0]/.test(normalizedKey)) throw Error("IDEMPOTENCY_KEY_INVALID");
    const key = normalizedKey || createKey();
    const scope = `${method}:${url}:${key}`;
    const digest = normalizedKey ? requestDigest(input) : null;
    if (normalizedKey) {
      const previous = state.idempotency[scope] ?? inflight.get(scope);
      if (previous) {
        if (previous.digest !== digest) throw Error("IDEMPOTENCY_KEY_CONFLICT");
        return previous.operation ?? previous;
      }
    }

    const operation = (async () => {
      const responseBody = await handler(key, input);
      const result = { status, body: cleanSnapshot(responseBody) };
      if (normalizedKey) {
        state.idempotency[scope] = {
          ...result,
          digest,
          createdAt: now(),
        };
        const keys = Object.keys(state.idempotency);
        if (keys.length > maxEntries) {
          keys.sort((left, right) =>
            String(state.idempotency[left]?.createdAt || "").localeCompare(
              String(state.idempotency[right]?.createdAt || ""),
            ),
          );
          for (const oldKey of keys.slice(0, keys.length - maxEntries))
            delete state.idempotency[oldKey];
        }
        save();
      }
      return result;
    })();
    if (normalizedKey) inflight.set(scope, { digest, operation });
    try {
      return await operation;
    } finally {
      if (normalizedKey) inflight.delete(scope);
    }
  };
}

const DEFAULT_RESPONSE_LIMIT = 8 * 1024 * 1024;

export class CompatClient {
  constructor({
    baseUrl,
    endpoint = new URL(baseUrl),
    fetchImpl = globalThis.fetch,
    responseLimit = DEFAULT_RESPONSE_LIMIT,
  }) {
    if (typeof fetchImpl !== "function") throw Error("COMPAT_FETCH_REQUIRED");
    if (!Number.isSafeInteger(responseLimit) || responseLimit < 1)
      throw Error("COMPAT_RESPONSE_LIMIT_INVALID");
    this.baseUrl = String(baseUrl);
    this.endpoint = endpoint;
    this.fetchImpl = fetchImpl;
    this.responseLimit = responseLimit;
  }

  target(relativePath) {
    const target = new URL(relativePath, this.baseUrl);
    if (target.origin !== this.endpoint.origin)
      throw Error("COMPAT_ORIGIN_INVALID");
    return target;
  }

  async request(
    relativePath,
    { method = "GET", headers = {}, body, timeoutMs = 10_000 } = {},
  ) {
    let response;
    try {
      response = await this.fetchImpl(this.target(relativePath), {
        method,
        headers,
        redirect: "error",
        ...(body === undefined ? {} : { body }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error?.message === "COMPAT_ORIGIN_INVALID") throw error;
      throw Error("COMPAT_UNAVAILABLE");
    }
    if (!response.body) return { response, bytes: Buffer.alloc(0) };
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of response.body) {
        size += chunk.byteLength;
        if (size > this.responseLimit) break;
        chunks.push(chunk);
      }
    } catch {
      throw Error("COMPAT_UNAVAILABLE");
    }
    if (size > this.responseLimit) throw Error("UPSTREAM_RESPONSE_TOO_LARGE");
    return { response, bytes: Buffer.concat(chunks, size) };
  }

  async requestJson(relativePath, options = {}) {
    const { response, bytes } = await this.request(relativePath, options);
    let payload;
    try {
      payload = bytes.length ? JSON.parse(bytes.toString("utf8")) : {};
    } catch {
      throw Error("COMPAT_RESPONSE_INVALID");
    }
    return { ok: response.ok, status: response.status, payload };
  }

  async proxy({ url, method, accept, contentType, idempotencyKey, body }) {
    const headers = {
      accept: accept ?? "*/*",
      "content-type": contentType ?? "application/json",
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    };
    const { response, bytes } = await this.request(url, {
      method,
      headers,
      body: ["GET", "HEAD"].includes(method) ? undefined : JSON.stringify(body),
    });
    return {
      status: response.status,
      contentType: response.headers.get("content-type") ?? "application/json",
      bytes,
    };
  }

  async ready() {
    try {
      const { ok, status, payload } = await this.requestJson("/healthz", {
        timeoutMs: 1500,
      });
      return { ok: ok && payload?.ok === true, status };
    } catch (error) {
      return {
        ok: false,
        code:
          error?.message === "COMPAT_RESPONSE_INVALID"
            ? "COMPAT_RESPONSE_INVALID"
            : "COMPAT_UNAVAILABLE",
      };
    }
  }
}

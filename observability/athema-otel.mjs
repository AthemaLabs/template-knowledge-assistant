/**
 * athema production-error telemetry shim (Node/Next.js) — vendored, zero-dep.
 *
 * Installed by /athema:bootstrap-repo (the `observability` install category,
 * specs/otel-production-loop-epic.md node 2). Captures production errors and
 * exports them as OTLP-JSON to athema's ingest receiver so the closed
 * production-regression loop can see breakage. It is NOT an OTel SDK: one ESM
 * file, Node >= 18 globals only (fetch).
 *
 * Guarantees:
 *   - Fail-safe: nothing here can throw into, block, or slow the host app.
 *     Sends are fire-and-forget with a 3s abort; unset endpoint env => no-op.
 *   - Redaction at source (aggressive; athema's default): only the error type,
 *     a scrubbed message (emails + long hex/uuid runs stripped, truncated) and
 *     the route are sent — never bodies, headers, payloads, or user data.
 *   - Crash semantics preserved: the uncaught-exception hook is observe-only
 *     (uncaughtExceptionMonitor) and there is deliberately NO unhandledRejection
 *     listener (one would suppress Node's default crash-on-rejection). NB:
 *     uncaught-CRASH capture is best-effort — the process usually exits before
 *     the fire-and-forget send completes; guaranteed delivery comes from
 *     captureError() calls in a living process (route handlers).
 *   - Release attribution: RAILWAY_GIT_COMMIT_SHA / VERCEL_GIT_COMMIT_SHA, or
 *     a RELEASE_SHA your deploy stamps.
 *
 * Wiring (bootstrap does this; idempotent):
 *
 *   import { install, captureError } from "./athema-otel.mjs";
 *   install({ service: "my-app" });          // once, at server start
 *   ...
 *   } catch (err) {                          // optionally, in route handlers
 *     captureError(err, { route: "/checkout" });
 *     throw err;
 *   }
 *
 * Next.js: call install() from instrumentation.ts's register() (runtime
 * "nodejs"). See templates/observability/README.md.
 *
 * Env contract (values supplied out-of-band by athema; names pinned in
 * adws/adw_config.json `observability.otel`):
 *   OTEL_EXPORTER_OTLP_ENDPOINT  base URL, e.g. https://api.athema.ai/telemetry
 *                                (the shim appends /v1/logs). Unset => off.
 *   OTEL_EXPORTER_OTLP_HEADERS   "k=v,k2=v2", carries Authorization=Bearer <key>.
 *   OTEL_SERVICE_NAME / ATHEMA_REPO   fallbacks for install()'s options.
 *
 * Self-check: node athema-otel.mjs --self-test   (offline; no network)
 */

const ENDPOINT_ENV = "OTEL_EXPORTER_OTLP_ENDPOINT";
const HEADERS_ENV = "OTEL_EXPORTER_OTLP_HEADERS";
const RELEASE_ENVS = ["RAILWAY_GIT_COMMIT_SHA", "VERCEL_GIT_COMMIT_SHA", "RELEASE_SHA"];
const SEND_TIMEOUT_MS = 3000;
const MESSAGE_MAX = 200;

// Mirror of the receiver's scrub (control_plane/telemetry.py).
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const HEXISH_RE = /\b[0-9a-fA-F]{8,}\b/g;

const state = { service: null, repo: null, installed: false };

function scrub(message) {
  if (!message) return "";
  return String(message)
    .replace(EMAIL_RE, "<email>")
    .replace(HEXISH_RE, "<hex>")
    .slice(0, MESSAGE_MAX);
}

function releaseSha(env = process.env) {
  for (const name of RELEASE_ENVS) {
    const value = (env[name] || "").trim();
    if (value) return value;
  }
  return null;
}

function kv(key, value) {
  return { key, value: { stringValue: String(value) } };
}

/** One OTLP-JSON ExportLogsServiceRequest for one error event. Pure. */
export function buildPayload({ service, repo, releaseSha: sha, errorType, message, route, tsMs }) {
  const tsNanos = BigInt(Math.round(tsMs ?? Date.now())) * 1000000n;
  const resourceAttrs = [];
  if (service) resourceAttrs.push(kv("service.name", service));
  if (sha) resourceAttrs.push(kv("athema.release_sha", sha));
  if (repo) resourceAttrs.push(kv("athema.repo", repo));
  const recordAttrs = [kv("exception.type", errorType || "unknown")];
  if (route) recordAttrs.push(kv("http.route", scrub(route)));
  return {
    resourceLogs: [{
      resource: { attributes: resourceAttrs },
      scopeLogs: [{
        scope: { name: "athema-otel-shim", version: "1" },
        logRecords: [{
          timeUnixNano: tsNanos.toString(),
          severityNumber: 17,
          severityText: "ERROR",
          body: { stringValue: scrub(message) },
          attributes: recordAttrs,
        }],
      }],
    }],
  };
}

/** OTLP env header form: "k=v,k2=v2" -> object. Malformed pairs skipped. */
export function parseHeaders(raw) {
  const headers = {};
  for (const pair of String(raw || "").split(",")) {
    const idx = pair.indexOf("=");
    if (idx > 0) {
      const key = pair.slice(0, idx).trim();
      if (key) headers[key] = pair.slice(idx + 1).trim();
    }
  }
  return headers;
}

function post(payload) {
  try {
    const endpoint = (process.env[ENDPOINT_ENV] || "").trim();
    if (!endpoint) return;
    const url = endpoint.replace(/\/+$/, "") + "/v1/logs";
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...parseHeaders(process.env[HEADERS_ENV]) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    }).catch(() => {});
  } catch {
    /* fail-safe by contract */
  }
}

/** Report one error. Safe anywhere; no-op when the endpoint env is unset;
 *  never throws; never blocks (fire-and-forget fetch). */
export function captureError(err, { route } = {}) {
  try {
    if (!(process.env[ENDPOINT_ENV] || "").trim()) return;
    const payload = buildPayload({
      service: state.service || process.env.OTEL_SERVICE_NAME,
      repo: state.repo || process.env.ATHEMA_REPO,
      releaseSha: releaseSha(),
      errorType: err instanceof Error ? err.constructor.name : "unknown",
      message: err instanceof Error ? err.message : String(err),
      route,
    });
    post(payload);
  } catch {
    /* fail-safe by contract */
  }
}

/** Hook uncaught exceptions via uncaughtExceptionMonitor (observe-only by
 *  design — it never alters crash semantics). Deliberately NO
 *  `unhandledRejection` listener: since Node 15 registering one suppresses the
 *  default crash-on-rejection, which would change host-app behavior; under the
 *  default semantics an unhandled rejection becomes an uncaught exception and
 *  the monitor above observes it anyway. Idempotent: a second call only
 *  refreshes service/repo. Returns captureError for convenience. */
export function install({ service, repo } = {}) {
  state.service = service || state.service;
  state.repo = repo || state.repo;
  if (state.installed) return captureError;
  state.installed = true;
  process.on("uncaughtExceptionMonitor", (err) => captureError(err));
  return captureError;
}

// ---------------------------------------------------------------------------
// Self-test / sample emission (offline — no network, no env needed)
// ---------------------------------------------------------------------------

function samplePayload() {
  return buildPayload({
    service: "sample-app",
    repo: "acme/sample-app",
    releaseSha: "deadbeefcafe",
    errorType: "TypeError",
    message: "cannot checkout for jane@example.com order 9f8e7d6c5b4a3210",
    route: "/checkout",
    tsMs: 1700000000000,
  });
}

function runSelfTest() {
  const failures = [];
  const check = (label, condition, detail = "") => {
    if (!condition) failures.push(`${label}: ${detail}`);
  };

  const payload = samplePayload();
  const record = payload.resourceLogs[0].scopeLogs[0].logRecords[0];
  const resAttrs = Object.fromEntries(
    payload.resourceLogs[0].resource.attributes.map((a) => [a.key, a.value.stringValue]));
  const recAttrs = Object.fromEntries(record.attributes.map((a) => [a.key, a.value.stringValue]));

  check("json-serializable", Boolean(JSON.stringify(payload)));
  check("severity is ERROR", record.severityNumber === 17, JSON.stringify(record));
  check("resource attrs", resAttrs["service.name"] === "sample-app"
    && resAttrs["athema.release_sha"] === "deadbeefcafe"
    && resAttrs["athema.repo"] === "acme/sample-app", JSON.stringify(resAttrs));
  check("record attrs allowlisted only",
    Object.keys(recAttrs).sort().join(",") === "exception.type,http.route",
    JSON.stringify(recAttrs));

  const body = record.body.stringValue;
  check("email scrubbed", !body.includes("jane@example.com") && body.includes("<email>"), body);
  check("hex run scrubbed", !body.includes("9f8e7d6c5b4a3210") && body.includes("<hex>"), body);
  check("message truncated", scrub("x".repeat(500)).length === MESSAGE_MAX);

  const thin = buildPayload({ errorType: "E", message: "m", tsMs: 0 });
  check("empty resource attrs omitted",
    thin.resourceLogs[0].resource.attributes.length === 0, JSON.stringify(thin));
  check("nano timestamp is stringified", record.timeUnixNano === "1700000000000000000",
    record.timeUnixNano);

  check("release chain: railway wins",
    releaseSha({ RAILWAY_GIT_COMMIT_SHA: "aaa", VERCEL_GIT_COMMIT_SHA: "bbb", RELEASE_SHA: "ccc" }) === "aaa");
  check("release chain: vercel next",
    releaseSha({ VERCEL_GIT_COMMIT_SHA: "bbb", RELEASE_SHA: "ccc" }) === "bbb");
  check("release chain: RELEASE_SHA fallback", releaseSha({ RELEASE_SHA: "ccc" }) === "ccc");
  check("release chain: none", releaseSha({}) === null);

  check("headers parsed", JSON.stringify(parseHeaders("Authorization=Bearer abc, X-Extra=1,junk"))
    === JSON.stringify({ Authorization: "Bearer abc", "X-Extra": "1" }));

  // Endpoint unset => captureError is a hard no-op and never throws.
  const savedEp = process.env[ENDPOINT_ENV];
  delete process.env[ENDPOINT_ENV];
  try {
    captureError(new Error("boom"), { route: "/x" });
    check("no-op without endpoint", true);
  } catch (e) {
    check("no-op without endpoint", false, String(e));
  } finally {
    if (savedEp !== undefined) process.env[ENDPOINT_ENV] = savedEp;
  }

  // install() is idempotent and refreshes identity — and must NEVER register an
  // unhandledRejection listener (doing so suppresses Node's default
  // crash-on-rejection: a host-app behavior change).
  const before = process.listenerCount("uncaughtExceptionMonitor");
  install({ service: "s1" });
  install({ service: "s2" });
  check("single hook registration",
    process.listenerCount("uncaughtExceptionMonitor") === before + 1);
  check("crash semantics preserved: no unhandledRejection listener",
    process.listenerCount("unhandledRejection") === 0,
    String(process.listenerCount("unhandledRejection")));
  check("second install refreshed service", state.service === "s2");

  if (failures.length) {
    console.error("athema-otel self-test FAILED:");
    for (const failure of failures) console.error("  - " + failure);
    return 1;
  }
  console.log("athema-otel self-test OK");
  return 0;
}

let invokedDirectly = false;
try {
  const { pathToFileURL } = await import("node:url");
  invokedDirectly = Boolean(process.argv[1])
    && import.meta.url === pathToFileURL(process.argv[1]).href;
} catch {
  /* never let CLI detection touch an importing app */
}
if (invokedDirectly) {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) process.exit(runSelfTest());
  else if (args.includes("--emit-sample")) console.log(JSON.stringify(samplePayload()));
  else {
    console.error("usage: node athema-otel.mjs --self-test | --emit-sample");
    process.exit(2);
  }
}

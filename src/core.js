import { appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

export const DEFAULT_BASE_URL = "https://api.sequenzy.com/api/v1";
export const DEFAULT_TIMEOUT_MS = 15_000;

export function getInput(name, env = process.env) {
  const key = `INPUT_${name.replace(/ /g, "_").toUpperCase()}`;
  const value = env[key];
  return typeof value === "string" ? value.trim() : "";
}

export function parseJsonObject(raw, fieldName) {
  if (!raw) return undefined;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${fieldName} must be valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${fieldName} must be a JSON object`);
  }
  return parsed;
}

export function parseStringList(raw, fieldName) {
  if (!raw) return undefined;
  if (raw.startsWith("[")) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new Error(`${fieldName} must be valid JSON array: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === "string")) {
      throw new Error(`${fieldName} JSON must be an array of strings`);
    }
    return parsed;
  }
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function setOutput(name, value, env = process.env) {
  const outputPath = env.GITHUB_OUTPUT;
  if (!outputPath) return;
  const text = String(value);
  const delimiter = `sequenzy_eof_${randomBytes(8).toString("hex")}`;
  appendFileSync(outputPath, `${name}<<${delimiter}\n${text}\n${delimiter}\n`, "utf8");
}

function normalizeBaseUrl(raw) {
  const url = (raw || DEFAULT_BASE_URL).replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(url)) {
    throw new Error("base_url must start with http:// or https://");
  }
  return url;
}

async function sequenzyRequest({ apiKey, baseUrl, path, body, timeoutMs, fetchImpl = globalThis.fetch }) {
  const res = await fetchImpl(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "sequenzy-action/1.0.0",
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });

  const text = await res.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }

  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && (data.error || data.message)) ||
      `Sequenzy API request failed with HTTP ${res.status}`;
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }

  return data;
}

export async function runAction(env = process.env, fetchImpl = globalThis.fetch) {
  const apiKey = getInput("api_key", env);
  if (!apiKey) {
    throw new Error("Missing required input: api_key");
  }

  const action = getInput("action", env) || "send_email";
  const baseUrl = normalizeBaseUrl(getInput("base_url", env));
  const timeoutRaw = getInput("timeout_ms", env);
  const timeoutMs = timeoutRaw ? Number(timeoutRaw) : DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("timeout_ms must be a positive number");
  }

  let path;
  let body;

  if (action === "send_email") {
    const to = getInput("to", env);
    const slug = getInput("slug", env);
    const subject = getInput("subject", env);
    const htmlBody = getInput("body", env);
    if (!to) throw new Error("send_email requires input: to");
    if (!slug && (!subject || !htmlBody)) {
      throw new Error("send_email requires either slug or both subject and body");
    }
    path = "/transactional/send";
    body = { to };
    if (slug) body.slug = slug;
    if (subject) body.subject = subject;
    if (htmlBody) body.body = htmlBody;
    const replyTo = getInput("reply_to", env);
    if (replyTo) body.replyTo = replyTo;
    const variables = parseJsonObject(getInput("variables", env), "variables");
    if (variables) body.variables = variables;
    const idempotencyKey = getInput("idempotency_key", env);
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
  } else if (action === "trigger_event") {
    const event = getInput("event", env);
    const email = getInput("email", env);
    const externalId = getInput("external_id", env);
    if (!event) throw new Error("trigger_event requires input: event");
    if (!email && !externalId) throw new Error("trigger_event requires email or external_id");
    path = "/subscribers/events";
    body = { event };
    if (email) body.email = email;
    if (externalId) body.externalId = externalId;
    const eventId = getInput("event_id", env);
    if (eventId) body.eventId = eventId;
    const properties = parseJsonObject(getInput("properties", env), "properties");
    if (properties) body.properties = properties;
  } else if (action === "add_subscriber") {
    const email = getInput("email", env);
    if (!email) throw new Error("add_subscriber requires input: email");
    path = "/subscribers";
    body = { email };
    const externalId = getInput("external_id", env);
    if (externalId) body.externalId = externalId;
    const firstName = getInput("first_name", env);
    if (firstName) body.firstName = firstName;
    const lastName = getInput("last_name", env);
    if (lastName) body.lastName = lastName;
    const tags = parseStringList(getInput("tags", env), "tags");
    if (tags !== undefined) body.tags = tags;
    const lists = parseStringList(getInput("lists", env), "lists");
    if (lists !== undefined) body.lists = lists;
    const customAttributes = parseJsonObject(getInput("custom_attributes", env), "custom_attributes");
    if (customAttributes) body.customAttributes = customAttributes;
  } else if (action === "add_tag" || action === "remove_tag") {
    const email = getInput("email", env);
    const tag = getInput("tag", env);
    if (!email) throw new Error(`${action} requires input: email`);
    if (!tag) throw new Error(`${action} requires input: tag`);
    path = action === "add_tag" ? "/subscribers/tags" : "/subscribers/tags/remove";
    body = { email, tag };
  } else {
    throw new Error(`Unsupported action: ${action}. Expected send_email, trigger_event, add_subscriber, add_tag, or remove_tag.`);
  }

  const data = await sequenzyRequest({ apiKey, baseUrl, path, body, timeoutMs, fetchImpl });

  if (action === "send_email") {
    if (data?.success !== true || typeof data?.emailSendId !== "string" || data.emailSendId.length === 0) {
      throw new Error("Sequenzy transactional send response missing emailSendId delivery receipt");
    }
    setOutput("email_send_id", data.emailSendId, env);
    if (typeof data.jobId === "string" && data.jobId.length > 0) {
      setOutput("job_id", data.jobId, env);
    }
  }

  setOutput("response_json", JSON.stringify(data), env);
  return data;
}

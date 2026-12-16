import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runAction } from "../src/core.js";

test("send_email sends payload, enforces receipt, and writes GITHUB_OUTPUT", async () => {
  const dir = mkdtempSync(join(tmpdir(), "seq-action-"));
  const outputPath = join(dir, "output.txt");
  let captured;

  const mockFetch = async (url, init) => {
    captured = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ success: true, emailSendId: "send_123", jobId: "job_456" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const res = await runAction(
      {
        INPUT_API_KEY: "sq_test_key",
        INPUT_ACTION: "send_email",
        INPUT_TO: "nic@example.com",
        INPUT_SLUG: "release-notes",
        INPUT_VARIABLES: '{"version":"1.2.0"}',
        INPUT_IDEMPOTENCY_KEY: "rel-1.2.0",
        GITHUB_OUTPUT: outputPath,
      },
      mockFetch
    );

    assert.equal(captured.url, "https://api.sequenzy.com/api/v1/transactional/send");
    assert.equal(captured.init.headers.Authorization, "Bearer sq_test_key");
    assert.equal(captured.init.redirect, "error");
    assert.deepEqual(captured.body, {
      to: "nic@example.com",
      slug: "release-notes",
      variables: { version: "1.2.0" },
      idempotencyKey: "rel-1.2.0",
    });
    assert.equal(res.emailSendId, "send_123");

    const out = readFileSync(outputPath, "utf8");
    assert.match(out, /email_send_id<<sequenzy_eof_/);
    assert.match(out, /send_123/);
    assert.match(out, /job_456/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("send_email rejects 200 responses without emailSendId receipt", async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  await assert.rejects(
    () =>
      runAction(
        {
          INPUT_API_KEY: "sq_test_key",
          INPUT_ACTION: "send_email",
          INPUT_TO: "nic@example.com",
          INPUT_SUBJECT: "Hi",
          INPUT_BODY: "<p>Hello</p>",
        },
        mockFetch
      ),
    /missing emailSendId/
  );
});

test("trigger_event posts to /subscribers/events with properties", async () => {
  let captured;
  const mockFetch = async (url, init) => {
    captured = { url, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };

  await runAction(
    {
      INPUT_API_KEY: "sq_test_key",
      INPUT_ACTION: "trigger_event",
      INPUT_EMAIL: "user@example.com",
      INPUT_EVENT: "release.published",
      INPUT_EVENT_ID: "rel-v2",
      INPUT_PROPERTIES: '{"tag":"v2.0.0"}',
    },
    mockFetch
  );

  assert.equal(captured.url, "https://api.sequenzy.com/api/v1/subscribers/events");
  assert.deepEqual(captured.body, {
    event: "release.published",
    email: "user@example.com",
    eventId: "rel-v2",
    properties: { tag: "v2.0.0" },
  });
});

test("add_subscriber supports lists: [] and add_tag / remove_tag use singular tag", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };

  await runAction(
    {
      INPUT_API_KEY: "sq_test_key",
      INPUT_ACTION: "add_subscriber",
      INPUT_EMAIL: "new@example.com",
      INPUT_FIRST_NAME: "Ada",
      INPUT_TAGS: "beta, github",
      INPUT_LISTS: "[]",
    },
    mockFetch
  );

  await runAction(
    {
      INPUT_API_KEY: "sq_test_key",
      INPUT_ACTION: "remove_tag",
      INPUT_EMAIL: "new@example.com",
      INPUT_TAG: "beta",
    },
    mockFetch
  );

  assert.equal(calls[0].url, "https://api.sequenzy.com/api/v1/subscribers");
  assert.deepEqual(calls[0].body, {
    email: "new@example.com",
    firstName: "Ada",
    tags: ["beta", "github"],
    lists: [],
  });
  assert.equal(calls[1].url, "https://api.sequenzy.com/api/v1/subscribers/tags/remove");
  assert.deepEqual(calls[1].body, { email: "new@example.com", tag: "beta" });
});

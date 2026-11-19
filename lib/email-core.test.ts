import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { INVALID_ADDRESS, NOT_CONFIGURED, deliverEmail, describeSendError, isValidEmail, sendEmail, type EmailClient } from "./email-core.ts";

const FAKE_KEY = "re_test_FAKEKEY_do_not_use_123";
const FROM = "Tiny Toes <onboarding@resend.dev>";
const message = { to: "mom@example.com", subject: "Hi", html: "<p>Hello <b>there</b></p>" };

type SendPayload = Parameters<EmailClient["emails"]["send"]>[0];
type SendResult = Awaited<ReturnType<EmailClient["emails"]["send"]>>;

function fakeClient(result: SendResult | Error) {
  const calls: SendPayload[] = [];
  const client: EmailClient = {
    emails: {
      async send(payload) {
        calls.push(payload);
        if (result instanceof Error) throw result;
        return result;
      },
    },
  };
  return { client, calls };
}

const savedEnv = { key: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM };
afterEach(() => {
  mock.restoreAll();
  for (const [name, value] of [["RESEND_API_KEY", savedEnv.key], ["EMAIL_FROM", savedEnv.from]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

test("sendEmail returns 'not configured' (no crash, no network) and logs exactly which variable names are missing", async () => {
  const logged = mock.method(console, "error", () => {});
  const lines = () => logged.mock.calls.map((call) => String(call.arguments[0]));
  const run = async () => { logged.mock.resetCalls(); const result = await sendEmail(message); return { result, lines: lines() }; };

  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  let out = await run();
  assert.deepEqual(out.result, { ok: false, error: NOT_CONFIGURED });
  assert.deepEqual(out.lines, ["email not configured: RESEND_API_KEY missing", "email not configured: EMAIL_FROM missing"]);

  process.env.RESEND_API_KEY = FAKE_KEY; // key without a sender is still not configured
  out = await run();
  assert.deepEqual(out.result, { ok: false, error: NOT_CONFIGURED });
  assert.deepEqual(out.lines, ["email not configured: EMAIL_FROM missing"]);

  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_FROM = FROM; // sender without a key too
  out = await run();
  assert.deepEqual(out.result, { ok: false, error: NOT_CONFIGURED });
  assert.deepEqual(out.lines, ["email not configured: RESEND_API_KEY missing"]);

  process.env.RESEND_API_KEY = "   "; // present but empty counts as missing
  out = await run();
  assert.deepEqual(out.lines, ["email not configured: RESEND_API_KEY missing"]);

  const everything = JSON.stringify(logged.mock.calls.map((call) => call.arguments));
  assert.ok(!everything.includes(FAKE_KEY) && !everything.includes(FROM), "values never reach the logs");
});

test("success returns the id, sends from the fixed sender, and always includes a text part", async () => {
  const { client, calls } = fakeClient({ data: { id: "email_123" }, error: null });
  const result = await deliverEmail(client, FROM, { ...message, replyTo: "dad@example.com" });
  assert.deepEqual(result, { ok: true, id: "email_123" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].from, FROM);
  assert.deepEqual(calls[0].to, ["mom@example.com"]);
  assert.equal(calls[0].replyTo, "dad@example.com");
  assert.ok(calls[0].text.includes("Hello there"), "text derived from html");
});

test("a caller cannot override the sender", async () => {
  const { client, calls } = fakeClient({ data: { id: "x" }, error: null });
  await deliverEmail(client, FROM, { ...message, from: "evil@attacker.test" } as typeof message);
  assert.equal(calls[0].from, FROM);
});

test("an explicit text part is used as given; arrays of recipients work", async () => {
  const { client, calls } = fakeClient({ data: { id: "x" }, error: null });
  await deliverEmail(client, FROM, { ...message, to: ["a@example.com", "b@example.com"], text: "custom text" });
  assert.equal(calls[0].text, "custom text");
  assert.deepEqual(calls[0].to, ["a@example.com", "b@example.com"]);
});

test("bad addresses are rejected before anything is sent", async () => {
  const { client, calls } = fakeClient({ data: { id: "x" }, error: null });
  for (const to of ["not-an-email", "a@b", "a b@example.com", "", "x@example.com\nbcc:evil@example.com"]) {
    assert.deepEqual(await deliverEmail(client, FROM, { ...message, to }), { ok: false, error: INVALID_ADDRESS }, to);
  }
  assert.deepEqual(await deliverEmail(client, FROM, { ...message, to: [] }), { ok: false, error: INVALID_ADDRESS });
  assert.deepEqual(await deliverEmail(client, FROM, { ...message, to: ["ok@example.com", "nope"] }), { ok: false, error: INVALID_ADDRESS });
  assert.deepEqual(await deliverEmail(client, FROM, { ...message, replyTo: "nope" }), { ok: false, error: INVALID_ADDRESS });
  assert.equal(calls.length, 0);
});

test("the free-tier 'only your own address' rejection becomes readable text", async () => {
  mock.method(console, "error", () => {});
  const { client } = fakeClient({
    data: null,
    error: { name: "validation_error", message: "You can only send testing emails to your own email address (me@example.com). To send emails to other recipients, please verify a domain at resend.com/domains." },
  });
  const result = await deliverEmail(client, FROM, message);
  assert.deepEqual(result, { ok: false, error: "Email can only be sent to the account owner until a domain is verified in Resend." });
});

test("Resend error names map to safe messages and raw messages are never echoed", async () => {
  mock.method(console, "error", () => {});
  const names = [
    "missing_api_key", "invalid_api_key", "restricted_api_key", "invalid_from_address", "rate_limit_exceeded",
    "daily_quota_exceeded", "monthly_quota_exceeded", "validation_error", "internal_server_error", "something_new",
  ];
  for (const name of names) {
    const { client } = fakeClient({ data: null, error: { name, message: `secret detail ${FAKE_KEY} for ${name}` } });
    const result = await deliverEmail(client, FROM, message);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.ok(result.error.length > 10 && !result.error.includes(FAKE_KEY) && !result.error.includes("secret detail"), name);
    }
  }
  assert.match(describeSendError({ name: "rate_limit_exceeded" }), /try again in a moment/);
  assert.match(describeSendError({ name: "invalid_api_key" }), /API key/);
  assert.match(describeSendError({}), /couldn't be sent/);
});

test("a thrown error is caught, gives generic text, and only the error name is logged", async () => {
  const logged = mock.method(console, "error", () => {});
  const { client } = fakeClient(new TypeError(`network down, key ${FAKE_KEY}`));
  const result = await deliverEmail(client, FROM, message);
  assert.deepEqual(result, { ok: false, error: "Email couldn't be sent. Please try again." });
  const logText = JSON.stringify(logged.mock.calls.map((call) => call.arguments));
  assert.ok(logText.includes("TypeError"));
  assert.ok(!logText.includes(FAKE_KEY), "the key must never reach the logs");
});

test("with a key configured, an invalid recipient fails before any network call and leaks nothing", async () => {
  process.env.RESEND_API_KEY = FAKE_KEY;
  process.env.EMAIL_FROM = FROM;
  const logged = mock.method(console, "error", () => {});
  const result = await sendEmail({ ...message, to: "nope" });
  assert.deepEqual(result, { ok: false, error: INVALID_ADDRESS });
  assert.ok(!JSON.stringify(result).includes(FAKE_KEY));
  assert.equal(logged.mock.calls.length, 0);
});

test("a blank subject is rejected and header-injection newlines are flattened", async () => {
  const { client, calls } = fakeClient({ data: { id: "x" }, error: null });
  assert.equal((await deliverEmail(client, FROM, { ...message, subject: "  \n " })).ok, false);
  await deliverEmail(client, FROM, { ...message, subject: "Hello\r\nBcc: evil@example.com" });
  assert.equal(calls[0].subject, "Hello Bcc: evil@example.com");
});

test("basic email validation", () => {
  assert.equal(isValidEmail("mom@example.com"), true);
  assert.equal(isValidEmail("first.last+tag@sub.example.co"), true);
  assert.equal(isValidEmail("no-at-sign.example.com"), false);
  assert.equal(isValidEmail(`${"a".repeat(250)}@example.com`), false);
});

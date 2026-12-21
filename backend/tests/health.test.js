import assert from "node:assert/strict";
import test from "node:test";
import { attachErrorHandlers, createApp } from "../src/app.js";
import { createSettings } from "../src/core/config.js";
import { jsonFetch, withServer } from "./helpers.js";

test("health returns ok and env", async () => {
  const app = createApp(createSettings({ appEnv: "staging" }));
  await withServer(app, async (baseUrl) => {
    const res = await jsonFetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { ok: true, env: "staging" });
  });
});

test("v1 health returns ok and env", async () => {
  const app = createApp(createSettings({ appEnv: "local" }));
  await withServer(app, async (baseUrl) => {
    const res = await jsonFetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { ok: true, env: "local" });
  });
});

test("not found uses standard error shape", async () => {
  const app = createApp(createSettings());
  await withServer(app, async (baseUrl) => {
    const res = await jsonFetch(`${baseUrl}/does-not-exist`);
    assert.equal(res.status, 404);
    assert.equal(res.json.error.code, "not_found");
    assert.equal(typeof res.json.error.message, "string");
  });
});

test("unhandled exception uses standard error shape", async () => {
  const app = createApp(createSettings(), { registerDefaultNotFound: false });
  app.get("/boom", () => {
    throw new Error("secret failure");
  });
  attachErrorHandlers(app);

  await withServer(app, async (baseUrl) => {
    const res = await jsonFetch(`${baseUrl}/boom`);
    assert.equal(res.status, 500);
    assert.deepEqual(res.json, {
      error: { code: "internal_error", message: "Internal server error" },
    });
  });
});

test("cors allows configured origins", async () => {
  const app = createApp(
    createSettings({ corsOrigins: "https://gantavya.example, http://localhost:3000" }),
  );
  await withServer(app, async (baseUrl) => {
    const resp = await fetch(`${baseUrl}/health`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "GET",
      },
    });
    assert.equal(resp.status, 200);
    assert.equal(resp.headers.get("access-control-allow-origin"), "http://localhost:3000");
  });
});

test("blank app_env defaults to local", () => {
  const settings = createSettings({ appEnv: "" });
  assert.equal(settings.appEnv, "local");
});

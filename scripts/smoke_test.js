/**
 * Smoke test script for deployed Gantavya API and Web URLs.
 */
import { parseArgs } from "node:util";

async function request(url, { method = "GET", payload = undefined } = {}) {
  const headers = payload !== undefined ? { "Content-Type": "application/json" } : {};
  const body = payload !== undefined ? JSON.stringify(payload) : undefined;
  const resp = await fetch(url, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await resp.text();
  return { status: resp.status, text };
}

async function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "api-url": { type: "string" },
      "web-url": { type: "string" },
      "route-slug": { type: "string", default: "sealdah-to-example-toto-stand" },
    },
  });

  if (!values["api-url"] || !values["web-url"]) {
    console.error("Usage: node scripts/smoke_test.js --api-url <url> --web-url <url> [--route-slug <slug>]");
    return 1;
  }

  const apiBase = values["api-url"].replace(/\/+$/, "");
  const webBase = values["web-url"].replace(/\/+$/, "");

  const health = await request(`${apiBase}/health`);
  const healthJson = JSON.parse(health.text);
  if (health.status !== 200 || !healthJson.ok) {
    console.error(`FAIL /health: status=${health.status} body=${health.text}`);
    return 1;
  }
  console.log(`PASS /health -> ${JSON.stringify(healthJson)}`);

  const search = await request(`${apiBase}/api/v1/journeys/search`, {
    method: "POST",
    payload: {
      origin: { lat: 22.5697, lng: 88.3704 },
      destination: { lat: 22.5839, lng: 88.3426 },
      preference: "cheapest",
      group_size: 1,
      lang: "en",
    },
  });
  const searchJson = JSON.parse(search.text);
  if (search.status !== 200 || !Array.isArray(searchJson.journeys) || searchJson.journeys.length === 0) {
    console.error(`FAIL search: status=${search.status} body=${search.text}`);
    return 1;
  }
  console.log(`PASS /api/v1/journeys/search -> ${searchJson.journeys.length} journeys`);

  const routeUrl = `${webBase}/route/${values["route-slug"]}`;
  const route = await request(routeUrl);
  if (route.status !== 200 || !route.text.toLowerCase().includes("<html")) {
    console.error(`FAIL ${routeUrl}: status=${route.status}`);
    return 1;
  }
  console.log(`PASS ${routeUrl}`);
  return 0;
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`Smoke test error: ${err.message}`);
    process.exit(1);
  });

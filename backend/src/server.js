import { attachErrorHandlers, createApp } from "./app.js";
import { createSettings } from "./core/config.js";
import { closeAllPools } from "./db/pool.js";

const settings = createSettings();
if (!settings.databaseUrl) {
  console.error("Error: DATABASE_URL is required. Configure your Supabase connection string in backend/.env.");
  process.exit(1);
}
const app = createApp(settings, { registerDefaultNotFound: false });
attachErrorHandlers(app);

const port = Number(process.env.PORT || 8000);
const host = process.env.HOST || "0.0.0.0";

const server = app.listen(port, host, () => {
  console.log(`Gantavya Node.js API listening on http://${host}:${port} (env=${settings.appEnv})`);
});

async function shutdown() {
  server.close(async () => {
    await closeAllPools();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

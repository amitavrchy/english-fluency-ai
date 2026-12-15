import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createEvaluator } from "./evaluate.js";

const config = loadConfig();
const app = createApp(config, createEvaluator({ model: config.AI_MODEL }));

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.info(`english-fluency-ai listening on http://localhost:${info.port} (model ${config.AI_MODEL})`);
});


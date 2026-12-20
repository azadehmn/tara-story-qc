import { existsSync } from "node:fs";
import fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { BaleClient } from "./bale.ts";
import { loadConfig } from "./config.ts";
import { DeskDb } from "./db.ts";
import { seedDemo } from "./demo.ts";
import { intakeLoop, type IntakeState } from "./intake.ts";
import { createVisualAdapter } from "./qc-pipeline.ts";
import { registerRoutes } from "./routes.ts";
import { deliverLoop } from "./replies.ts";

const config = loadConfig();
const db = new DeskDb(config.dbPath);
const adapter = createVisualAdapter(config);
const intake: IntakeState = {
  status: config.baleToken
    ? "در حال بررسی اتصال…"
    : "بدون اتصال بله · حالت نمایش محلی. آداپتر بصری: stub",
};

if (config.demo) {
  await seedDemo(db, config, adapter);
}

const app = fastify({ logger: false });

registerRoutes(app, db, config, () => intake.status);

if (existsSync(config.webRoot)) {
  await app.register(fastifyStatic, {
    root: config.webRoot,
    prefix: "/",
    wildcard: false,
  });
  app.setNotFoundHandler(async (request, reply) => {
    if (request.method === "GET" && !request.url.startsWith("/api") && !request.url.startsWith("/archive")) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "not found" });
  });
} else {
  app.get("/", async (_request, reply) => {
    return reply.type("text/plain; charset=utf-8").send(
      "Panel build missing. From the repo root run: npm install && npm run build && npm start\n",
    );
  });
}

const controller = new AbortController();

await app.listen({ host: config.host, port: config.port });
console.log(`Story QC desk  http://${config.host === "0.0.0.0" ? "127.0.0.1" : config.host}:${config.port}`);
console.log(`Visual QC adapter: ${config.visualAdapter} (VISUAL_QC_ADAPTER). Stub mode: ${config.stubMode}`);
if (!config.baleToken) {
  console.log("BALE_BOT_TOKEN unset — intake idle, demo stories seeded.");
}

if (config.baleToken) {
  const client = new BaleClient(config.baleToken, config.baleOrigin);
  void intakeLoop(db, config, client, adapter, intake, controller.signal);
  void deliverLoop(db, client, controller.signal);
}

const shutdown = async () => {
  controller.abort();
  await app.close();
  db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

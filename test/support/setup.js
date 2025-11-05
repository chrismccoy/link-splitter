import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "link-splitter-test-"));
process.env.ADMIN_ALLOWED_IPS = "";
process.env.TRUST_PROXY = "";
process.env.DB_FILE = path.join(dir, "test.sqlite");
process.env.SECRET_KEY = "test-secret-key";
process.env.DEFAULT_ADMIN_USERNAME = "admin";
process.env.DEFAULT_ADMIN_PASSWORD = "correct-horse-battery";

const { default: app } = await import("../../server.js");
const { default: db, initializeDatabase } = await import(
  "../../config/database.js"
);
const { default: accountSeeder } = await import("../../utils/seeder.js");

await initializeDatabase();
await accountSeeder();

export const ADMIN = { username: "admin", password: "correct-horse-battery" };

export { app, db, request };

export const csrfFrom = (html) => {
  const match =
    html.match(/name="_csrf" value="([^"]+)"/) ||
    html.match(/name="csrf-token" content="([^"]+)"/);
  return match ? match[1] : undefined;
};

export const formBody = (fields, token) => {
  const params = new URLSearchParams();
  if (token) params.append("_csrf", token);
  for (const [key, value] of Object.entries(fields)) {
    for (const item of [].concat(value)) params.append(key, item);
  }
  return params.toString();
};

export const loginAgent = async (credentials = ADMIN) => {
  const agent = request.agent(app);
  const page = await agent.get("/");
  await agent
    .post("/login")
    .type("form")
    .send(formBody(credentials, csrfFrom(page.text)));
  return agent;
};

export const tokenFor = async (agent) =>
  csrfFrom((await agent.get("/create")).text);

export const submitCreate = async (agent, fields) =>
  agent
    .post("/create")
    .type("form")
    .send(formBody(fields, await tokenFor(agent)));

export const createValidLink = async (
  agent,
  name,
  urls = ["https://a.example.com", "https://b.example.com"],
) => {
  const share = 100 / urls.length;
  await submitCreate(agent, {
    name,
    url: urls,
    perc: urls.map(() => String(share)),
  });
  const row = await db("links").where({ name }).first();
  if (!row) throw new Error(`setup: link ${name} was not created`);
  return row;
};

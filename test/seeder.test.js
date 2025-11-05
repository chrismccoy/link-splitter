import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "link-splitter-seed-"));
process.env.DB_FILE = path.join(dir, "seed.sqlite");
delete process.env.DEFAULT_ADMIN_USERNAME;
delete process.env.DEFAULT_ADMIN_PASSWORD;

const { default: db, initializeDatabase } = await import(
  "../config/database.js"
);
const { default: accountSeeder } = await import("../utils/seeder.js");
const userService = await import("../services/user.service.js");

await initializeDatabase();

after(() => db.destroy());

const seedAndCapture = async () => {
  const lines = [];
  const original = {
    log: console.log,
    error: console.error,
    warn: console.warn,
  };
  for (const key of Object.keys(original))
    console[key] = (...a) => lines.push(a.join(" "));
  try {
    await accountSeeder();
  } finally {
    Object.assign(console, original);
  }
  return lines.join("\n");
};

test("bug 3: no admin/password account without DEFAULT_ADMIN_PASSWORD", async () => {
  await db("users").del();
  delete process.env.DEFAULT_ADMIN_PASSWORD;
  await seedAndCapture();
  const admin = await db("users").where({ username: "admin" }).first();
  assert.ok(
    !admin || !(await userService.matchPassword("password", admin.password)),
    "seeded an account with the well-known password",
  );
});

test("bug 3: the seeded password is never printed", async () => {
  await db("users").del();
  process.env.DEFAULT_ADMIN_PASSWORD = "very-secret-seed-pw";
  const output = await seedAndCapture();
  assert.ok(await db("users").first(), "the account is still created");
  assert.ok(
    !output.includes("very-secret-seed-pw"),
    "password appeared in the logs",
  );
});

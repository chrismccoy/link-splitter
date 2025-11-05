import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverPath = fileURLToPath(new URL("../server.js", import.meta.url));

test("bug 5: server exits with code 1 when SECRET_KEY is missing", async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "link-splitter-start-"));
  const env = {
    ...process.env,
    PORT: "0",
    DB_FILE: path.join(cwd, "db.sqlite"),
  };
  delete env.SECRET_KEY;
  const child = spawn(process.execPath, [serverPath], {
    cwd,
    env,
    stdio: "pipe",
  });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill();
      resolve("still running after 10s");
    }, 10_000);
    child.on("exit", (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });
  assert.equal(code, 1);
});

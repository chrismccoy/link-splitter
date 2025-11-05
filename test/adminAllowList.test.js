import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const serverPath = path.join(root, "server.js");
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "link-splitter-allow-"));
const dbFile = path.join(workDir, "allow.sqlite");
process.env.DB_FILE = dbFile;

const LOGIN = "/";
const SHORT = "Ab-_9xYz";
const UNKNOWN = "/abc12345";
const REFUSAL_TEXT = "This address is not on the allow list for this install.";
const CSS_MARKER = ".toggle-handler";
const JS_MARKER = "initializeDynamicForm";
const ADMIN_PATHS = [
  ["GET", "/"],
  ["POST", "/login"],
  ["POST", "/logout"],
  ["GET", "/settings"],
  ["POST", "/reset?_method=PUT"],
  ["GET", "/archive"],
  ["GET", "/dashboard"],
  ["GET", "/create"],
  ["POST", "/create"],
  ["GET", "/links/abc12345/edit"],
  ["POST", "/links/abc12345?_method=PUT"],
  ["POST", "/archive/abc12345?_method=PUT"],
  ["POST", "/archive/restore/abc12345?_method=PUT"],
  ["POST", "/archive/delete/abc12345?_method=DELETE"],
  ["POST", "/delete/abc12345?_method=DELETE"],
  ["GET", "/css/app.css"],
  ["GET", "/js/app.js"],
];
const PUBLIC_PATHS = [UNKNOWN, `/${SHORT}`, `${UNKNOWN}/`, `/${SHORT}/`];
const STATIC_FILES = [
  ["css", "app.css", CSS_MARKER],
  ["js", "app.js", JS_MARKER],
];

const children = new Set();

before(async () => {
  const { default: db, initializeDatabase } = await import(
    "../config/database.js"
  );
  await initializeDatabase();
  const [link] = await db("links").insert(
    { name: "public", short: SHORT },
    "id",
  );
  await db("url_details").insert({
    link_id: link.id,
    url: "https://dest.example.com/",
    perc: 1,
  });
  await db.destroy();
});

after(() => {
  for (const child of children) child.kill("SIGKILL");
});

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const childEnv = (port, extra) => {
  const env = { ...process.env };
  for (const key of [
    "ADMIN_ALLOWED_IPS",
    "TRUST_PROXY",
    "NODE_TEST_CONTEXT",
    "NODE_OPTIONS",
  ]) {
    delete env[key];
  }
  Object.assign(env, {
    PORT: String(port),
    DB_FILE: dbFile,
    SECRET_KEY: "allow-list-secret",
    DEFAULT_ADMIN_USERNAME: "admin",
    DEFAULT_ADMIN_PASSWORD: "correct-horse-battery",
  });
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) env[key] = value;
  }
  return env;
};

const launch = async (extra) => {
  const port = await freePort();
  const child = spawn(process.execPath, [serverPath], {
    cwd: workDir,
    env: childEnv(port, extra),
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.add(child);
  const output = { stdout: "", stderr: "" };
  child.stdout.on("data", (d) => (output.stdout += d));
  child.stderr.on("data", (d) => (output.stderr += d));
  const exited = new Promise((resolve) =>
    child.on("exit", (code) => resolve(code)),
  );
  return { child, port, output, exited };
};

const stop = async ({ child, exited }) => {
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await exited;
  children.delete(child);
};

const startupFailure = async (extra) => {
  const run = await launch(extra);
  const timer = setTimeout(() => run.child.kill("SIGKILL"), 10_000);
  const code = await run.exited;
  clearTimeout(timer);
  children.delete(run.child);
  return { code, stdout: run.output.stdout, stderr: run.output.stderr };
};

const startServer = async (extra) => {
  const run = await launch(extra);
  const ready = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 10_000);
    const check = () => {
      if (run.output.stdout.includes("Server is running")) {
        clearTimeout(timer);
        resolve(true);
      }
    };
    run.child.stdout.on("data", check);
    run.exited.then(() => {
      clearTimeout(timer);
      resolve(false);
    });
    check();
  });
  if (!ready) {
    await stop(run);
    throw new Error(`server did not start: ${run.output.stderr}`);
  }
  return run;
};

const withServer = async (extra, fn) => {
  const run = await startServer(extra);
  const send = (method, pathname, { xff, headers = {}, body } = {}) =>
    fetch(`http://127.0.0.1:${run.port}${pathname}`, {
      method,
      redirect: "manual",
      headers: { ...(xff ? { "x-forwarded-for": xff } : {}), ...headers },
      body,
    });
  const raw = (rawPath, method = "GET") =>
    new Promise((resolve, reject) => {
      const req = http.request(
        { host: "127.0.0.1", port: run.port, method, path: rawPath },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (d) => (text += d));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              body: text,
              headers: res.headers,
            }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });
  try {
    return await fn({ send, raw, output: run.output });
  } finally {
    await stop(run);
  }
};

const withProxy = (list) => ({ ADMIN_ALLOWED_IPS: list, TRUST_PROXY: "1" });

const formFor = (pathname) =>
  pathname.startsWith("/login") ||
  pathname.startsWith("/create") ||
  pathname.startsWith("/reset")
    ? "username=admin&password=x&name=n&url=https%3A%2F%2Fa.example.com&perc=100"
    : undefined;

test("C1: unset list parses to empty", async () => {
  const { parseAllowedIps } = await import("../lib/ipRange.js");
  assert.deepEqual(parseAllowedIps(undefined), []);
});

test("C2: whitespace and empty entries are dropped", async () => {
  const { parseAllowedIps } = await import("../lib/ipRange.js");
  assert.deepEqual(parseAllowedIps(" 203.0.113.4 ,, 198.51.100.7,"), [
    "203.0.113.4",
    "198.51.100.7",
  ]);
});

test("C3: IPv6 is lowercased", async () => {
  const { parseAllowedIps } = await import("../lib/ipRange.js");
  assert.deepEqual(parseAllowedIps("2001:DB8::1"), ["2001:db8::1"]);
});

test("C4: mapped IPv4 is unwrapped", async () => {
  const { parseAllowedIps } = await import("../lib/ipRange.js");
  assert.deepEqual(parseAllowedIps("::ffff:203.0.113.4"), ["203.0.113.4"]);
});

test("C5: CIDR entries are masked and canonical", async () => {
  const { parseAllowedIps } = await import("../lib/ipRange.js");
  assert.deepEqual(parseAllowedIps("192.168.1.77/24, 2001:db8::/32"), [
    "192.168.1.0/24",
    "2001:db8::/32",
  ]);
});

test("trust proxy parser maps words, digits and pass-through values", async () => {
  const { parseTrustProxy } = await import("../config/trustProxy.js");
  assert.equal(parseTrustProxy(undefined), false);
  assert.equal(parseTrustProxy(""), false);
  assert.equal(parseTrustProxy("   "), false);
  assert.equal(parseTrustProxy("true"), true);
  assert.equal(parseTrustProxy(" TRUE "), true);
  assert.equal(parseTrustProxy("True"), true);
  assert.equal(parseTrustProxy("false"), false);
  assert.equal(parseTrustProxy(" FALSE "), false);
  assert.equal(parseTrustProxy("1"), 1);
  assert.equal(parseTrustProxy(" 2 "), 2);
  assert.equal(parseTrustProxy("0"), 0);
  assert.equal(parseTrustProxy("-1"), -1);
  assert.equal(parseTrustProxy("+1"), 1);
  assert.equal(parseTrustProxy(" -2 "), -2);
  assert.equal(parseTrustProxy("loopback"), "loopback");
  assert.equal(parseTrustProxy("10.0.0.1, 10.0.0.2"), "10.0.0.1, 10.0.0.2");
});

test("isPublicRequest accepts only GET or HEAD on a single short-code segment", async () => {
  const { isPublicRequest } = await import("../middleware/adminAllowList.js");
  const is = (method, p) => isPublicRequest({ method, path: p });
  for (const p of [
    "/abc12345",
    `/${SHORT}`,
    "/a_b-c",
    "/ABC12345",
    "/-_-_-_-_",
    "/x",
    "/abc12345/",
    `/${SHORT}/`,
  ]) {
    assert.equal(is("GET", p), true, `GET ${p}`);
    assert.equal(is("HEAD", p), true, `HEAD ${p}`);
  }
  for (const p of [
    "/",
    "/dashboard",
    "/DASHBOARD",
    "/Dashboard",
    "/create",
    "/links",
    "/settings",
    "/Settings",
    "/logout",
    "/archive",
    "/login",
    "/reset",
    "/delete",
    "/css",
    "/js",
    "/JS",
    "/abc/def",
    "/dashboard/",
    "/Settings/",
    "/DASHBOARD/",
    "/archive/",
    "/abc12345//",
    "/a/b/",
    "//x/",
    "/abc12345/edit",
    "//abc12345",
    "/abc%2fdef",
    "/abc%2Fdef",
    "/d%61shboard",
    "/abc.def",
    "/favicon.ico",
    "",
  ]) {
    assert.equal(is("GET", p), false, `GET ${p}`);
    assert.equal(is("HEAD", p), false, `HEAD ${p}`);
  }
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
    assert.equal(is(method, "/abc12345"), false, method);
  }
});

test("C6: bad entries stop startup and name ADMIN_ALLOWED_IPS", async () => {
  for (const list of ["203.0.113.4, nonsense", "192.168.1.0/33"]) {
    const { code, stderr } = await startupFailure({
      ADMIN_ALLOWED_IPS: list,
      TRUST_PROXY: "1",
    });
    assert.notEqual(code, 0, list);
    assert.match(stderr, /ADMIN_ALLOWED_IPS/, list);
  }
});

test("C7: a list without a trusted proxy stops startup", async () => {
  for (const trust of [undefined, "", "0", "-1", "-0", "false", "FALSE"]) {
    const { code, stderr } = await startupFailure({
      ADMIN_ALLOWED_IPS: "203.0.113.4",
      TRUST_PROXY: trust,
    });
    assert.notEqual(code, 0, String(trust));
    assert.match(stderr, /ADMIN_ALLOWED_IPS/, String(trust));
    assert.match(stderr, /TRUST_PROXY/, String(trust));
  }
});

test("C8: trust proxy with no list starts", async () => {
  await withServer({ TRUST_PROXY: "1" }, async ({ send }) => {
    assert.equal((await send("GET", LOGIN)).status, 200);
  });
});

test("C8: a signed positive hop count with a list starts", async () => {
  await withServer(
    { ADMIN_ALLOWED_IPS: "203.0.113.4", TRUST_PROXY: "+1" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.113.4" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.9" })).status,
        403,
      );
    },
  );
});

test("R5: a list of only separators means no restriction and no proxy needed", async () => {
  await withServer({ ADMIN_ALLOWED_IPS: " , ," }, async ({ send }) => {
    assert.equal((await send("GET", LOGIN)).status, 200);
  });
});

test("A1: unset list serves the login form", async () => {
  await withServer({}, async ({ send }) => {
    const res = await send("GET", LOGIN);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /name="password"/);
  });
});

test("A2: listed loopback address is allowed without XFF", async () => {
  await withServer(withProxy("203.0.113.4, 127.0.0.1"), async ({ send }) => {
    assert.equal((await send("GET", LOGIN)).status, 200);
  });
});

test("A3: mapped IPv4 from the proxy matches a plain IPv4 entry", async () => {
  await withServer(withProxy("198.51.100.7"), async ({ send }) => {
    assert.equal(
      (await send("GET", LOGIN, { xff: "::ffff:198.51.100.7" })).status,
      200,
    );
  });
});

test("A4: loopback range allows the local client", async () => {
  await withServer(withProxy("127.0.0.0/8"), async ({ send }) => {
    assert.equal((await send("GET", LOGIN)).status, 200);
  });
});

test("A5: a range without the client refuses it", async () => {
  await withServer(withProxy("10.0.0.0/8"), async ({ send }) => {
    assert.equal((await send("GET", LOGIN)).status, 403);
  });
});

test("A6: IPv4 CIDR inside and outside", async () => {
  await withServer(withProxy("203.0.113.0/24"), async ({ send }) => {
    assert.equal(
      (await send("GET", LOGIN, { xff: "203.0.113.99" })).status,
      200,
    );
    assert.equal(
      (await send("GET", LOGIN, { xff: "203.0.114.1" })).status,
      403,
    );
  });
});

test("A7: IPv6 CIDR inside and outside", async () => {
  await withServer(withProxy("2001:db8::/32"), async ({ send }) => {
    assert.equal(
      (await send("GET", LOGIN, { xff: "2001:db8:5::9" })).status,
      200,
    );
    assert.equal(
      (await send("GET", LOGIN, { xff: "2001:db9::9" })).status,
      403,
    );
  });
});

test("A8: mixed list of address and range", async () => {
  await withServer(
    withProxy("198.51.100.7, 203.0.113.0/24"),
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.7" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.113.8" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.8" })).status,
        403,
      );
    },
  );
});

test("R3: uppercase IPv6 from the proxy matches", async () => {
  await withServer(withProxy("2001:db8::1"), async ({ send }) => {
    assert.equal(
      (await send("GET", LOGIN, { xff: "2001:DB8::1" })).status,
      200,
    );
  });
});

test("D1: refused login page has no form", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    const res = await send("GET", LOGIN);
    assert.equal(res.status, 403);
    const body = await res.text();
    assert.doesNotMatch(body, /name="password"/);
    assert.doesNotMatch(body, /name="_csrf"/);
    assert.doesNotMatch(body, /<form/);
    assert.doesNotMatch(body, /Admin Login/);
    assert.equal(res.headers.get("set-cookie"), null);
  });
});

test("D2: refusal page is the standalone access denied card", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    const res = await send("GET", LOGIN);
    assert.equal(res.status, 403);
    assert.match(res.headers.get("content-type"), /text\/html/);
    const body = await res.text();
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body);
    assert.equal(h1[1].trim(), "Access denied");
    assert.ok(body.includes(REFUSAL_TEXT));
    assert.ok(body.includes("<title>Access denied</title>"));
    assert.ok(body.includes('aria-hidden="true"'));
    assert.ok(
      body.includes('<meta name="robots" content="noindex, nofollow" />'),
    );
    assert.doesNotMatch(body, /127\.0\.0\.1/);
    assert.doesNotMatch(body, /ADMIN_ALLOWED_IPS/);
    assert.doesNotMatch(body, /href="\/(?!\/)/);
    assert.doesNotMatch(body, /\/css\/app\.css|\/js\/app\.js/);
    for (const tag of body.match(/<script[^>]*>/g) ?? []) {
      assert.match(tag, /^<script src="https:\/\/cdn\.tailwindcss\.com">$/);
    }
  });
});

test("D3: refusal is not cacheable or indexable", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    const res = await send("GET", LOGIN);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
  });
});

test("D4: every admin path is refused", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    for (const [method, pathname] of ADMIN_PATHS) {
      const body = method === "POST" ? formFor(pathname) : undefined;
      const res = await send(method, pathname, {
        headers: body
          ? { "content-type": "application/x-www-form-urlencoded" }
          : {},
        body,
      });
      const label = `${method} ${pathname}`;
      assert.equal(res.status, 403, label);
      assert.equal(res.headers.get("cache-control"), "no-store", label);
      assert.equal(res.headers.get("x-robots-tag"), "noindex", label);
      const text = await res.text();
      assert.ok(text.includes(REFUSAL_TEXT), label);
      assert.ok(!text.includes(CSS_MARKER) && !text.includes(JS_MARKER), label);
    }
  });
});

test("D4: admin static files variants are refused and never served", async () => {
  for (const [dir, file] of STATIC_FILES) {
    assert.equal(
      fs.existsSync(path.join(root, "public", dir, file)),
      true,
      `public/${dir}/${file}`,
    );
    assert.equal(
      fs.existsSync(path.join(root, "admin-assets")),
      false,
      "admin-assets",
    );
  }
  await withServer(withProxy("203.0.113.4"), async ({ raw }) => {
    for (const [dir, file, marker] of STATIC_FILES) {
      const direct = await raw(`/${dir}/${file}`);
      assert.equal(direct.status, 403, `/${dir}/${file}`);
      assert.ok(!direct.body.includes(marker), `/${dir}/${file}`);
      const rest = file.slice(1);
      const dot = file.lastIndexOf(".");
      for (const url of [
        `/${dir}//${file}`,
        `/${dir}/%${file.charCodeAt(0).toString(16)}${rest}`,
        `/${dir}/${file.slice(0, dot)}%2e${file.slice(dot + 1)}`,
        `/${dir}/./${file}`,
        `/${dir}/x/../${file}`,
        `/${dir.toUpperCase()}/${file.toUpperCase()}`,
        `/${dir.toUpperCase()}/${file}`,
        `/${dir}/${file}/`,
      ]) {
        const res = await raw(url);
        assert.equal(res.status, 403, url);
        assert.ok(!res.body.includes(marker), url);
      }
      const doubled = await raw(
        `/${dir}/%25${file.charCodeAt(0).toString(16)}${rest}`,
      );
      assert.notEqual(doubled.status, 200, `double encoded ${file}`);
      assert.ok(!doubled.body.includes(marker), `double encoded ${file}`);
    }
  });
});

test("guardPaths: normalizes the path before matching", async () => {
  const { guardPaths } = await import("../middleware/adminAllowList.js");
  const calls = [];
  const middleware = guardPaths(["/css/app.css", "/js/app.js"], () =>
    calls.push("guard"),
  );
  const run = (reqPath) => {
    calls.length = 0;
    middleware({ path: reqPath }, {}, () => calls.push("next"));
    return calls.join(",");
  };
  for (const url of [
    "/css/app.css",
    "/js/app.js",
    "/js//app.js",
    "/js/%61pp.js",
    "/js/app%2ejs",
    "/js/./app.js",
    "/js/x/../app.js",
    "/JS/APP.JS",
    "/css/app.css/",
    "//css/app.css",
  ]) {
    assert.equal(run(url), "guard", url);
  }
  for (const url of [
    "/",
    "/css/other.css",
    "/js/%2561pp.js",
    "/js/%E0%A4%A.js",
    "/abc12345",
  ]) {
    assert.equal(run(url), "next", url);
  }
});

test("R1: uppercased first path segment is refused", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    assert.equal((await send("GET", "/DASHBOARD")).status, 403);
    assert.equal((await send("GET", "/Settings")).status, 403);
    assert.equal((await send("GET", "/ARCHIVE")).status, 403);
    assert.equal((await send("GET", "/LINKS/abc12345/edit")).status, 403);
  });
});

test("R2: spoofed leftmost XFF entry is refused", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    assert.equal(
      (await send("GET", LOGIN, { xff: "203.0.113.4, 10.0.0.9" })).status,
      403,
    );
  });
});

test("R4: HEAD and method overrides on admin or short-code paths are refused", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send, raw }) => {
    assert.equal((await send("HEAD", LOGIN)).status, 403);
    assert.equal((await send("HEAD", "/dashboard")).status, 403);
    assert.equal((await send("HEAD", "/css/app.css")).status, 403);
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
      assert.equal(
        (await send(method, `/${SHORT}`)).status,
        403,
        `${method} /${SHORT}`,
      );
    }
    assert.equal((await send("POST", `/${SHORT}?_method=DELETE`)).status, 403);
    assert.equal(
      (await send("POST", "/delete/abc12345?_method=DELETE")).status,
      403,
    );
    for (const url of [
      "/dashboard/",
      "/Settings/",
      "/abc%2fdef",
      "/abc%2fdef/",
      "/d%61shboard",
      "//abc12345",
      "/abc12345//",
    ]) {
      assert.equal((await raw(url)).status, 403, url);
    }
  });
});

test("D5: public short links behave as with no list", async () => {
  const open = {};
  await withServer({}, async ({ send }) => {
    for (const pathname of PUBLIC_PATHS)
      open[pathname] = (await send("GET", pathname)).status;
  });
  assert.equal(open[UNKNOWN], 404);
  assert.equal(open[`/${SHORT}`], 302);
  assert.equal(open[`/${SHORT}/`], 302);
  assert.equal(open[`${UNKNOWN}/`], 404);
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    for (const pathname of PUBLIC_PATHS) {
      const res = await send("GET", pathname, { xff: "198.51.100.9" });
      assert.equal(res.status, open[pathname], pathname);
      assert.notEqual(res.status, 403, pathname);
    }
    const redirect = await send("GET", `/${SHORT}`, { xff: "198.51.100.9" });
    assert.equal(redirect.headers.get("location"), "https://dest.example.com/");
    assert.equal(
      (await send("HEAD", `/${SHORT}`, { xff: "198.51.100.9" })).status,
      302,
    );
    assert.equal(
      (await send("HEAD", `/${SHORT}/`, { xff: "198.51.100.9" })).status,
      302,
    );
    assert.equal(
      (await send("POST", `/${SHORT}/`, { xff: "198.51.100.9" })).status,
      403,
    );
    const missing = await send("GET", UNKNOWN, { xff: "198.51.100.9" });
    const body = await missing.text();
    assert.match(body, /Oops! Something went wrong\./);
    assert.match(body, /cdn\.tailwindcss\.com/);
    assert.doesNotMatch(body, /\/css\/app\.css/);
    assert.equal(
      (await send("GET", UNKNOWN.toUpperCase(), { xff: "198.51.100.9" }))
        .status,
      404,
    );
  });
});

test("D6: allowed address gets the login page and the admin static files", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send }) => {
    const login = await send("GET", LOGIN, { xff: "203.0.113.4" });
    assert.equal(login.status, 200);
    assert.match(await login.text(), /name="password"/);
    const css = await send("GET", "/css/app.css", { xff: "203.0.113.4" });
    assert.equal(css.status, 200);
    assert.match(css.headers.get("content-type"), /text\/css/);
    assert.ok((await css.text()).includes(CSS_MARKER));
    const js = await send("GET", "/js/app.js", { xff: "203.0.113.4" });
    assert.equal(js.status, 200);
    assert.match(js.headers.get("content-type"), /javascript/);
    assert.ok((await js.text()).includes(JS_MARKER));
  });
});

test("TRUST_PROXY=true with a list starts and honours X-Forwarded-For", async () => {
  await withServer(
    { ADMIN_ALLOWED_IPS: "203.0.113.4", TRUST_PROXY: " True " },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.113.4" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.9" })).status,
        403,
      );
      assert.equal((await send("GET", LOGIN)).status, 403);
    },
  );
});

test("TRUST_PROXY=1 login through the proxy prints no rate-limit validation error", async () => {
  await withServer(withProxy("203.0.113.4"), async ({ send, output }) => {
    const xff = "203.0.113.4";
    const page = await send("GET", LOGIN, { xff });
    assert.equal(page.status, 200);
    const cookie = page.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const token = /name="_csrf" value="([^"]+)"/.exec(await page.text())[1];
    const res = await send("POST", "/login", {
      xff,
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: `_csrf=${token}&username=admin&password=wrong-password`,
    });
    assert.equal(res.status, 302);
    assert.ok(res.headers.get("ratelimit-limit"));
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.doesNotMatch(output.stderr, /ERR_ERL|ValidationError/);
  });
});

test("test setup ignores ADMIN_ALLOWED_IPS and TRUST_PROXY from a local .env", async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "link-splitter-dotenv-"));
  fs.writeFileSync(
    path.join(cwd, ".env"),
    "ADMIN_ALLOWED_IPS=203.0.113.4\nTRUST_PROXY=0\n",
  );
  const setupUrl = new URL("./support/setup.js", import.meta.url).href;
  const env = { ...process.env };
  for (const key of [
    "ADMIN_ALLOWED_IPS",
    "TRUST_PROXY",
    "NODE_TEST_CONTEXT",
    "NODE_OPTIONS",
  ]) {
    delete env[key];
  }
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `const s = await import(${JSON.stringify(setupUrl)}); const r = await s.request(s.app).get("/"); console.log("status " + r.status + " list " + JSON.stringify(process.env.ADMIN_ALLOWED_IPS)); process.exit(0);`,
    ],
    { cwd, env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => (stdout += d));
  child.stderr.on("data", (d) => (stderr += d));
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve("timeout");
    }, 10_000);
    child.on("exit", (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });
  assert.equal(code, 0, stderr);
  assert.match(stdout, /status 200 list ""/);
});

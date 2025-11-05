import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  ADMIN,
  app,
  db,
  request,
  csrfFrom,
  formBody,
  loginAgent,
  tokenFor,
  submitCreate,
  createValidLink,
} from "./support/setup.js";
import * as userService from "../services/user.service.js";
import * as linkService from "../services/link.service.js";
import { globalErrorHandler } from "../utils/error.handler.js";
import getRedirectUrl from "../utils/redirect.logic.js";

const admin = await loginAgent();

after(() => db.destroy());

test("bug 1: a single invalid URL is rejected", async () => {
  await submitCreate(admin, { name: "bug1", url: "notaurl", perc: "100" });
  assert.equal(await db("links").where({ name: "bug1" }).first(), undefined);
});

test("bug 2: a URL without http(s) scheme is rejected", async () => {
  await submitCreate(admin, { name: "bug2", url: "evil.com", perc: "100" });
  assert.equal(await db("links").where({ name: "bug2" }).first(), undefined);
});

test("bug 4: mutating requests without a CSRF token are refused", async () => {
  const res = await admin
    .post("/create")
    .type("form")
    .send(
      formBody({ name: "bug4", url: "https://a.example.com", perc: "100" }),
    );
  assert.equal(res.status, 403);
  assert.equal(await db("links").where({ name: "bug4" }).first(), undefined);
});

test("bug 4: the session cookie is SameSite=Lax", async () => {
  const page = await request(app).get("/");
  const res = await request(app)
    .post("/login")
    .set("Cookie", page.headers["set-cookie"] ?? [])
    .type("form")
    .send(formBody(ADMIN, csrfFrom(page.text)));
  const cookies = [].concat(res.headers["set-cookie"] ?? []);
  const session = cookies.find((c) => c.startsWith("session="));
  assert.ok(session, "login sets a session cookie");
  assert.match(session, /samesite=lax/i);
});

test("bug 6: the CSP does not allow whole shared CDNs", async () => {
  const res = await request(app).get("/");
  const csp = res.headers["content-security-policy"];
  const sources = csp.split(/[;\s]+/);
  assert.ok(!sources.includes("https://unpkg.com"));
  assert.ok(!sources.includes("https://cdn.jsdelivr.net"));
});

test("bug 7: the unused ultra-ignorant-aardvark dependency is gone", () => {
  const pkg = JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url)),
  );
  assert.ok(!("ultra-ignorant-aardvark" in pkg.dependencies));
  assert.equal(linkService.generateLink, undefined);
});

test("bug 8: GET /logout no longer logs out; POST /logout does", async () => {
  const agent = await loginAgent();
  await agent.get("/logout");
  assert.equal((await agent.get("/dashboard")).status, 200);

  const token = await tokenFor(agent);
  await agent.post("/logout").type("form").send(formBody({}, token));
  const after = await agent.get("/dashboard");
  assert.equal(after.status, 302);
  assert.equal(after.headers.location, "/");
});

test("bug 9: overlapping clicks are all counted", async () => {
  const link = await createValidLink(admin, "bug9");
  const first = await linkService.findLinkByShortId(link.short);
  const second = await linkService.findLinkByShortId(link.short);
  for (const current of [first, second]) {
    const { detailId } = getRedirectUrl(current);
    await linkService.recordClick(current.id, detailId);
  }
  const row = await db("links").where({ id: link.id }).first();
  const details = await db("url_details").where({ link_id: link.id });
  assert.equal(row.clicks, 2);
  assert.equal(
    details.reduce((sum, d) => sum + d.visits, 0),
    2,
  );
});

test("bug 9: a redirect over HTTP records the click", async () => {
  const link = await createValidLink(admin, "bug9-http", [
    "https://only.example.com",
  ]);
  const res = await request(app).get(`/${link.short}`);
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, "https://only.example.com");
  const row = await db("links").where({ id: link.id }).first();
  const [detail] = await db("url_details").where({ link_id: link.id });
  assert.equal(row.clicks, 1);
  assert.equal(detail.visits, 1);
});

test("bug 10: editing a missing link answers 404", async () => {
  const token = await tokenFor(admin);
  const res = await admin
    .post("/links/doesnotexist?_method=PUT")
    .type("form")
    .send(
      formBody({ name: "x", url: "https://a.example.com", perc: "100" }, token),
    );
  assert.equal(res.status, 404);
});

test("bug 11: renaming to a taken username flashes an error instead of a 500", async () => {
  await userService.createUser({ username: "alice", password: "alice-pass" });
  const alice = await loginAgent({ username: "alice", password: "alice-pass" });
  const token = csrfFrom((await alice.get("/settings")).text);
  const res = await alice
    .post("/reset?_method=PUT")
    .type("form")
    .send(formBody({ username: "admin", oldPassword: "alice-pass" }, token));
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, "/settings");
  assert.ok(await db("users").where({ username: "alice" }).first());
});

test("bug 12: percentages outside 0-100 are rejected", async () => {
  await submitCreate(admin, {
    name: "bug12",
    url: ["https://a.example.com", "https://b.example.com"],
    perc: ["150", "-50"],
  });
  assert.equal(await db("links").where({ name: "bug12" }).first(), undefined);
});

test("bug 13: duplicate destination URLs are rejected", async () => {
  await submitCreate(admin, {
    name: "bug13",
    url: ["https://a.example.com", "https://a.example.com"],
    perc: ["50", "50"],
  });
  assert.equal(await db("links").where({ name: "bug13" }).first(), undefined);
});

test("bug 14: a link with no destinations answers 404", async () => {
  await db("links").insert({ name: "bug14", short: "nodest1" });
  const res = await request(app).get("/nodest1");
  assert.equal(res.status, 404);
});

test("bug 15: archiving a link updates updated_at", async () => {
  const link = await createValidLink(admin, "bug15");
  await db("links")
    .where({ id: link.id })
    .update({ updated_at: "2020-01-01 00:00:00" });
  const token = await tokenFor(admin);
  await admin
    .post(`/archive/${link.short}?_method=PUT`)
    .type("form")
    .send(formBody({}, token));
  const row = await db("links").where({ id: link.id }).first();
  assert.equal(Boolean(row.is_archive), true);
  assert.notEqual(row.updated_at, "2020-01-01 00:00:00");
});

test("bug 16: new short codes fit the 8-character column", async () => {
  const link = await createValidLink(admin, "bug16");
  assert.ok(link.short.length <= 8, `short code ${link.short} is too long`);
});

test("bug 17: a short code that starts with an admin page name still redirects", async () => {
  const [row] = await db("links").insert(
    { name: "bug17", short: "createab" },
    "id",
  );
  await db("url_details").insert({
    link_id: row.id,
    url: "https://c.example.com",
    perc: 1,
  });
  const res = await request(app).get("/createab");
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, "https://c.example.com");
});

test("bug 18: the error handler delegates when headers were already sent", () => {
  let delegated;
  let statusCalled = false;
  const res = {
    headersSent: true,
    status() {
      statusCalled = true;
      return this;
    },
    render() {},
  };
  const err = new Error("late");
  globalErrorHandler(err, {}, res, (e) => {
    delegated = e;
  });
  assert.equal(delegated, err);
  assert.equal(statusCalled, false);
});

test("bug 19: listing links runs a fixed number of queries", async () => {
  for (let i = 0; i < 5; i++) await createValidLink(admin, `bug19-${i}`);
  let queries = 0;
  const count = () => queries++;
  db.on("query", count);
  try {
    await linkService.getActiveLinks();
  } finally {
    db.removeListener("query", count);
  }
  assert.ok(queries <= 2, `ran ${queries} queries`);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const loadScript = (globals = {}) => {
  const source = fs.readFileSync(
    new URL("../public/js/app.js", import.meta.url),
    "utf8",
  );
  const context = vm.createContext({
    document: {
      addEventListener() {},
      querySelector() {
        return null;
      },
    },
    window: { location: { origin: "https://x.test", host: "x.test" } },
    setTimeout,
    console,
    ...globals,
  });
  vm.runInContext(source, context);
  return context;
};

test("bug 20: copying a link uses the full origin and handles a rejected write", async () => {
  let copied;
  const context = loadScript({
    navigator: {
      clipboard: {
        writeText: async (text) => {
          copied = text;
          throw new Error("denied");
        },
      },
    },
  });
  assert.equal(typeof context.copyShortLink, "function");
  const icon = { className: "fa-regular fa-copy" };
  await assert.doesNotReject(context.copyShortLink("abc", icon));
  assert.equal(copied, "https://x.test/abc");
  assert.equal(icon.className, "fa-regular fa-copy");
});

test("bug 21: an auto split like 34/33/33 counts as even", () => {
  const context = loadScript();
  assert.equal(typeof context.isEvenSplit, "function");
  assert.equal(context.isEvenSplit([34, 33, 33]), true);
  assert.equal(context.isEvenSplit([34.00000000000001, 33, 33]), true);
  assert.equal(context.isEvenSplit([50, 50]), true);
  assert.equal(context.isEvenSplit([50, 30, 20]), false);
});

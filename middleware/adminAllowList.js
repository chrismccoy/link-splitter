import path from "node:path";
import { normalizeIp, parseEntry, matchesAny } from "../lib/ipRange.js";
import { adminPaths } from "../routes/link.routes.js";

const PUBLIC_METHODS = new Set(["GET", "HEAD"]);
const SHORT_ID_PATH = /^\/([A-Za-z0-9_-]+)\/?$/;
const RESERVED = new Set(
  [...adminPaths, "archive", "login", "reset", "delete", "css", "js"].map(
    (word) => word.toLowerCase(),
  ),
);

export const isPublicRequest = (req) => {
  if (!PUBLIC_METHODS.has(req.method)) return false;
  const match = SHORT_ID_PATH.exec(req.path);
  if (!match) return false;
  return !RESERVED.has(match[1].toLowerCase());
};

const refuseWithView = (req, res) => {
  res.render("template/forbidden");
};

export const adminAllowList = (allowed, { refuse = refuseWithView } = {}) => {
  const entries = allowed.map(parseEntry);

  return (req, res, next) => {
    if (!entries.length) return next();

    const address = normalizeIp(req.ip);
    if (matchesAny(entries, address)) return next();

    res.status(403);
    res.set("Cache-Control", "no-store");
    res.set("X-Robots-Tag", "noindex");
    return refuse(req, res, address);
  };
};

export const guardPaths = (urls, guard) => {
  const guarded = new Set(urls.map((url) => url.toLowerCase()));

  return (req, res, next) => {
    let decoded;
    try {
      decoded = decodeURIComponent(req.path);
    } catch (err) {
      return next();
    }
    let normalized = path.posix.normalize(decoded);
    if (normalized.length > 1) normalized = normalized.replace(/\/+$/, "");
    if (guarded.has(normalized.toLowerCase())) return guard(req, res, next);
    return next();
  };
};

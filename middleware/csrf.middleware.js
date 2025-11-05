import crypto from "crypto";
import { AppError } from "../utils/error.handler.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const csrfProtection = (req, res, next) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  }
  res.locals.csrfToken = req.session.csrfToken;

  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const sent = req.body?._csrf ?? req.get("x-csrf-token");
  const expected = Buffer.from(req.session.csrfToken);
  const actual = Buffer.from(typeof sent === "string" ? sent : "");
  if (
    actual.length !== expected.length ||
    !crypto.timingSafeEqual(actual, expected)
  ) {
    return next(
      new AppError(
        "Your form has expired or is invalid. Reload the page and try again.",
        403,
      ),
    );
  }
  next();
};

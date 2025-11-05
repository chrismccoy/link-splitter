import "dotenv/config";
import fs from "fs";
import express from "express";
import cookieSession from "cookie-session";
import flash from "connect-flash";
import methodOverride from "method-override";
import moment from "moment";
import helmet from "helmet";
import path from "path";
import { fileURLToPath } from "url";

import { initializeDatabase, dbPath } from "./config/database.js";
import accountSeeder from "./utils/seeder.js";
import { AppError, globalErrorHandler } from "./utils/error.handler.js";
import { csrfProtection } from "./middleware/csrf.middleware.js";
import authRoutes from "./routes/auth.routes.js";
import archiveRoutes from "./routes/archive.routes.js";
import linkRoutes from "./routes/link.routes.js";
import { parseTrustProxy } from "./config/trustProxy.js";
import { parseAllowedIps } from "./lib/ipRange.js";
import {
  adminAllowList,
  guardPaths,
  isPublicRequest,
} from "./middleware/adminAllowList.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const allowedIps = parseAllowedIps(process.env.ADMIN_ALLOWED_IPS);
const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);

if (
  allowedIps.length &&
  (trustProxy === false || (typeof trustProxy === "number" && trustProxy <= 0))
) {
  throw new Error(
    "ADMIN_ALLOWED_IPS needs TRUST_PROXY set as well, or every request looks" +
      " like it came from the proxy. Use TRUST_PROXY=1 behind one reverse" +
      " proxy, and make sure that proxy overwrites X-Forwarded-For rather" +
      " than passing the client's own value through.",
  );
}

const app = express();

app.set("trust proxy", trustProxy);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(
  helmet.contentSecurityPolicy({
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "https://cdn.tailwindcss.com",
        "https://code.jquery.com/jquery-3.5.1.min.js",
        "https://cdn.jsdelivr.net/npm/popper.js@1.16.1/dist/umd/popper.min.js",
        "https://stackpath.bootstrapcdn.com/bootstrap/4.5.2/js/bootstrap.min.js",
      ],
      styleSrc: [
        "'self'",
        "https://cdnjs.cloudflare.com",
        "https://fonts.googleapis.com",
        "'unsafe-inline'",
      ],
      fontSrc: [
        "'self'",
        "https://cdnjs.cloudflare.com",
        "https://fonts.gstatic.com",
      ],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
    },
  }),
);

const adminGuard = adminAllowList(allowedIps);

app.use((req, res, next) =>
  isPublicRequest(req) ? next() : adminGuard(req, res, next),
);

app.use(guardPaths(["/css/app.css", "/js/app.js"], adminGuard));

app.use(express.static(path.join(__dirname, "public")));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride("_method"));

app.use(
  cookieSession({
    name: "session",
    keys: [process.env.SECRET_KEY],
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: "lax",
  }),
);

app.use(flash());

app.use((req, res, next) => {
  res.locals.currentUser = req.session.user;
  res.locals.error = req.flash("error");
  res.locals.success = req.flash("success");
  res.locals.moment = moment;
  next();
});

app.use(csrfProtection);

app.use("/", authRoutes);
app.use("/archive", archiveRoutes);
app.use("/", linkRoutes);

app.all("*", (req, res, next) => {
  next(
    new AppError(
      `The requested URL ${req.originalUrl} was not found on this server.`,
      404,
    ),
  );
});

app.use(globalErrorHandler);

const PORT = process.env.PORT || 3001;

const startServer = async () => {
  if (!process.env.SECRET_KEY) {
    console.error(
      "SECRET_KEY is not set. Set it in the environment or .env and restart.",
    );
    process.exit(1);
  }

  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    await initializeDatabase();
    console.log("Database initialized successfully.");

    await accountSeeder();

    app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

const isEntryFile = () => {
  const entry = process.argv[1];
  if (!entry) return false;
  for (const candidate of [entry, `${entry}.js`]) {
    if (fs.existsSync(candidate) && fs.realpathSync(candidate) === __filename)
      return true;
  }
  return false;
};

if (isEntryFile()) {
  startServer();
}

export default app;

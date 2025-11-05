import knex from "knex";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const dbPath = process.env.DB_FILE
  ? path.resolve(process.env.DB_FILE)
  : path.join(path.resolve(__dirname, ".."), "db", "database.sqlite");

const knexConfig = {
  client: "better-sqlite3",
  connection: {
    filename: dbPath,
  },
  useNullAsDefault: true,
  migrations: {
    directory: path.join(__dirname, "../migrations"),
  },
};

const db = knex(knexConfig);

export const initializeDatabase = async () => {
  try {
    await db.migrate.latest();
  } catch (error) {
    console.error("Failed to apply database migrations:", error);
    throw error;
  }
};

export default db;

import { neon } from "@neondatabase/serverless";

let _sql = null;
export function sql() {
  if (!_sql) _sql = neon(process.env.DATABASE_URL);
  return _sql;
}

let schemaReady = null;
export function ensureSchema() {
  if (!schemaReady) {
    const s = sql();
    schemaReady = (async () => {
      await s`CREATE TABLE IF NOT EXISTS emily_bookings (
        id SERIAL PRIMARY KEY,
        service TEXT NOT NULL,
        client_name TEXT NOT NULL,
        client_phone TEXT NOT NULL,
        client_email TEXT,
        start_ts TIMESTAMPTZ NOT NULL,
        end_ts TIMESTAMPTZ NOT NULL,
        status TEXT NOT NULL DEFAULT 'booked',
        cancel_token TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await s`ALTER TABLE emily_bookings ADD COLUMN IF NOT EXISTS lang TEXT NOT NULL DEFAULT 'he'`;
      await s`CREATE INDEX IF NOT EXISTS emily_bookings_start_idx
        ON emily_bookings (start_ts) WHERE status = 'booked'`;
      // Hard guarantee against double booking: no two 'booked' rows may overlap.
      // Uses a GiST exclusion constraint over the time range; best-effort so a
      // missing extension never blocks the API from starting.
      try {
        await s`CREATE EXTENSION IF NOT EXISTS btree_gist`;
        await s`DO $$ BEGIN
          BEGIN
            ALTER TABLE emily_bookings
              ADD CONSTRAINT emily_no_overlap
              EXCLUDE USING gist (tstzrange(start_ts, end_ts) WITH &&)
              WHERE (status = 'booked');
          EXCEPTION WHEN duplicate_object THEN NULL;
          END;
        END $$`;
      } catch (e) {
        console.error("exclusion constraint not installed:", e && e.message);
      }
    })();
  }
  return schemaReady;
}

export function applyCors(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.status(204).end(); return true; }
  return false;
}

export async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks).toString("utf8");
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
}

export function adminOk(code) {
  const want = process.env.EMILY_ADMIN_CODE || "";
  return typeof code === "string" && code.length > 0 && code === want;
}

export function cleanStr(v, max) {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, max);
}

export function newToken() {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  let t = "";
  for (let i = 0; i < 24; i++) t += abc[Math.floor(Math.random() * abc.length)];
  return t;
}

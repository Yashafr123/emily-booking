import { sql, ensureSchema, applyCors } from "./_db.js";

// One booking, for the client's "my bookings" view. Needs id + cancel token.
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  try {
    await ensureSchema();
    const id = Number((req.query && req.query.id) || 0);
    const token = (req.query && req.query.token) || "";
    if (!id || !token) { res.status(400).json({ error: "bad_request" }); return; }
    const s = sql();
    const rows = await s`SELECT id, service, client_name, start_ts, end_ts, status
      FROM emily_bookings WHERE id = ${id} AND cancel_token = ${token}`;
    if (!rows.length) { res.status(404).json({ error: "not_found" }); return; }
    const r = rows[0];
    res.status(200).json({
      id: r.id, service: r.service, name: r.client_name,
      start: r.start_ts, end: r.end_ts, status: r.status,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error" });
  }
}

import { sql, ensureSchema, applyCors, readBody, adminOk } from "./_db.js";
import { mailBookingCancelled } from "./_mail.js";

// Emily's panel: list upcoming bookings, cancel any of them. Guarded by the admin code.
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  try {
    await ensureSchema();
    const s = sql();
    if (req.method === "GET") {
      const code = (req.query && req.query.code) || "";
      if (!adminOk(code)) { res.status(403).json({ error: "forbidden" }); return; }
      const rows = await s`SELECT id, service, client_name, client_phone, client_email,
          start_ts, end_ts, status, created_at
        FROM emily_bookings
        WHERE start_ts >= now() - interval '1 day'
        ORDER BY start_ts`;
      res.status(200).json({
        bookings: rows.map((r) => ({
          id: r.id, service: r.service, name: r.client_name, phone: r.client_phone,
          email: r.client_email, start: r.start_ts, end: r.end_ts, status: r.status,
        })),
      });
      return;
    }
    if (req.method === "POST") {
      const body = await readBody(req);
      if (!adminOk(body.code)) { res.status(403).json({ error: "forbidden" }); return; }
      if (body.action === "cancel") {
        const id = Number(body.id);
        const rows = await s`UPDATE emily_bookings SET status = 'cancelled'
          WHERE id = ${id} AND status = 'booked'
          RETURNING service, client_name, client_phone, client_email, start_ts, end_ts, lang`;
        if (!rows.length) { res.status(404).json({ error: "not_found" }); return; }
        const r = rows[0];
        // Emily cancelled it herself in the panel — only the client is emailed.
        await mailBookingCancelled({
          service: r.service, name: r.client_name, phone: r.client_phone,
          email: r.client_email, start: r.start_ts, end: r.end_ts, lang: r.lang,
        }, { owner: false });
        res.status(200).json({ ok: true });
        return;
      }
      res.status(400).json({ error: "unknown_action" });
      return;
    }
    res.status(405).json({ error: "method" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error" });
  }
}

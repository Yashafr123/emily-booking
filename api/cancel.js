import { sql, ensureSchema, applyCors, readBody } from "./_db.js";
import { mailBookingCancelled } from "./_mail.js";

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") { res.status(405).json({ error: "method" }); return; }
  try {
    await ensureSchema();
    const body = await readBody(req);
    const id = Number(body.id);
    const token = typeof body.token === "string" ? body.token : "";
    if (!id || !token) { res.status(400).json({ error: "bad_request" }); return; }
    const s = sql();
    const rows = await s`UPDATE emily_bookings SET status = 'cancelled'
      WHERE id = ${id} AND cancel_token = ${token} AND status = 'booked'
      RETURNING service, client_name, client_phone, client_email, start_ts, end_ts, lang`;
    if (!rows.length) { res.status(404).json({ error: "not_found" }); return; }
    const r = rows[0];
    await mailBookingCancelled({
      service: r.service, name: r.client_name, phone: r.client_phone,
      email: r.client_email, start: r.start_ts, end: r.end_ts, lang: r.lang,
    });
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error" });
  }
}

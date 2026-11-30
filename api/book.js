import { sql, ensureSchema, applyCors, readBody, cleanStr, newToken } from "./_db.js";
import { mailBookingCreated } from "./_mail.js";
import {
  SERVICES, WORK_DAYS, OPEN_TIME, CLOSE_TIME, SLOT_STEP_MIN,
  weekdayOf, todayInTz, minutesOf,
} from "./_services.js";

// Is `start` a legitimate slot for this service? Returns end Date or null.
function slotEnd(start, svc) {
  // Work in Jerusalem wall-clock terms.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(start);
  const g = (t) => parts.find((p) => p.type === t).value;
  const dateStr = `${g("year")}-${g("month")}-${g("day")}`;
  if (dateStr < todayInTz()) return null;
  if (!WORK_DAYS.includes(weekdayOf(dateStr))) return null;
  const mins = Number(g("hour")) * 60 + Number(g("minute"));
  if (mins < minutesOf(OPEN_TIME)) return null;
  if ((mins - minutesOf(OPEN_TIME)) % SLOT_STEP_MIN !== 0) return null;
  if (mins + svc.minutes > minutesOf(CLOSE_TIME)) return null;
  if (start.getTime() <= Date.now()) return null;
  return new Date(start.getTime() + svc.minutes * 60000);
}

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") { res.status(405).json({ error: "method" }); return; }
  try {
    await ensureSchema();
    const body = await readBody(req);
    const svc = SERVICES[body.service];
    if (!svc) { res.status(400).json({ error: "unknown_service" }); return; }
    const name = cleanStr(body.name, 80);
    const phone = cleanStr(body.phone, 30);
    const email = cleanStr(body.email, 120);
    const lang = body.lang === "ru" ? "ru" : "he";
    if (name.length < 2) { res.status(400).json({ error: "name_required" }); return; }
    if (phone.replace(/\D/g, "").length < 9) { res.status(400).json({ error: "phone_invalid" }); return; }

    const start = new Date(body.start);
    if (isNaN(start.getTime())) { res.status(400).json({ error: "bad_start" }); return; }
    const end = slotEnd(start, svc);
    if (!end) { res.status(400).json({ error: "slot_not_offered" }); return; }

    const s = sql();
    const token = newToken();
    let rows;
    try {
      rows = await s`INSERT INTO emily_bookings
          (service, client_name, client_phone, client_email, start_ts, end_ts, cancel_token, lang)
        SELECT ${svc.key}, ${name}, ${phone}, ${email || null},
               ${start.toISOString()}, ${end.toISOString()}, ${token}, ${lang}
        WHERE NOT EXISTS (
          SELECT 1 FROM emily_bookings
          WHERE status = 'booked'
            AND start_ts < ${end.toISOString()} AND end_ts > ${start.toISOString()})
        RETURNING id`;
    } catch (e) {
      // Exclusion-constraint violation = someone took the slot a moment ago.
      if (e && (e.code === "23P01" || /emily_no_overlap/.test(String(e.message || "")))) {
        res.status(409).json({ error: "slot_taken" }); return;
      }
      throw e;
    }
    if (!rows.length) { res.status(409).json({ error: "slot_taken" }); return; }

    await mailBookingCreated({
      service: svc.key, name, phone, email: email || null,
      start: start.toISOString(), end: end.toISOString(), lang,
    });

    res.status(200).json({
      ok: true,
      id: rows[0].id,
      cancelToken: token,
      service: svc.key,
      start: start.toISOString(),
      end: end.toISOString(),
      price: svc.price,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error" });
  }
}

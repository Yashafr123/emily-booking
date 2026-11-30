import { sql, ensureSchema, applyCors } from "./_db.js";
import {
  SERVICES, WORK_DAYS, OPEN_TIME, CLOSE_TIME, SLOT_STEP_MIN,
  BOOKING_HORIZON_DAYS, weekdayOf, addDays, todayInTz, jerusalemToUtc, minutesOf,
} from "./_services.js";

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  try {
    await ensureSchema();
    const svcKey = (req.query && req.query.service) || "";
    const svc = SERVICES[svcKey];
    if (!svc) { res.status(400).json({ error: "unknown_service" }); return; }

    const s = sql();
    const now = new Date();
    const today = todayInTz(now);
    const horizonEnd = addDays(today, BOOKING_HORIZON_DAYS);
    const winStart = jerusalemToUtc(today, "00:00");
    const winEnd = jerusalemToUtc(horizonEnd, "23:59");

    const rows = await s`SELECT start_ts, end_ts FROM emily_bookings
      WHERE status = 'booked' AND start_ts < ${winEnd.toISOString()} AND end_ts > ${winStart.toISOString()}
      ORDER BY start_ts`;
    const busy = rows.map((r) => [new Date(r.start_ts).getTime(), new Date(r.end_ts).getTime()]);

    const openMin = minutesOf(OPEN_TIME);
    const closeMin = minutesOf(CLOSE_TIME);
    const days = [];
    for (let i = 0; i <= BOOKING_HORIZON_DAYS; i++) {
      const date = addDays(today, i);
      if (!WORK_DAYS.includes(weekdayOf(date))) continue;
      const slots = [];
      for (let t = openMin; t + svc.minutes <= closeMin; t += SLOT_STEP_MIN) {
        const hh = String(Math.floor(t / 60)).padStart(2, "0");
        const mm = String(t % 60).padStart(2, "0");
        const start = jerusalemToUtc(date, `${hh}:${mm}`);
        if (start.getTime() <= now.getTime()) continue; // in the past
        const end = start.getTime() + svc.minutes * 60000;
        const clash = busy.some(([bs, be]) => start.getTime() < be && end > bs);
        if (!clash) slots.push(start.toISOString());
      }
      days.push({ date, weekday: weekdayOf(date), slots });
    }
    res.status(200).json({ service: svcKey, days });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error" });
  }
}

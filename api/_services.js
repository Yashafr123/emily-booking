// Emily's business configuration — single source of truth for the API and the site.
// Data from Emily via Yasha, 2026-11-07. Closing hour 21:00 is an ASSUMPTION to confirm.
export const TZ = "Asia/Jerusalem";

export const SERVICES = {
  refill:   { key: "refill",   he: "מילוי",             ru: "Коррекция (милуй)",   price: 100, minutes: 150 },
  building: { key: "building", he: "בניית ציפורניים",   ru: "Наращивание ногтей", price: 120, minutes: 240 },
  feet:     { key: "feet",     he: "רגליים",            ru: "Педикюр (ноги)",     price: 30,  minutes: 60  },
};

// Working days in JS weekday numbers (0=Sun..6=Sat): Monday, Tuesday, Wednesday.
export const WORK_DAYS = [1, 2, 3];
export const OPEN_TIME = "15:00";
export const CLOSE_TIME = "21:00"; // assumption — Emily to confirm
export const SLOT_STEP_MIN = 30;
export const BOOKING_HORIZON_DAYS = 21;

export const OWNER = {
  name: "Emily",
  phone: "+972538547092",
  email: "emilybakumenko@gmail.com",
  cityHe: "כרמיאל",
  cityRu: "Кармиэль",
};

// --- Jerusalem-time helpers -------------------------------------------------
// Weekday (0=Sun..6=Sat) of a YYYY-MM-DD calendar date — timezone independent.
export function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * 86400000);
  const p = (x) => String(x).padStart(2, "0");
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
}

// Today's date in Asia/Jerusalem as YYYY-MM-DD.
export function todayInTz(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const g = (t) => parts.find((p) => p.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}

// Convert a Jerusalem local date+time ("YYYY-MM-DD", "HH:MM") to a UTC Date.
export function jerusalemToUtc(dateStr, hhmm) {
  const [y, mo, d] = dateStr.split("-").map(Number);
  const [hh, mi] = hhmm.split(":").map(Number);
  let guess = Date.UTC(y, mo - 1, d, hh, mi);
  // Find the zone offset at the guessed instant, then correct once.
  for (let i = 0; i < 2; i++) {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: TZ, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    const parts = dtf.formatToParts(new Date(guess));
    const g = (t) => Number(parts.find((p) => p.type === t).value);
    const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
    const offset = asUtc - guess; // how far Jerusalem is ahead of the guessed instant
    const target = Date.UTC(y, mo - 1, d, hh, mi);
    const corrected = target - offset;
    if (corrected === guess) break;
    guess = corrected;
  }
  return new Date(guess);
}

export function minutesOf(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

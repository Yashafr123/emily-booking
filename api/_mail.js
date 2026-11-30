import nodemailer from "nodemailer";
import { SERVICES, OWNER } from "./_services.js";

// Booking emails: a notice to Emily about every new/cancelled booking, and a
// confirmation to the client (in the language she used on the site).
// Config via env: MAIL_USER + MAIL_PASS (Gmail app password) send via Gmail SMTP;
// EMILY_NOTIFY_EMAIL overrides Emily's inbox (used for the first live test);
// MAIL_TRANSPORT=stream captures mail to the log instead of sending (local tests).
// If mail is not configured, sending is skipped silently — a booking never
// fails because of email.

const TZ = "Asia/Jerusalem";
const SITE = process.env.SITE_URL || "https://emily-booking.vercel.app";

function transporter() {
  if (process.env.MAIL_TRANSPORT === "stream") {
    return nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
  }
  const user = process.env.MAIL_USER;
  const pass = process.env.MAIL_PASS;
  if (!user || !pass) return null;
  return nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
  });
}

function fmt(iso, locale) {
  const d = new Date(iso);
  return {
    date: new Intl.DateTimeFormat(locale, {
      timeZone: TZ, weekday: "long", day: "numeric", month: "long",
    }).format(d),
    time: new Intl.DateTimeFormat(locale, {
      timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(d),
  };
}

async function send(mail) {
  const t = transporter();
  if (!t) { console.log("mail skipped (not configured):", mail.subject); return false; }
  try {
    const info = await t.sendMail({
      from: `"Emily — מניקור" <${process.env.MAIL_USER || "emily-booking@example.com"}>`,
      ...mail,
    });
    if (info && info.message) console.log("mail (stream):\n" + info.message.toString());
    return true;
  } catch (e) {
    console.error("mail failed:", e && e.message);
    return false;
  }
}

function emilyInbox() {
  return process.env.EMILY_NOTIFY_EMAIL || OWNER.email;
}

export async function mailBookingCreated(b) {
  const svc = SERVICES[b.service] || { he: b.service, ru: b.service, price: "" };
  const a = fmt(b.start, "he-IL");
  const ae = fmt(b.end, "he-IL");
  await send({
    to: emilyInbox(),
    subject: `תור חדש: ${svc.he} — ${a.date}, ${a.time}`,
    text: [
      "תור חדש נקבע באתר:",
      `שירות: ${svc.he}`,
      `לקוחה: ${b.name}`,
      `טלפון: ${b.phone}`,
      `אימייל: ${b.email || "—"}`,
      `מתי: ${a.date}, ${a.time}–${ae.time}`,
      `מחיר: ₪${svc.price}`,
      "",
      `לכל התורים: ${SITE} (ניהול)`,
    ].join("\n"),
  });

  if (b.email) {
    const ru = b.lang === "ru";
    const f = fmt(b.start, ru ? "ru-RU" : "he-IL");
    const fe = fmt(b.end, ru ? "ru-RU" : "he-IL");
    const text = ru
      ? [
          `Здравствуйте, ${b.name}!`,
          "Вы записаны к Эмили. Детали записи:",
          `Услуга: ${svc.ru}`,
          `Когда: ${f.date}, ${f.time}–${fe.time}`,
          `Цена: ₪${svc.price} (оплата на месте, наличными)`,
          `Город: ${OWNER.cityRu}. Точный адрес уточняйте по телефону: ${OWNER.phone}`,
          "",
          `Ваши записи и отмена: ${SITE}`,
        ].join("\n")
      : [
          `שלום ${b.name}!`,
          "התור שלך אצל אמילי נקבע. פרטי התור:",
          `שירות: ${svc.he}`,
          `מתי: ${f.date}, ${f.time}–${fe.time}`,
          `מחיר: ₪${svc.price} (התשלום במקום, במזומן)`,
          `עיר: ${OWNER.cityHe}. לכתובת מדויקת: ${OWNER.phone}`,
          "",
          `התורים שלך וביטול: ${SITE}`,
        ].join("\n");
    await send({
      to: b.email,
      subject: ru ? `Вы записаны — ${svc.ru}` : `התור שלך נקבע — ${svc.he}`,
      text,
    });
  }
}

export async function mailBookingCancelled(b, { owner = true } = {}) {
  const svc = SERVICES[b.service] || { he: b.service, ru: b.service, price: "" };
  const a = fmt(b.start, "he-IL");
  const ae = fmt(b.end, "he-IL");
  if (owner) {
    await send({
      to: emilyInbox(),
      subject: `תור בוטל: ${svc.he} — ${a.date}, ${a.time}`,
      text: [
        "תור בוטל:",
        `שירות: ${svc.he}`,
        `לקוחה: ${b.name}`,
        `טלפון: ${b.phone}`,
        `מתי היה: ${a.date}, ${a.time}–${ae.time}`,
        "",
        `לכל התורים: ${SITE} (ניהול)`,
      ].join("\n"),
    });
  }

  if (b.email) {
    const ru = b.lang === "ru";
    const f = fmt(b.start, ru ? "ru-RU" : "he-IL");
    const fe = fmt(b.end, ru ? "ru-RU" : "he-IL");
    const text = ru
      ? [
          `Здравствуйте, ${b.name}!`,
          "Ваша запись к Эмили отменена:",
          `Услуга: ${svc.ru}`,
          `Было: ${f.date}, ${f.time}–${fe.time}`,
          "",
          `Записаться заново: ${SITE}`,
        ].join("\n")
      : [
          `שלום ${b.name}!`,
          "התור שלך אצל אמילי בוטל:",
          `שירות: ${svc.he}`,
          `היה: ${f.date}, ${f.time}–${fe.time}`,
          "",
          `לקביעת תור חדש: ${SITE}`,
        ].join("\n");
    await send({
      to: b.email,
      subject: ru ? `Ваша запись отменена — ${svc.ru}` : `התור שלך בוטל — ${svc.he}`,
      text,
    });
  }
}

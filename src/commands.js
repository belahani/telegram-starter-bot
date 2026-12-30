
import { GoogleGenAI } from "@google/genai";
import AdmZip from "adm-zip";
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns/promises";
import net from "node:net";
import https from "node:https";
import crypto from "node:crypto";

const OWNER = String(process.env.OWNER_ID || "");
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const API_KEY = process.env.GEMINI_API_KEY || "";
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

const DATA = "/data/anubis";
fs.mkdirSync(DATA, { recursive: true });

const DB_FILE = path.join(DATA, "database.json");

let db = {
  users: {},
  blocked: [],
  maintenance: false,
  scans: []
};

try {
  db = {
    ...db,
    ...JSON.parse(fs.readFileSync(DB_FILE, "utf8"))
  };
} catch {}

function save() {
  const temp = DB_FILE + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
}

function isOwner(ctx) {
  return OWNER && String(ctx.from?.id) === OWNER;
}

async function askAI(question) {
  if (!API_KEY || !ai) {
    return "خطأ: لم يتم ضبط GEMINI_API_KEY في FadeHost.";
  }

  try {
    const result = await ai.models.generateContent({
      model: MODEL,
      contents: question,
      config: {
        systemInstruction: `
أنت ANUBIS-EG، مساعد متخصص في:
Linux وKali وTermux وPython وJavaScript
Android وAPK وReverse Engineering
Network Security وWeb Security وAPI Security
Code Review وVulnerability Analysis.

أجب باللغة العربية المصرية الواضحة.
اشرح الخطوات عمليًا.
لا تخترع نتائج فحص.
فرّق بين الثغرات المؤكدة والمؤشرات المحتملة.
قدّم حلولًا لإصلاح المشاكل.
ساعد في الاختبارات الأمنية المصرح بها فقط.
`
      }
    });

    return result.text || "لم يرجع Gemini إجابة.";

  } catch (error) {
    console.error("Gemini error:", error);

    const message = String(error.message || error);

    if (message.includes("404") || message.includes("NOT_FOUND")) {
      return "موديل Gemini غير متاح. راجع GEMINI_MODEL في إعدادات FadeHost.";
    }

    if (message.includes("429")) {
      return "تم تجاوز حد طلبات Gemini مؤقتًا. حاول بعد قليل.";
    }

    if (message.includes("403")) {
      return "مفتاح Gemini غير مصرح له باستخدام هذا الموديل.";
    }

    return "حدث خطأ أثناء الاتصال بـ Gemini: " + message.slice(0, 300);
  }
}

function validPublicIPv4(ip) {
  if (net.isIP(ip) !== 4) return false;

  const [a,b] = ip.split(".").map(Number);

  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 203 && b === 0)
  );
}

async function resolvePublicHost(host) {
  const records = net.isIP(host)
    ? [{ address: host }]
    : await dns.lookup(host, { all: true });

  if (!records.length || records.some(r => !validPublicIPv4(r.address))) {
    throw new Error("العنوان غير عام أو غير مسموح.");
  }

  return records[0].address;
}

function checkHTTPS(url, ip) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: "HEAD",
      timeout: 7000,
      lookup: (_host, _opts, cb) => cb(null, ip, 4),
      servername: new URL(url).hostname,
      headers: { "User-Agent": "ANUBIS-EG/3.1" }
    }, res => {
      res.resume();
      resolve({
        status: res.statusCode,
        headers: res.headers
      });
    });

    req.on("timeout", () => req.destroy(new Error("Timeout")));
    req.on("error", reject);
    req.end();
  });
}

async function scanWebsite(raw) {
  const url = new URL(raw);

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443")
  ) {
    throw new Error("استخدم HTTPS على المنفذ 443.");
  }

  const ip = await resolvePublicHost(url.hostname);
  const result = await checkHTTPS(url, ip);

  const checks = [
    ["HSTS", "strict-transport-security"],
    ["CSP", "content-security-policy"],
    ["X-Content-Type-Options", "x-content-type-options"],
    ["Referrer-Policy", "referrer-policy"],
    ["Permissions-Policy", "permissions-policy"]
  ].map(([name, key]) => ({
    name,
    present: Boolean(result.headers[key])
  }));

  return { ip, status: result.status, checks };
}

const PORTS = [22, 80, 443, 8080, 8443];

function checkPort(host, port) {
  return new Promise(resolve => {
    const socket = new net.Socket();
    let finished = false;

    const done = result => {
      if (finished) return;
      finished = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(1200);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
    socket.connect(port, host);
  });
}

async function scanNetwork(host) {
  const ip = await resolvePublicHost(host);

  const results = await Promise.all(
    PORTS.map(async port => ({
      port,
      open: await checkPort(ip, port)
    }))
  );

  return { ip, ports: results };
}

function analyzeAPK(buffer) {
  if (buffer.length < 4 || buffer.subarray(0, 2).toString() !== "PK") {
    throw new Error("الملف ليس APK/ZIP صالحًا.");
  }

  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();

  if (entries.length > 20000) {
    throw new Error("عدد ملفات الأرشيف أكبر من الحد.");
  }

  const names = entries.map(x => x.entryName);

  const manifest = zip.getEntry("AndroidManifest.xml");

  return {
    files: entries.length,
    dex: names.filter(x => /^classes\d*\.dex$/.test(x)).length,
    native: names.filter(x => x.endsWith(".so")).length,
    manifest: Boolean(manifest),
    sha256: crypto.createHash("sha256").update(buffer).digest("hex")
  };
}

function analyzeSource(code) {
  const rules = [
    ["استخدام eval", /\beval\s*\(/g],
    ["تنفيذ أوامر النظام", /\b(exec|execSync|spawn)\s*\(/g],
    ["إعداد TLS غير آمن", /rejectUnauthorized\s*:\s*false/g],
    ["كلمة مرور أو مفتاح محتمل",
      /(api_key|secret|password|token)\s*[:=]\s*["'][^"']+["']/ig],
    ["استعلام SQL مبني مباشرة",
      /(?:SELECT|INSERT|UPDATE|DELETE)[\s\S]{0,100}\+/ig]
  ];

  const findings = [];

  for (const [name, regex] of rules) {
    let match;

    while ((match = regex.exec(code)) !== null) {
      findings.push({
        name,
        line: code.slice(0, match.index).split("\n").length
      });
    }
  }

  return findings.slice(0, 50);
}

export function registerCommands(bot) {

  bot.use(async (ctx, next) => {
    if (!ctx.from) return;

    const id = String(ctx.from.id);

    db.users[id] ||= {
      id,
      username: ctx.from.username || "",
      firstSeen: new Date().toISOString()
    };

    if (db.blocked.includes(id)) {
      return ctx.reply("تم حظر وصولك.");
    }

    if (db.maintenance && !isOwner(ctx)) {
      return ctx.reply("البوت تحت الصيانة.");
    }

    save();
    await next();
  });

  bot.command("start", ctx =>
    ctx.reply(
      "🦂 ANUBIS-EG V3\n\nاختر الخدمة:",
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "🌐 فحص موقع", callback_data: "site" },
              { text: "📡 فحص شبكة", callback_data: "network" }
            ],
            [
              { text: "📦 تحليل APK", callback_data: "apk" },
              { text: "💻 تحليل كود", callback_data: "code" }
            ],
            [
              { text: "🧠 الذكاء الاصطناعي", callback_data: "ai" },
              { text: "❓ المساعدة", callback_data: "help" }
            ]
          ]
        }
      }
    )
  );

  bot.command("help", ctx =>
    ctx.reply(
      "/site https://example.com\n" +
      "/ports example.com\n" +
      "/admin\n/stats\n/users\n" +
      "ارفع APK أو ملف كود للتحليل."
    )
  );

  bot.command("id", ctx =>
    ctx.reply(`ID: ${ctx.from.id}`)
  );

  bot.command("site", async ctx => {
    try {
      if (!ctx.match.trim()) {
        return ctx.reply("اكتب /site https://example.com");
      }

      await ctx.reply("جارٍ فحص الموقع...");
      const result = await scanWebsite(ctx.match.trim());

      db.scans.push({
        type: "website",
        user: String(ctx.from.id),
        date: new Date().toISOString(),
        result
      });

      save();

      await ctx.reply(
        `🌐 SITE REPORT\nIP: ${result.ip}\nHTTP: ${result.status}\n\n` +
        result.checks.map(x =>
          `${x.present ? "✅" : "❌"} ${x.name}`
        ).join("\n") +
        "\n\nفحص إعدادات حماية أولي فقط."
      );

    } catch (e) {
      await ctx.reply(`خطأ: ${e.message}`);
    }
  });

  bot.command("ports", async ctx => {
    try {
      const host = ctx.match.trim();

      if (!host) return ctx.reply("اكتب /ports example.com");

      await ctx.reply("جارٍ فحص المنافذ المحددة...");
      const result = await scanNetwork(host);

      db.scans.push({
        type: "network",
        user: String(ctx.from.id),
        date: new Date().toISOString(),
        result
      });

      save();

      await ctx.reply(
        `📡 NETWORK REPORT\nIP: ${result.ip}\n\n` +
        result.ports.map(x =>
          `${x.open ? "🟢" : "⚪"} ${x.port}/tcp`
        ).join("\n")
      );

    } catch (e) {
      await ctx.reply(`خطأ: ${e.message}`);
    }
  });

  bot.on("message:document", async ctx => {
    const doc = ctx.message.document;
    const filename = doc.file_name || "unknown";
    const ext = path.extname(filename).toLowerCase();

    if (doc.file_size > 8 * 1024 * 1024) {
      return ctx.reply("الحد الأقصى 8MB.");
    }

    if (![
      ".apk", ".js", ".py", ".txt",
      ".json", ".java", ".kt", ".xml"
    ].includes(ext)) {
      return ctx.reply("نوع الملف غير مدعوم.");
    }

    await ctx.reply("جارٍ تحليل الملف...");

    try {
      const file = await ctx.getFile();

      const response = await fetch(
        `https://api.telegram.org/file/bot${TOKEN}/${file.file_path}`
      );

      if (!response.ok) throw new Error("تعذر تنزيل الملف.");

      const buffer = Buffer.from(await response.arrayBuffer());

      if (buffer.length > 8 * 1024 * 1024) {
        throw new Error("حجم الملف أكبر من الحد.");
      }

      if (ext === ".apk") {
        const result = analyzeAPK(buffer);

        db.scans.push({
          type: "apk",
          user: String(ctx.from.id),
          date: new Date().toISOString(),
          result
        });

        save();

        await ctx.reply(
          `📦 APK REPORT\n` +
          `Files: ${result.files}\n` +
          `DEX: ${result.dex}\n` +
          `Native libraries: ${result.native}\n` +
          `Manifest: ${result.manifest}\n` +
          `SHA256: ${result.sha256}\n\n` +
          "تحليل بنية أولي، وليس تحليلًا كاملًا للسلوك."
        );

      } else {
        const findings = analyzeSource(buffer.toString("utf8"));

        db.scans.push({
          type: "code",
          user: String(ctx.from.id),
          date: new Date().toISOString(),
          result: findings
        });

        save();

        await ctx.reply(
          `💻 CODE AUDIT\n\n` +
          (findings.map(x =>
            `${x.name} — السطر ${x.line}`
          ).join("\n") || "لا توجد أنماط مطابقة.") +
          "\n\nالنتائج مؤشرات تحتاج مراجعة."
        );
      }

    } catch (e) {
      await ctx.reply(`خطأ: ${e.message}`);
    }
  });

  bot.on("message:text", async ctx => {
    if (ctx.message.text.startsWith("/")) return;

    try {
      await ctx.reply("🧠 ANUBIS يفكر...");

      const answer = await askAI(ctx.message.text);

      for (let i = 0; i < answer.length; i += 3900) {
        await ctx.reply(answer.slice(i, i + 3900));
      }

    } catch (e) {
      await ctx.reply(`خطأ AI: ${e.message}`);
    }
  });

  bot.command("admin", ctx => {
    if (!isOwner(ctx)) return ctx.reply("غير مصرح.");

    ctx.reply(
      "/stats\n/users\n/ban ID\n/unban ID\n" +
      "/maintenance on\n/maintenance off"
    );
  });

  bot.command("stats", ctx => {
    if (!isOwner(ctx)) return ctx.reply("غير مصرح.");

    ctx.reply(
      `Users: ${Object.keys(db.users).length}\n` +
      `Blocked: ${db.blocked.length}\n` +
      `Scans: ${db.scans.length}\n` +
      `Maintenance: ${db.maintenance}`
    );
  });

  bot.command("users", ctx => {
    if (!isOwner(ctx)) return ctx.reply("غير مصرح.");

    const list = Object.values(db.users).slice(-30);

    ctx.reply(
      list.map(u => `${u.id} @${u.username || "-"}`).join("\n") ||
      "لا يوجد مستخدمون."
    );
  });

  bot.command("ban", ctx => {
    if (!isOwner(ctx)) return ctx.reply("غير مصرح.");

    const id = ctx.match.trim();

    if (!/^\d+$/.test(id) || id === OWNER) {
      return ctx.reply("استخدم /ban USER_ID");
    }

    if (!db.blocked.includes(id)) db.blocked.push(id);

    save();
    ctx.reply("تم الحظر.");
  });

  bot.command("unban", ctx => {
    if (!isOwner(ctx)) return ctx.reply("غير مصرح.");

    const id = ctx.match.trim();

    db.blocked = db.blocked.filter(x => x !== id);

    save();
    ctx.reply("تم رفع الحظر.");
  });

  bot.command("maintenance", ctx => {
    if (!isOwner(ctx)) return ctx.reply("غير مصرح.");

    const value = ctx.match.trim();

    if (!["on", "off"].includes(value)) {
      return ctx.reply("استخدم on أو off.");
    }

    db.maintenance = value === "on";
    save();

    ctx.reply(`Maintenance: ${value}`);
  });

  bot.callbackQuery("help", async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.reply("/site URL\n/ports DOMAIN\nارفع APK أو كود.");
  });

  bot.callbackQuery("site", async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.reply("استخدم /site https://example.com");
  });

  bot.callbackQuery("network", async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.reply("استخدم /ports example.com");
  });

  bot.callbackQuery("apk", async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.reply("ارفع APK هنا.");
  });

  bot.callbackQuery("code", async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.reply("ارفع ملف الكود هنا.");
  });

  bot.callbackQuery("ai", async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.reply("اكتب سؤالك.");
  });
}

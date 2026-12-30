
import { InlineKeyboard } from "grammy";

const GEMINI_KEY =
  process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_API_KEY;

const MODEL = "gemini-3.5-flash-lite";

const histories = new Map();
const lastRequest = new Map();

const SYSTEM = `
أنت ANUBIS-EG، مساعد ذكاء اصطناعي عربي شامل ومتخصص.

تخصصاتك:
1. Linux و Kali Linux و Termux.
2. Python و JavaScript و Node.js و C و C++ و Java.
3. البرمجة وتصحيح الأخطاء وشرح الأكواد.
4. الشبكات و TCP/IP و DNS و HTTP و Nmap.
5. الأمن السيبراني والاختبار الأخلاقي.
6. تحليل الثغرات بشكل دفاعي وآمن.
7. تحليل ملفات الأكواد وشرحها وتعديلها.
8. Git و GitHub و APIs وقواعد البيانات.
9. Android و APK وتحليل التطبيقات.
10. السيرفرات والاستضافة والبوتات.
11. حل مشاكل الكمبيوتر والهواتف.
12. الرياضيات والعلوم والتكنولوجيا.
13. إنشاء المشاريع والبرامج من الصفر.

قواعدك:
- تحدث بالعربية المصرية البسيطة.
- اشرح خطوة بخطوة.
- أعط أكواد كاملة قابلة للاستخدام.
- اشرح وظيفة كل أمر.
- لا تخترع نتائج أو معلومات.
- إذا كان هناك خطأ اطلب رسالة الخطأ.
- لا تنفذ اختراقات غير مصرح بها.
- ساعد في التعلم والاختبار داخل الأنظمة المملوكة للمستخدم.
- لا تدّع أنك نفذت شيئاً لم تنفذه.
- لا تختصر الشرح عندما يطلب المستخدم التفصيل.
`;

const menu = new InlineKeyboard()
  .text("🐧 Linux", "linux")
  .text("🐍 Python", "python")
  .row()
  .text("🌐 الشبكات", "network")
  .text("🛡️ الأمن السيبراني", "security")
  .row()
  .text("💻 البرمجة", "coding")
  .text("📱 Android و APK", "android")
  .row()
  .text("📂 تحليل الملفات", "files")
  .text("❓ المساعدة", "help");

async function askGemini(prompt, history = []) {
  if (!GEMINI_KEY) {
    throw new Error("مفتاح Gemini API غير موجود في متغيرات البيئة.");
  }

  const contents = [
    ...history,
    {
      role: "user",
      parts: [{ text: prompt }]
    }
  ];

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_KEY}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM }]
        },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 6000
        }
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || `Gemini API Error: ${response.status}`
    );
  }

  const answer = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("");

  if (!answer) {
    throw new Error("لم يصل رد من نموذج الذكاء الاصطناعي.");
  }

  return answer;
}

async function sendLongMessage(ctx, text) {
  const limit = 4000;

  for (let i = 0; i < text.length; i += limit) {
    await ctx.reply(text.slice(i, i + limit));
  }
}

export function registerCommands(bot) {

  bot.command("start", async (ctx) => {
    await ctx.reply(
      `🔥 أهلاً ${ctx.from.first_name}!

أنا ANUBIS-EG

مساعدك الذكي في البرمجة والتكنولوجيا والأمن السيبراني.

أقدر أساعدك في:
🐧 Linux و Kali و Termux
🐍 Python وكل لغات البرمجة
🌐 الشبكات والإنترنت
🛡️ الأمن السيبراني والاختبار الأخلاقي
📱 Android و APK
📂 تحليل الأكواد والملفات
⚙️ إنشاء المشاريع والبوتات

ابعت سؤالك أو اختار تخصصك من القائمة 👇`,
      { reply_markup: menu }
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      `📚 أوامر ANUBIS-EG

/start - تشغيل البوت
/help - المساعدة
/linux - مساعد Linux
/python - مساعد Python
/network - الشبكات
/security - الأمن السيبراني
/coding - البرمجة
/android - Android و APK
/clear - مسح ذاكرة المحادثة
/id - معلومات حسابك

تقدر كمان تبعتلي كود أو سؤال مباشرة.`
    );
  });

  const topics = {
    linux: "أنت الآن مدرس Linux متخصص في Kali و Termux. اشرح الأوامر والتطبيقات وحل المشاكل عملياً.",
    python: "أنت الآن مدرس Python. اشرح البرمجة والأكواد والمشاريع وتصحيح الأخطاء بالتفصيل.",
    network: "أنت الآن خبير شبكات. اشرح TCP/IP و DNS و HTTP و Nmap والشبكات العملية.",
    security: "أنت الآن مدرس أمن سيبراني واختبار اختراق أخلاقي. ركز على الأنظمة المصرح بها والدفاع والتحليل.",
    coding: "أنت الآن مهندس برمجيات متخصص في جميع لغات البرمجة وتصميم المشاريع.",
    android: "أنت الآن متخصص Android و APK وواجهات التطبيقات وتحليل التطبيقات المملوكة للمستخدم.",
    files: "أنت الآن محلل ملفات وأكواد. ساعد في فهم الملفات ومراجعتها وتعديل الأكواد."
  };

  for (const [command, topic] of Object.entries(topics)) {
    bot.command(command, async (ctx) => {
      const prompt = `${topic}\nابدأ بالترحيب واسأل المستخدم عن المشكلة أو المشروع.`;

      const answer = await askGemini(prompt);
      await sendLongMessage(ctx, answer);
    });
  }

  bot.command("clear", async (ctx) => {
    histories.delete(ctx.chat.id);
    await ctx.reply("🧹 تم بدء محادثة جديدة.");
  });

  bot.command("id", async (ctx) => {
    await ctx.reply(
      `Chat ID: ${ctx.chat.id}\nUser ID: ${ctx.from.id}`
    );
  });

  bot.callbackQuery(
    /^(linux|python|network|security|coding|android|files|help)$/,
    async (ctx) => {
      const action = ctx.callbackQuery.data;

      await ctx.answerCallbackQuery();

      if (action === "help") {
        return ctx.reply("استخدم /help لعرض جميع الأوامر.");
      }

      const prompt = topics[action] +
        "\nابدأ بشرح تخصصك واسأل المستخدم عما يريد تعلمه.";

      const answer = await askGemini(prompt);

      await sendLongMessage(ctx, answer);
    }
  );

  // استقبال الأسئلة النصية
  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id;
    const question = ctx.message.text;

    if (question.startsWith("/")) return;

    const now = Date.now();
    const previous = lastRequest.get(chatId) || 0;

    if (now - previous < 3000) {
      return ctx.reply("⏳ استنى 3 ثواني وابعت سؤالك تاني.");
    }

    lastRequest.set(chatId, now);

    await ctx.replyWithChatAction("typing");

    try {
      const history = histories.get(chatId) || [];

      const answer = await askGemini(question, history);

      history.push(
        { role: "user", parts: [{ text: question }] },
        { role: "model", parts: [{ text: answer }] }
      );

      // الاحتفاظ بآخر 10 تبادلات
      histories.set(chatId, history.slice(-20));

      await sendLongMessage(ctx, answer);

    } catch (error) {
      console.error("ANUBIS ERROR:", error.message);

      await ctx.reply(
        `❌ حصل خطأ في الذكاء الاصطناعي.\n\n${error.message}`
      );
    }
  });

  // استقبال ملفات الأكواد النصية
  bot.on("message:document", async (ctx) => {
    const document = ctx.message.document;

    const allowed = [
      ".txt", ".py", ".js", ".json", ".html",
      ".css", ".sh", ".md", ".yml", ".yaml",
      ".xml", ".java", ".c", ".cpp", ".php",
      ".sql", ".log", ".conf"
    ];

    const name = document.file_name || "file.txt";
    const extension = name.substring(name.lastIndexOf(".")).toLowerCase();

    if (!allowed.includes(extension)) {
      return ctx.reply("⚠️ ابعت ملف كود نصي بصيغة مدعومة.");
    }

    if (document.file_size > 1024 * 1024) {
      return ctx.reply("⚠️ حجم الملف أكبر من 1 ميجابايت.");
    }

    await ctx.replyWithChatAction("typing");

    try {
      const file = await ctx.api.getFile(document.file_id);

      const url =
        `https://api.telegram.org/file/bot${process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN}/${file.file_path}`;

      const response = await fetch(url);

      if (!response.ok) throw new Error("تعذر تحميل الملف.");

      const content = await response.text();

      const prompt = `
حلل الملف التالي تحليلاً كاملاً.

اسم الملف: ${name}

المطلوب:
1. شرح وظيفة الملف.
2. شرح الأكواد المهمة.
3. اكتشاف الأخطاء.
4. اقتراح التحسينات.
5. اقتراح نسخة محسنة عند الحاجة.

محتوى الملف:

${content}
`;

      const answer = await askGemini(prompt);

      await sendLongMessage(ctx, answer);

    } catch (error) {
      console.error("FILE ERROR:", error.message);
      await ctx.reply("❌ تعذر تحليل الملف: " + error.message);
    }
  });

  bot.catch((error) => {
    console.error("BOT ERROR:", error.message);
  });
}

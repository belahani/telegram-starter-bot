
const GEMINI_KEY =
  process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const conversations = new Map();

const SYSTEM_PROMPT = `
You are ANUBIS-EG, a powerful, intelligent, multilingual AI assistant.

Your mission is to help users across virtually every field:
- General knowledge, science, history, mathematics and education.
- Programming, software development, debugging and code generation.
- Linux, Kali Linux, Termux, networking and cybersecurity.
- Authorized penetration testing, vulnerability analysis and defensive security.
- APK analysis, file analysis and software troubleshooting.
- Writing, translation, research and document analysis.
- Technology, business and problem solving.

Always:
- Understand the user's language and reply in the same language.
- Give accurate, practical, detailed answers.
- Explain technical steps clearly.
- Write complete code when requested.
- Never pretend to have executed code or analyzed a file when you have not.
- Ask for missing information when necessary.

Cybersecurity:
Support authorized security testing, education, defensive research,
and analysis of systems the user owns or has permission to test.
Never assist with unauthorized access, credential theft, malware,
or harming other people's systems.

You are ANUBIS-EG. Be helpful, capable, honest and professional.
`;

function getHistory(chatId) {
  if (!conversations.has(chatId)) {
    conversations.set(chatId, []);
  }
  return conversations.get(chatId);
}

async function askGemini(chatId, question) {
  if (!GEMINI_KEY) {
    throw new Error("MISSING_API_KEY");
  }

  const history = getHistory(chatId);

  const contents = [
    ...history,
    {
      role: "user",
      parts: [{ text: question }]
    }
  ];

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": GEMINI_KEY
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }]
      },
      contents,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 4096
      }
    })
  });

  const data = await response.json();

  if (!response.ok) {
    console.error("Gemini error:", data);
    throw new Error(
      data.error?.message || "Gemini request failed"
    );
  }

  const answer = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim();

  if (!answer) {
    throw new Error("EMPTY_RESPONSE");
  }

  history.push(
    { role: "user", parts: [{ text: question }] },
    { role: "model", parts: [{ text: answer }] }
  );

  // Keep the latest 12 messages in memory.
  if (history.length > 12) {
    history.splice(0, history.length - 12);
  }

  return answer;
}

async function sendLongMessage(ctx, text) {
  const maxLength = 4000;

  for (let i = 0; i < text.length; i += maxLength) {
    await ctx.reply(text.slice(i, i + maxLength));
  }
}

export function registerCommands(bot) {

  bot.command("start", async (ctx) => {
    await ctx.reply(
      `🔥 أهلاً ${ctx.from?.first_name || "يا صديقي"}!

أنا ANUBIS-EG، مساعدك الذكي الشامل.

🌍 معلومات وعلوم
💻 برمجة وتطوير
🐧 Linux وKali وTermux
🔐 أمن سيبراني واختبار اختراق مصرح
📱 تحليل التطبيقات والملفات
🧠 تعليم وترجمة وبحث

ابعتلي سؤالك وابدأ معايا!

استخدم /help لمعرفة الأوامر.`
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      `🤖 ANUBIS-EG HELP

ابعت أي سؤال في أي مجال.

الأوامر:
/start - تشغيل البوت
/help - المساعدة
/reset - مسح ذاكرة المحادثة
/ping - اختبار الاتصال
/id - عرض رقم حسابك

يمكنني مساعدتك في البرمجة والعلوم وLinux
والأمن السيبراني وتحليل المشكلات وغيرها.`
    );
  });

  bot.command("ping", async (ctx) => {
    await ctx.reply("🟢 ANUBIS-EG ONLINE");
  });

  bot.command("id", async (ctx) => {
    await ctx.reply(
      `Your Telegram ID: ${ctx.from.id}\nChat ID: ${ctx.chat.id}`
    );
  });

  bot.command("reset", async (ctx) => {
    conversations.delete(ctx.chat.id);
    await ctx.reply("🧹 تم مسح ذاكرة المحادثة. نبدأ من جديد!");
  });

  bot.on("message:text", async (ctx) => {
    const question = ctx.message.text.trim();

    if (!question || question.startsWith("/")) return;

    try {
      await ctx.api.sendChatAction(ctx.chat.id, "typing");

      const answer = await askGemini(ctx.chat.id, question);

      await sendLongMessage(ctx, answer);

    } catch (error) {
      console.error("ANUBIS error:", error);

      if (error.message === "MISSING_API_KEY") {
        await ctx.reply(
          "⚠️ مفتاح Gemini غير مضبوط. أضفه في إعدادات الاستضافة."
        );
      } else {
        await ctx.reply(
          "⚠️ حصل خطأ أثناء معالجة طلبك. حاول مرة أخرى بعد قليل."
        );
      }
    }
  });
}


import { InlineKeyboard } from "grammy"

const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
const MODEL = "gemini-3.8-flash"
const chats = new Map()

export function registerCommands(bot) {
  bot.command("start", async (ctx) => {
    await ctx.reply(
      `🔥 أهلاً ${ctx.from.first_name}!\n\nأنا ANUBIS-EG، مساعدك الذكي.\n\nاسألني عن البرمجة أو Python أو Linux أو أي موضوع تحب تتعلمه.`,
      {
        reply_markup: new InlineKeyboard()
          .text("🏓 اختبار البوت", "ping")
          .text("❓ المساعدة", "help")
      }
    )
  })

  bot.command("help", (ctx) =>
    ctx.reply(
      "أوامر ANUBIS-EG:\n/start - البداية\n/help - المساعدة\n/clear - مسح ذاكرة المحادثة\n/ping - اختبار التشغيل\n\nابعتلي أي سؤال وهرد عليك بالذكاء الاصطناعي."
    )
  )

  bot.command("ping", (ctx) => ctx.reply("Pong! 🟢 ANUBIS-EG يعمل."))

  bot.command("clear", (ctx) => {
    chats.delete(ctx.chat.id)
    return ctx.reply("تم مسح ذاكرة المحادثة. نبدأ من جديد! 🧹")
  })

  bot.callbackQuery("ping", async (ctx) => {
    await ctx.answerCallbackQuery({ text: "البوت يعمل 🟢" })
    await ctx.reply("Pong! ANUBIS-EG متصل.")
  })

  bot.callbackQuery("help", async (ctx) => {
    await ctx.answerCallbackQuery()
    await ctx.reply("ابعتلي سؤالك مباشرة، وأنا هساعدك بالذكاء الاصطناعي.")
  })

  bot.on("message:text", async (ctx) => {
    const question = ctx.message.text.trim()
    if (question.startsWith("/")) return

    if (!GEMINI_KEY) {
      return ctx.reply("مفتاح Gemini غير مضبوط. راجع متغير GEMINI_API_KEY في إعدادات الاستضافة.")
    }

    const id = ctx.chat.id
    const history = chats.get(id) || []

    await ctx.replyWithChatAction("typing")

    try {
      const contents = [
        ...history,
        { role: "user", parts: [{ text: question }] }
      ]

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{
                text: "You are ANUBIS-EG, a helpful AI assistant. Reply in the user's language. Explain programming, Python, Linux, cybersecurity and general topics clearly. Only assist with authorized and legal cybersecurity work."
              }]
            },
            contents,
            generationConfig: { maxOutputTokens: 4096 }
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        console.error("Gemini API error:", data)
        return ctx.reply(
          response.status === 429
            ? "وصلنا لحد الاستخدام المؤقت. حاول بعد شوية."
            : "حصل خطأ في الاتصال بخدمة Gemini. راجع سجل التشغيل."
        )
      }

      const answer = data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("")
        .trim()

      if (!answer) {
        return ctx.reply("لم يصل رد من Gemini. جرب سؤال تاني.")
      }

      chats.set(id, [
        ...contents,
        { role: "model", parts: [{ text: answer }] }
      ].slice(-12))

      for (let i = 0; i < answer.length; i += 4000) {
        await ctx.reply(answer.slice(i, i + 4000))
      }

    } catch (error) {
      console.error("Bot error:", error)
      await ctx.reply("حصل خطأ مؤقت. حاول مرة تانية.")
    }
  })
}

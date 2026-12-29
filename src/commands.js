
export function registerCommands(bot) {
  bot.command("start", (ctx) =>
    ctx.reply("أهلاً بيك في ANUBIS-EG 🤖\nأنا مساعدك الذكي. اسألني أي سؤال!")
  );

  bot.command("help", (ctx) =>
    ctx.reply("ابعتلي أي سؤال وهحاول أساعدك.\n/ping لاختبار البوت\n/id لمعرفة رقم حسابك.")
  );

  bot.command("ping", (ctx) => ctx.reply("pong 🟢"));

  bot.command("id", (ctx) =>
    ctx.reply(`Chat ID: ${ctx.chat.id}\nUser ID: ${ctx.from?.id}`)
  );

  bot.on("message:text", async (ctx) => {
    const question = ctx.message.text;

    if (question.startsWith("/")) return;

    await ctx.replyWithChatAction("typing");

    try {
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
          process.env.GEMINI_API_KEY,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: question }] }]
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error("Gemini error:", data);
        return ctx.reply("حصل خطأ في خدمة الذكاء الاصطناعي. حاول تاني.");
      }

      const answer =
        data.candidates?.[0]?.content?.parts?.[0]?.text;

      await ctx.reply(answer || "مش قادر أطلع إجابة دلوقتي.");
    } catch (error) {
      console.error(error);
      await ctx.reply("حصل خطأ في الاتصال. حاول تاني.");
    }
  });
}

}

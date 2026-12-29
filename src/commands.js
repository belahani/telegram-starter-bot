
export function registerCommands(bot) {
  bot.command("start", async (ctx) => {
    await ctx.reply(
      "أهلاً بيك في ANUBIS-EG 🤖\nأنا مساعدك الذكي. ابعتلي أي سؤال وهجاوبك."
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply("ابعت سؤالك مباشرة، وأنا هحاول أساعدك.");
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text;

    if (text.startsWith("/")) return;

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return ctx.reply("مفتاح Gemini مش متظبط على السيرفر.");
    }

    await ctx.reply("⏳ بفكر في إجابتك...");

    try {
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + apiKey,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text }]
              }
            ]
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || "Gemini API error");
      }

      const answer =
        data.candidates?.[0]?.content?.parts
          ?.map(part => part.text || "")
          .join("") || "مش قادر أطلع إجابة دلوقتي.";

      await ctx.reply(answer.slice(0, 4000));

    } catch (error) {
      console.error("Gemini error:", error);
      await ctx.reply("حصل خطأ أثناء الاتصال بالذكاء الاصطناعي. حاول تاني.");
    }
  });
}


import { Bot } from "grammy";
import { registerCommands } from "./src/commands.js";

const token = process.env.TELEGRAM_BOT_TOKEN;

if (!token) {
  throw new Error("Missing TELEGRAM_BOT_TOKEN");
}

const bot = new Bot(token);

registerCommands(bot);

bot.catch((err) => {
  console.error("Bot error:", err.error);
});

bot.start({
  onStart: (info) => {
    console.log(`ANUBIS-EG started: @${info.username}`);
  }
});

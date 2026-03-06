import { Client, GatewayIntentBits } from "discord.js";

export async function withDiscordClient(options, handler) {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent
    ]
  });

  try {
    await client.login(options.token);
    return await handler(client);
  } finally {
    client.destroy();
  }
}

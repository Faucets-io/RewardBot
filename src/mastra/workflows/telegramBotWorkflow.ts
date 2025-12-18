import { createStep, createWorkflow } from "../inngest";
import { z } from "zod";
import { telegramBotAgent } from "../agents/telegramBotAgent";

const parseAndProcessMessage = createStep({
  id: "parse-and-process-message",
  description: "Parse the incoming Telegram message and execute the appropriate command",

  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
    userName: z.string().describe("Telegram username"),
    chatId: z.number().describe("Telegram chat ID"),
    message: z.string().describe("User's message"),
  }),

  outputSchema: z.object({
    agentResponse: z.string(),
    userId: z.number(),
    userName: z.string(),
    chatId: z.number(),
    broadcastMessage: z.string().optional(),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🚀 [Step 1] Processing message", {
      userId: inputData.userId,
      userName: inputData.userName,
      message: inputData.message,
    });

    try {
      const prompt = `
User ID: ${inputData.userId}
Username: @${inputData.userName}
Message: ${inputData.message}

Process this user's request using the appropriate tool. The userId must be passed to all tools.
`;

      const response = await telegramBotAgent.generateLegacy(
        [{ role: "user", content: prompt }],
        {
          resourceId: `user-${inputData.userId}`,
          threadId: `telegram-${inputData.userId}`,
          maxSteps: 5,
        }
      );

      logger?.info("✅ [Step 1] Agent response generated", {
        responseLength: response.text?.length,
      });

      let broadcastMessage: string | undefined;
      if (response.toolResults) {
        for (const result of response.toolResults) {
          if (result && typeof result === "object" && "broadcastMessage" in result) {
            broadcastMessage = (result as any).broadcastMessage;
          }
        }
      }

      return {
        agentResponse: response.text || "Sorry, I could not process your request. Please try again.",
        userId: inputData.userId,
        userName: inputData.userName,
        chatId: inputData.chatId,
        broadcastMessage,
      };
    } catch (error) {
      logger?.error("❌ [Step 1] Error processing message", { error });
      return {
        agentResponse: "❌ An error occurred processing your request. Please try again.",
        userId: inputData.userId,
        userName: inputData.userName,
        chatId: inputData.chatId,
      };
    }
  },
});

const sendResponseToTelegram = createStep({
  id: "send-response-to-telegram",
  description: "Send the agent's response back to the user via Telegram",

  inputSchema: z.object({
    agentResponse: z.string(),
    userId: z.number(),
    userName: z.string(),
    chatId: z.number(),
    broadcastMessage: z.string().optional(),
  }),

  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("📤 [Step 2] Sending response to Telegram", {
      chatId: inputData.chatId,
      responseLength: inputData.agentResponse.length,
    });

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    let success = false;

    if (botToken) {
      try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: inputData.chatId,
            text: inputData.agentResponse,
            parse_mode: "Markdown",
          }),
        });
        const result = await response.json();
        success = result.ok;
        logger?.info("✅ [Step 2] Message sent", { ok: result.ok });
      } catch (error) {
        logger?.error("❌ [Step 2] Failed to send message", { error });
      }
    }

    if (inputData.broadcastMessage) {
      logger?.info("📢 [Step 2] Sending broadcast message");
      const broadcastToken = process.env.TELEGRAM_BROADCAST_BOT_TOKEN;
      const broadcastChatId = process.env.TELEGRAM_BROADCAST_CHAT_ID;
      
      if (broadcastToken && broadcastChatId) {
        try {
          await fetch(`https://api.telegram.org/bot${broadcastToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: broadcastChatId,
              text: inputData.broadcastMessage,
              parse_mode: "Markdown",
            }),
          });
          logger?.info("✅ [Step 2] Broadcast sent");
        } catch (error) {
          logger?.error("❌ [Step 2] Failed to send broadcast", { error });
        }
      }
    }

    logger?.info("✅ [Step 2] Response sent successfully", { success });

    return {
      success,
      message: success ? "Response sent to user" : "Failed to send response",
    };
  },
});

export const telegramBotWorkflow = createWorkflow({
  id: "telegram-bot-workflow",

  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
    userName: z.string().describe("Telegram username"),
    chatId: z.number().describe("Telegram chat ID"),
    message: z.string().describe("User's message"),
  }) as any,

  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
})
  .then(parseAndProcessMessage as any)
  .then(sendResponseToTelegram as any)
  .commit();

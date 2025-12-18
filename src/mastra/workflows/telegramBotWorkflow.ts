import { createStep, createWorkflow } from "../inngest";
import { z } from "zod";
import {
  registerUserTool,
  claimDailyRewardTool,
  getBalanceTool,
  getBoostersTool,
  purchaseBoosterTool,
  requestWithdrawalTool,
  adminSetDepositAddressTool,
  adminGetPendingRequestsTool,
  adminApproveWithdrawalTool,
  adminRejectWithdrawalTool,
  adminActivateBoosterTool,
  getHelpTool,
} from "../tools/telegramBotTools";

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

    let response: any = {
      success: false,
      message: "Unknown command. Use /help for available commands.",
      broadcastMessage: undefined,
    };

    const msg = inputData.message.trim().toLowerCase();
    const parts = msg.split(/\s+/);
    const command = parts[0];

    try {
      // Check if registering with wallet
      if ((command === "/start" || msg === "start") && parts.length > 1) {
        const wallet = parts[1];
        response = await registerUserTool.execute(
          {
            context: {
              userId: inputData.userId,
              userName: inputData.userName,
              walletAddress: wallet,
            },
            mastra,
          },
          {} as any
        );
      }
      // /start without wallet
      else if (command === "/start" || msg === "start") {
        response = {
          success: false,
          message:
            "👋 Welcome to the USDT Rewards Bot!\n\nTo get started, please provide your TRC20 wallet address:\n\n/start [your_wallet_address]\n\nExample:\n/start TQwf42k9yx9xvj7cKxxvx9x9x9x9x9x9x9x9x",
        };
      }
      // Claim reward
      else if (command === "/claim") {
        response = await claimDailyRewardTool.execute(
          { context: { userId: inputData.userId }, mastra },
          {} as any
        );
      }
      // Check balance
      else if (command === "/balance" || command === "/status") {
        response = await getBalanceTool.execute(
          { context: { userId: inputData.userId }, mastra },
          {} as any
        );
      }
      // View boosters
      else if (command === "/boosters" || command === "/packages") {
        response = await getBoostersTool.execute(
          { context: { userId: inputData.userId }, mastra },
          {} as any
        );
      }
      // Buy booster
      else if (command === "/buybooster" && parts.length > 1) {
        const tier = parseInt(parts[1]);
        response = await purchaseBoosterTool.execute(
          { context: { userId: inputData.userId, tierNumber: tier }, mastra },
          {} as any
        );
      }
      // Request withdrawal
      else if (command === "/withdraw") {
        response = await requestWithdrawalTool.execute(
          { context: { userId: inputData.userId }, mastra },
          {} as any
        );
      }
      // Help
      else if (command === "/help") {
        response = await getHelpTool.execute(
          { context: { userId: inputData.userId }, mastra },
          {} as any
        );
      }
      // Admin: Set deposit address
      else if (command === "/setaddress" && parts.length > 1) {
        const address = parts[1];
        response = await adminSetDepositAddressTool.execute(
          { context: { userId: inputData.userId, depositAddress: address }, mastra },
          {} as any
        );
      }
      // Admin: Pending requests
      else if (command === "/pending") {
        response = await adminGetPendingRequestsTool.execute(
          { context: { userId: inputData.userId }, mastra },
          {} as any
        );
      }
      // Admin: Approve withdrawal
      else if (command === "/approve" && parts.length > 1) {
        const txId = parts[1];
        response = await adminApproveWithdrawalTool.execute(
          { context: { userId: inputData.userId, transactionId: txId }, mastra },
          {} as any
        );
      }
      // Admin: Reject withdrawal
      else if (command === "/reject" && parts.length > 1) {
        const txId = parts[1];
        response = await adminRejectWithdrawalTool.execute(
          { context: { userId: inputData.userId, transactionId: txId }, mastra },
          {} as any
        );
      }
      // Admin: Activate booster
      else if (command === "/activatebooster" && parts.length > 1) {
        const targetUserId = parseInt(parts[1]);
        response = await adminActivateBoosterTool.execute(
          { context: { adminUserId: inputData.userId, targetUserId }, mastra },
          {} as any
        );
      }

      logger?.info("✅ [Step 1] Command processed", { command });
    } catch (error) {
      logger?.error("❌ [Step 1] Error processing command", { error });
      response = {
        success: false,
        message: "❌ An error occurred. Please try again.",
      };
    }

    return {
      agentResponse: response.message || "Error processing request",
      userId: inputData.userId,
      userName: inputData.userName,
      chatId: inputData.chatId,
      broadcastMessage: response.broadcastMessage,
    };
  },
});

const sendResponseToTelegram = createStep({
  id: "send-response-to-telegram",
  description: "Send the response back to the user via Telegram",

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
        // Add inline keyboard buttons for commands
        const replyMarkup = {
          inline_keyboard: [
            [
              { text: "💰 Claim Reward", callback_data: "/claim" },
              { text: "💳 Check Balance", callback_data: "/balance" },
            ],
            [
              { text: "🚀 View Boosters", callback_data: "/boosters" },
              { text: "💸 Withdraw", callback_data: "/withdraw" },
            ],
            [
              { text: "❓ Help", callback_data: "/help" },
            ],
          ],
        };

        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: inputData.chatId,
            text: inputData.agentResponse,
            parse_mode: "Markdown",
            reply_markup: replyMarkup,
          }),
        });
        const result = await response.json();
        success = result.ok;
        logger?.info("✅ [Step 2] Message sent with buttons", { ok: result.ok });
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

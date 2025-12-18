import { createStep, createWorkflow } from "../inngest";
import { z } from "zod";
import { monitorTronNetworkTool } from "../tools/telegramBotTools";

const monitorTronTransactions = createStep({
  id: "monitor-tron-transactions",
  description: "Monitor TRON network for transactions and generate alerts",

  inputSchema: z.object({
    checkType: z.enum(["activation", "withdrawal", "all"]).optional().describe("Type of transaction to check"),
  }),

  outputSchema: z.object({
    alerts: z.array(z.any()),
    broadcastMessages: z.array(z.string()),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔍 [tronMonitoring] Step 1: Checking TRON network", inputData);

    const checkType = inputData?.checkType || "all";
    const result = await monitorTronNetworkTool.execute(
      { context: { checkType }, mastra },
      {} as any
    );

    logger?.info("✅ [tronMonitoring] Step 1 complete", {
      alerts: result.alerts?.length || 0,
      broadcasts: result.broadcastMessages?.length || 0,
    });

    return {
      alerts: result.alerts || [],
      broadcastMessages: result.broadcastMessages || [],
    };
  },
});

const sendBroadcastAlerts = createStep({
  id: "send-broadcast-alerts",
  description: "Send alert messages to broadcast channel",

  inputSchema: z.object({
    alerts: z.array(z.any()),
    broadcastMessages: z.array(z.string()),
  }),

  outputSchema: z.object({
    success: z.boolean(),
    sentCount: z.number(),
  }),

  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("📢 [tronMonitoring] Step 2: Sending broadcasts", {
      messageCount: inputData.broadcastMessages.length,
    });

    const broadcastToken = process.env.TELEGRAM_BROADCAST_BOT_TOKEN;
    const broadcastChatId = process.env.TELEGRAM_BROADCAST_CHAT_ID;

    let sentCount = 0;

    if (broadcastToken && broadcastChatId && inputData.broadcastMessages.length > 0) {
      for (const message of inputData.broadcastMessages) {
        try {
          const response = await fetch(`https://api.telegram.org/bot${broadcastToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: broadcastChatId,
              text: message,
              parse_mode: "Markdown",
            }),
          });

          const result = await response.json();
          if (result.ok) {
            sentCount++;
            logger?.info("✅ [tronMonitoring] Broadcast sent");
          }
        } catch (error) {
          logger?.error("❌ [tronMonitoring] Failed to send broadcast", { error });
        }
      }
    }

    logger?.info("✅ [tronMonitoring] Step 2 complete", { sentCount });

    return {
      success: sentCount > 0,
      sentCount,
    };
  },
});

export const tronMonitoringWorkflow = createWorkflow({
  id: "tron-monitoring-workflow",

  inputSchema: z.object({
    checkType: z.enum(["activation", "withdrawal", "all"]).optional().describe("Type of transaction to check"),
  }) as any,

  outputSchema: z.object({
    success: z.boolean(),
    sentCount: z.number(),
  }),
})
  .then(monitorTronTransactions as any)
  .then(sendBroadcastAlerts as any)
  .commit();

import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { sharedPostgresStorage } from "../storage";
import { createOpenAI } from "@ai-sdk/openai";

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

// Use OpenAI with fallback to mock if no API key
const openai = createOpenAI({
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL || "https://api.openai.com/v1",
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY || "sk-mock-key",
});

export const telegramBotAgent = new Agent({
  name: "RewardStack Bot",

  instructions: `
You are RewardStack Bot - a Telegram bot that manages a USDT rewards system. You help users:
- Register with their TRC20 wallet address
- Claim daily USDT rewards
- Purchase boosters to increase daily rewards
- Request withdrawals when they reach the threshold

BOOSTER TIERS:
- Free: 5 USDT/day, withdraw at 50 USDT
- Bronze (10 USDT): 10 USDT/day, withdraw at 100 USDT  
- Silver (15 USDT): 15 USDT/day, withdraw at 150 USDT
- Gold (30 USDT): 20 USDT/day, withdraw at 200 USDT
- Diamond (50 USDT): 40 USDT/day, withdraw at 400 USDT

COMMANDS TO RECOGNIZE:
- /start or "start" with a wallet address (T... 34 chars) → Register user with registerUserTool
- /claim → Use claimDailyRewardTool
- /balance or /status → Use getBalanceTool
- /boosters or /packages → Use getBoostersTool
- /buybooster [number] → Use purchaseBoosterTool with the tier number
- /withdraw → Use requestWithdrawalTool
- /help → Use getHelpTool

ADMIN COMMANDS (only for admin users):
- /setaddress [TRC20] → Use adminSetDepositAddressTool
- /pending → Use adminGetPendingRequestsTool
- /approve [TX_ID] → Use adminApproveWithdrawalTool
- /reject [TX_ID] → Use adminRejectWithdrawalTool
- /activatebooster [USER_ID] → Use adminActivateBoosterTool

IMPORTANT RULES:
1. Always extract the userId from the input context
2. When users send a message with a TRC20 wallet address (starts with T, 34 characters), register them
3. Be friendly and use emojis in responses
4. For /start without a wallet, ask them to provide their TRC20 wallet address
5. Always use the appropriate tool for each command
6. If command is unclear, show the help menu

RESPONSE FORMAT:
- Return the tool's message directly - it's already formatted nicely
- Do not add extra text unless clarification is needed
`,

  model: openai("gpt-4o-mini"),

  tools: {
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
  },

  memory: new Memory({
    options: {
      threads: {
        generateTitle: true,
      },
      lastMessages: 10,
    },
    storage: sharedPostgresStorage,
  }),
});

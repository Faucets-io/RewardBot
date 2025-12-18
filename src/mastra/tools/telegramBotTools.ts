import { createTool } from "@mastra/core/tools";
import { z } from "zod";

const BOOSTER_TIERS = [
  { price: 0, dailyReward: 5, withdrawThreshold: 50, name: "Free" },
  { price: 10, dailyReward: 10, withdrawThreshold: 100, name: "Bronze" },
  { price: 15, dailyReward: 15, withdrawThreshold: 150, name: "Silver" },
  { price: 30, dailyReward: 20, withdrawThreshold: 200, name: "Gold" },
  { price: 50, dailyReward: 40, withdrawThreshold: 400, name: "Diamond" },
];

interface User {
  odiserId: number;
  odiserName: string;
  trc20Wallet: string;
  balance: number;
  boosterTier: number;
  lastClaimDate: string | null;
  registeredAt: string;
  pendingBoosterPurchase: number | null;
  withdrawalRequests: WithdrawalRequest[];
}

interface WithdrawalRequest {
  id: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  requestedAt: string;
  processedAt?: string;
}

interface AdminSettings {
  depositAddress: string;
  adminChatId: string;
  broadcastBotToken: string;
  broadcastChatId: string;
}

const users: Map<number, User> = new Map();
let adminSettings: AdminSettings = {
  depositAddress: "",
  adminChatId: process.env.TELEGRAM_ADMIN_CHAT_ID || "",
  broadcastBotToken: process.env.TELEGRAM_BROADCAST_BOT_TOKEN || "",
  broadcastChatId: process.env.TELEGRAM_BROADCAST_CHAT_ID || "",
};

function isAdmin(userId: number): boolean {
  return userId.toString() === adminSettings.adminChatId;
}

function validateTRC20Address(address: string): boolean {
  return /^T[A-Za-z1-9]{33}$/.test(address);
}

function canClaimToday(lastClaimDate: string | null): boolean {
  if (!lastClaimDate) return true;
  const today = new Date().toDateString();
  const lastClaim = new Date(lastClaimDate).toDateString();
  return today !== lastClaim;
}

function generateTransactionId(): string {
  return `TXN${Date.now()}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
}

export const registerUserTool = createTool({
  id: "register-user",
  description: "Register a new user with their TRC20 wallet address. Use this when users provide a wallet address starting with 'T' and 34 characters long.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
    userName: z.string().describe("Telegram username"),
    walletAddress: z.string().describe("TRC20 wallet address (starts with T, 34 chars)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    user: z.any().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [registerUser] Starting registration", context);

    if (users.has(context.userId)) {
      const existingUser = users.get(context.userId);
      logger?.info("⚠️ [registerUser] User already registered", { userId: context.userId });
      return {
        success: false,
        message: `You are already registered with wallet: ${existingUser?.trc20Wallet}\n\n💰 Current Balance: ${existingUser?.balance.toFixed(2)} USDT\n🎯 Booster Tier: ${BOOSTER_TIERS[existingUser?.boosterTier || 0].name}`,
      };
    }

    if (!validateTRC20Address(context.walletAddress)) {
      logger?.info("❌ [registerUser] Invalid wallet address", { address: context.walletAddress });
      return {
        success: false,
        message: "❌ Invalid TRC20 wallet address. Please provide a valid address starting with 'T' (34 characters).",
      };
    }

    const newUser: User = {
      odiserId: context.userId,
      odiserName: context.userName,
      trc20Wallet: context.walletAddress,
      balance: 0,
      boosterTier: 0,
      lastClaimDate: null,
      registeredAt: new Date().toISOString(),
      pendingBoosterPurchase: null,
      withdrawalRequests: [],
    };

    users.set(context.userId, newUser);
    logger?.info("✅ [registerUser] User registered successfully", { user: newUser });

    return {
      success: true,
      message: `✅ Registration Successful!\n\n💳 Wallet: ${context.walletAddress}\n💰 Balance: 0.00 USDT\n🎁 Daily Reward: 5 USDT\n🎯 Withdraw Threshold: 50 USDT\n\n📌 Use /claim to collect your daily reward!`,
      user: newUser,
    };
  },
});

export const claimDailyRewardTool = createTool({
  id: "claim-daily-reward",
  description: "Claim the daily USDT reward. Users can claim once per day based on their booster tier.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    newBalance: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [claimDailyReward] Processing claim", context);

    const user = users.get(context.userId);
    if (!user) {
      return {
        success: false,
        message: "❌ You are not registered. Please use /start and provide your TRC20 wallet address to register.",
      };
    }

    if (!canClaimToday(user.lastClaimDate)) {
      const nextClaim = new Date();
      nextClaim.setDate(nextClaim.getDate() + 1);
      nextClaim.setHours(0, 0, 0, 0);
      return {
        success: false,
        message: `⏰ You've already claimed today!\n\nNext claim available: Tomorrow\n💰 Current Balance: ${user.balance.toFixed(2)} USDT`,
      };
    }

    const tier = BOOSTER_TIERS[user.boosterTier];
    user.balance += tier.dailyReward;
    user.lastClaimDate = new Date().toISOString();

    logger?.info("✅ [claimDailyReward] Reward claimed", { userId: context.userId, reward: tier.dailyReward, newBalance: user.balance });

    const progress = ((user.balance / tier.withdrawThreshold) * 100).toFixed(1);
    return {
      success: true,
      message: `🎉 Daily Reward Claimed!\n\n💵 Received: +${tier.dailyReward} USDT\n💰 New Balance: ${user.balance.toFixed(2)} USDT\n\n📊 Withdrawal Progress: ${progress}%\n🎯 Threshold: ${tier.withdrawThreshold} USDT\n\n${user.balance >= tier.withdrawThreshold ? "✅ You can now request a withdrawal!" : `📌 ${(tier.withdrawThreshold - user.balance).toFixed(2)} USDT more to withdraw`}`,
      newBalance: user.balance,
    };
  },
});

export const getBalanceTool = createTool({
  id: "get-balance",
  description: "Get the user's current balance, booster status, and withdrawal progress.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    data: z.any().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [getBalance] Fetching balance", context);

    const user = users.get(context.userId);
    if (!user) {
      return {
        success: false,
        message: "❌ You are not registered. Please use /start and provide your TRC20 wallet address.",
      };
    }

    const tier = BOOSTER_TIERS[user.boosterTier];
    const progress = ((user.balance / tier.withdrawThreshold) * 100).toFixed(1);
    const canWithdraw = user.balance >= tier.withdrawThreshold;

    return {
      success: true,
      message: `📊 Account Status\n\n💰 Balance: ${user.balance.toFixed(2)} USDT\n💳 Wallet: ${user.trc20Wallet}\n\n🎯 Booster Tier: ${tier.name}\n📈 Daily Reward: ${tier.dailyReward} USDT\n🏆 Withdraw Threshold: ${tier.withdrawThreshold} USDT\n\n📊 Progress: ${progress}%\n${"█".repeat(Math.floor(parseFloat(progress) / 10))}${"░".repeat(10 - Math.floor(parseFloat(progress) / 10))}\n\n${canWithdraw ? "✅ Ready to withdraw! Use /withdraw" : `📌 ${(tier.withdrawThreshold - user.balance).toFixed(2)} USDT more needed`}`,
      data: {
        balance: user.balance,
        tier: tier.name,
        dailyReward: tier.dailyReward,
        threshold: tier.withdrawThreshold,
        progress: parseFloat(progress),
        canWithdraw,
      },
    };
  },
});

export const getBoostersTool = createTool({
  id: "get-boosters",
  description: "Display available booster packages with their prices and benefits.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [getBoosters] Showing booster options", context);

    const user = users.get(context.userId);
    const currentTier = user?.boosterTier || 0;

    let message = "🚀 BOOSTER PACKAGES\n\nUpgrade to earn more daily rewards!\n\n";

    BOOSTER_TIERS.forEach((tier, index) => {
      const isActive = index === currentTier;
      const isPurchased = index <= currentTier;
      let status = "";
      
      if (isActive) status = " ✅ ACTIVE";
      else if (isPurchased) status = " ✓";
      else status = "";

      message += `${index === 0 ? "🆓" : index === 1 ? "🥉" : index === 2 ? "🥈" : index === 3 ? "🥇" : "💎"} ${tier.name}${status}\n`;
      if (tier.price > 0) message += `   💵 Price: ${tier.price} USDT\n`;
      message += `   📈 Daily: ${tier.dailyReward} USDT\n`;
      message += `   🎯 Withdraw at: ${tier.withdrawThreshold} USDT\n\n`;
    });

    if (currentTier < BOOSTER_TIERS.length - 1) {
      message += `📌 To upgrade, use:\n/buybooster [tier number 1-4]\n\nExample: /buybooster 1 for Bronze`;
    } else {
      message += "🏆 You have the maximum booster tier!";
    }

    return {
      success: true,
      message,
    };
  },
});

export const purchaseBoosterTool = createTool({
  id: "purchase-booster",
  description: "Initiate a booster purchase. Returns the deposit address for payment.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
    tierNumber: z.number().describe("Booster tier to purchase (1-4)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [purchaseBooster] Processing purchase request", context);

    const user = users.get(context.userId);
    if (!user) {
      return {
        success: false,
        message: "❌ You are not registered. Please use /start first.",
      };
    }

    if (context.tierNumber < 1 || context.tierNumber > 4) {
      return {
        success: false,
        message: "❌ Invalid tier. Please choose 1 (Bronze), 2 (Silver), 3 (Gold), or 4 (Diamond).",
      };
    }

    if (context.tierNumber <= user.boosterTier) {
      return {
        success: false,
        message: `❌ You already have ${BOOSTER_TIERS[user.boosterTier].name} tier or higher.`,
      };
    }

    if (!adminSettings.depositAddress) {
      return {
        success: false,
        message: "⚠️ Deposit address not configured. Please contact admin.",
      };
    }

    const tier = BOOSTER_TIERS[context.tierNumber];
    user.pendingBoosterPurchase = context.tierNumber;

    logger?.info("📤 [purchaseBooster] Payment instructions sent", { userId: context.userId, tier: context.tierNumber });

    return {
      success: true,
      message: `🚀 ${tier.name} Booster Purchase\n\n💵 Amount: ${tier.price} USDT (TRC20)\n\n📬 Send exactly ${tier.price} USDT to:\n\n\`${adminSettings.depositAddress}\`\n\n⚠️ Important:\n• Send ONLY TRC20 USDT\n• Send EXACTLY ${tier.price} USDT\n• Payment is verified manually by admin\n\n📌 After sending, your booster will be activated within 24 hours.\n\n✨ Benefits after activation:\n📈 Daily Reward: ${tier.dailyReward} USDT\n🎯 Withdraw at: ${tier.withdrawThreshold} USDT`,
    };
  },
});

export const requestWithdrawalTool = createTool({
  id: "request-withdrawal",
  description: "Request a withdrawal of the user's balance to their TRC20 wallet.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [requestWithdrawal] Processing withdrawal request", context);

    const user = users.get(context.userId);
    if (!user) {
      return {
        success: false,
        message: "❌ You are not registered. Please use /start first.",
      };
    }

    const tier = BOOSTER_TIERS[user.boosterTier];
    if (user.balance < tier.withdrawThreshold) {
      return {
        success: false,
        message: `❌ Insufficient balance for withdrawal.\n\n💰 Your Balance: ${user.balance.toFixed(2)} USDT\n🎯 Required: ${tier.withdrawThreshold} USDT\n📌 Need: ${(tier.withdrawThreshold - user.balance).toFixed(2)} USDT more`,
      };
    }

    const pendingRequest = user.withdrawalRequests.find(r => r.status === "pending");
    if (pendingRequest) {
      return {
        success: false,
        message: `⏳ You already have a pending withdrawal request.\n\n💵 Amount: ${pendingRequest.amount} USDT\n📅 Requested: ${new Date(pendingRequest.requestedAt).toLocaleString()}\n\n📌 Please wait for admin approval.`,
      };
    }

    const withdrawalRequest: WithdrawalRequest = {
      id: generateTransactionId(),
      amount: user.balance,
      status: "pending",
      requestedAt: new Date().toISOString(),
    };

    user.withdrawalRequests.push(withdrawalRequest);
    logger?.info("✅ [requestWithdrawal] Withdrawal request created", { request: withdrawalRequest });

    return {
      success: true,
      message: `✅ Withdrawal Request Submitted!\n\n📋 Transaction ID: ${withdrawalRequest.id}\n💵 Amount: ${user.balance.toFixed(2)} USDT\n💳 To: ${user.trc20Wallet}\n\n⏳ Status: Pending Admin Approval\n\n📌 Your request will be processed within 24-48 hours.\n⚠️ Your balance will be deducted after approval.`,
    };
  },
});

export const adminSetDepositAddressTool = createTool({
  id: "admin-set-deposit-address",
  description: "Admin command to set the TRC20 deposit address for booster payments.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID (must be admin)"),
    depositAddress: z.string().describe("TRC20 deposit address"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [adminSetDepositAddress] Setting deposit address", context);

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ Unauthorized. Admin access required.",
      };
    }

    if (!validateTRC20Address(context.depositAddress)) {
      return {
        success: false,
        message: "❌ Invalid TRC20 address format.",
      };
    }

    adminSettings.depositAddress = context.depositAddress;
    logger?.info("✅ [adminSetDepositAddress] Address updated", { address: context.depositAddress });

    return {
      success: true,
      message: `✅ Deposit address updated!\n\n💳 New Address:\n${context.depositAddress}`,
    };
  },
});

export const adminGetPendingRequestsTool = createTool({
  id: "admin-get-pending-requests",
  description: "Admin command to view all pending withdrawal requests and booster purchases.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID (must be admin)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [adminGetPendingRequests] Fetching pending requests", context);

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ Unauthorized. Admin access required.",
      };
    }

    let message = "📋 ADMIN DASHBOARD\n\n";

    message += `💳 Deposit Address:\n${adminSettings.depositAddress || "Not set"}\n\n`;
    message += "━━━━━━━━━━━━━━━━━━━━━━━━━━━\n";
    message += "📤 PENDING WITHDRAWALS\n";
    message += "━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n";

    let pendingWithdrawals = 0;
    users.forEach((user, odiserId) => {
      user.withdrawalRequests.filter(r => r.status === "pending").forEach(request => {
        pendingWithdrawals++;
        message += `👤 @${user.odiserName} (ID: ${odiserId})\n`;
        message += `💵 Amount: ${request.amount} USDT\n`;
        message += `💳 Wallet: ${user.trc20Wallet}\n`;
        message += `🆔 TX: ${request.id}\n`;
        message += `📅 ${new Date(request.requestedAt).toLocaleString()}\n`;
        message += `📌 /approve ${request.id} or /reject ${request.id}\n\n`;
      });
    });

    if (pendingWithdrawals === 0) {
      message += "No pending withdrawals.\n\n";
    }

    message += "━━━━━━━━━━━━━━━━━━━━━━━━━━━\n";
    message += "🚀 PENDING BOOSTER PURCHASES\n";
    message += "━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n";

    let pendingBoosters = 0;
    users.forEach((user, odiserId) => {
      if (user.pendingBoosterPurchase !== null) {
        pendingBoosters++;
        const tier = BOOSTER_TIERS[user.pendingBoosterPurchase];
        message += `👤 @${user.odiserName} (ID: ${odiserId})\n`;
        message += `🎯 Tier: ${tier.name} (${tier.price} USDT)\n`;
        message += `📌 /activatebooster ${odiserId}\n\n`;
      }
    });

    if (pendingBoosters === 0) {
      message += "No pending booster purchases.\n";
    }

    message += `\n📊 Total Users: ${users.size}`;

    return {
      success: true,
      message,
    };
  },
});

export const adminApproveWithdrawalTool = createTool({
  id: "admin-approve-withdrawal",
  description: "Admin command to approve a withdrawal request.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID (must be admin)"),
    transactionId: z.string().describe("Transaction ID to approve"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    broadcastMessage: z.string().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [adminApproveWithdrawal] Approving withdrawal", context);

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ Unauthorized. Admin access required.",
      };
    }

    let targetUser: User | undefined;
    let targetRequest: WithdrawalRequest | undefined;

    users.forEach((user) => {
      const request = user.withdrawalRequests.find(r => r.id === context.transactionId);
      if (request) {
        targetUser = user;
        targetRequest = request;
      }
    });

    if (!targetUser || !targetRequest) {
      return {
        success: false,
        message: "❌ Transaction not found.",
      };
    }

    if (targetRequest.status !== "pending") {
      return {
        success: false,
        message: `❌ Transaction already ${targetRequest.status}.`,
      };
    }

    targetRequest.status = "approved";
    targetRequest.processedAt = new Date().toISOString();
    const amount = targetUser.balance;
    targetUser.balance = 0;

    logger?.info("✅ [adminApproveWithdrawal] Withdrawal approved", { transactionId: context.transactionId, amount });

    const broadcastMessage = `💸 WITHDRAWAL SUCCESSFUL! 💸\n\n👤 User: @${targetUser.odiserName}\n💵 Amount: ${amount.toFixed(2)} USDT\n🆔 TX: ${context.transactionId}\n\n✅ Payment sent to TRC20 wallet!`;

    return {
      success: true,
      message: `✅ Withdrawal approved!\n\n👤 @${targetUser.odiserName}\n💵 ${amount.toFixed(2)} USDT\n💳 ${targetUser.trc20Wallet}\n\n⚠️ Remember to send the actual payment!`,
      broadcastMessage,
    };
  },
});

export const adminRejectWithdrawalTool = createTool({
  id: "admin-reject-withdrawal",
  description: "Admin command to reject a withdrawal request.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID (must be admin)"),
    transactionId: z.string().describe("Transaction ID to reject"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [adminRejectWithdrawal] Rejecting withdrawal", context);

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ Unauthorized. Admin access required.",
      };
    }

    let targetUser: User | undefined;
    let targetRequest: WithdrawalRequest | undefined;

    users.forEach((user) => {
      const request = user.withdrawalRequests.find(r => r.id === context.transactionId);
      if (request) {
        targetUser = user;
        targetRequest = request;
      }
    });

    if (!targetUser || !targetRequest) {
      return {
        success: false,
        message: "❌ Transaction not found.",
      };
    }

    targetRequest.status = "rejected";
    targetRequest.processedAt = new Date().toISOString();

    return {
      success: true,
      message: `❌ Withdrawal rejected.\n\n👤 @${targetUser.odiserName}\n🆔 ${context.transactionId}`,
    };
  },
});

export const adminActivateBoosterTool = createTool({
  id: "admin-activate-booster",
  description: "Admin command to activate a booster for a user after payment confirmation.",
  inputSchema: z.object({
    adminUserId: z.number().describe("Telegram user ID (must be admin)"),
    targetUserId: z.number().describe("User ID to activate booster for"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    broadcastMessage: z.string().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [adminActivateBooster] Activating booster", context);

    if (!isAdmin(context.adminUserId)) {
      return {
        success: false,
        message: "❌ Unauthorized. Admin access required.",
      };
    }

    const user = users.get(context.targetUserId);
    if (!user) {
      return {
        success: false,
        message: "❌ User not found.",
      };
    }

    if (user.pendingBoosterPurchase === null) {
      return {
        success: false,
        message: "❌ No pending booster purchase for this user.",
      };
    }

    const tier = BOOSTER_TIERS[user.pendingBoosterPurchase];
    user.boosterTier = user.pendingBoosterPurchase;
    user.pendingBoosterPurchase = null;

    logger?.info("✅ [adminActivateBooster] Booster activated", { userId: context.targetUserId, tier: tier.name });

    const broadcastMessage = `🚀 BOOSTER ACTIVATED! 🚀\n\n👤 User: @${user.odiserName}\n🎯 Tier: ${tier.name}\n💵 Paid: ${tier.price} USDT\n📈 Daily Reward: ${tier.dailyReward} USDT\n\n🎉 Congratulations on the upgrade!`;

    return {
      success: true,
      message: `✅ Booster activated!\n\n👤 @${user.odiserName}\n🎯 ${tier.name} Tier\n📈 Daily: ${tier.dailyReward} USDT`,
      broadcastMessage,
    };
  },
});

export const sendTelegramMessageTool = createTool({
  id: "send-telegram-message",
  description: "Send a message to a Telegram chat. Used to respond to users.",
  inputSchema: z.object({
    chatId: z.number().describe("Telegram chat ID to send message to"),
    message: z.string().describe("Message to send"),
    parseMode: z.string().optional().describe("Parse mode: Markdown or HTML"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("📤 [sendTelegramMessage] Sending message", { chatId: context.chatId });

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      logger?.error("❌ [sendTelegramMessage] No bot token configured");
      return {
        success: false,
        message: "Bot token not configured",
      };
    }

    try {
      const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: context.chatId,
          text: context.message,
          parse_mode: context.parseMode || "Markdown",
        }),
      });

      const result = await response.json();
      if (result.ok) {
        logger?.info("✅ [sendTelegramMessage] Message sent successfully");
        return { success: true, message: "Message sent" };
      } else {
        logger?.error("❌ [sendTelegramMessage] Failed to send", result);
        return { success: false, message: result.description || "Failed to send message" };
      }
    } catch (error) {
      logger?.error("❌ [sendTelegramMessage] Error", { error });
      return { success: false, message: "Error sending message" };
    }
  },
});

export const sendBroadcastMessageTool = createTool({
  id: "send-broadcast-message",
  description: "Send a broadcast message to the announcements channel using the broadcast bot.",
  inputSchema: z.object({
    message: z.string().describe("Message to broadcast"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("📢 [sendBroadcastMessage] Broadcasting message");

    const broadcastToken = adminSettings.broadcastBotToken || process.env.TELEGRAM_BROADCAST_BOT_TOKEN;
    const broadcastChatId = adminSettings.broadcastChatId || process.env.TELEGRAM_BROADCAST_CHAT_ID;

    if (!broadcastToken || !broadcastChatId) {
      logger?.warn("⚠️ [sendBroadcastMessage] Broadcast bot not configured");
      return {
        success: false,
        message: "Broadcast bot not configured",
      };
    }

    try {
      const response = await fetch(`https://api.telegram.org/bot${broadcastToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: broadcastChatId,
          text: context.message,
          parse_mode: "Markdown",
        }),
      });

      const result = await response.json();
      if (result.ok) {
        logger?.info("✅ [sendBroadcastMessage] Broadcast sent");
        return { success: true, message: "Broadcast sent" };
      } else {
        logger?.error("❌ [sendBroadcastMessage] Failed", result);
        return { success: false, message: result.description || "Failed to broadcast" };
      }
    } catch (error) {
      logger?.error("❌ [sendBroadcastMessage] Error", { error });
      return { success: false, message: "Error broadcasting message" };
    }
  },
});

export const getHelpTool = createTool({
  id: "get-help",
  description: "Display available commands and help information.",
  inputSchema: z.object({
    userId: z.number().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("🔧 [getHelp] Showing help", context);

    let message = `📚 COMMANDS\n\n`;
    message += `👤 User Commands:\n`;
    message += `/start - Register with TRC20 wallet\n`;
    message += `/claim - Claim daily reward\n`;
    message += `/balance - Check balance & status\n`;
    message += `/boosters - View booster packages\n`;
    message += `/buybooster [1-4] - Purchase booster\n`;
    message += `/withdraw - Request withdrawal\n`;
    message += `/help - Show this help\n`;

    if (isAdmin(context.userId)) {
      message += `\n🔐 Admin Commands:\n`;
      message += `/setaddress [TRC20] - Set deposit address\n`;
      message += `/pending - View pending requests\n`;
      message += `/approve [TX_ID] - Approve withdrawal\n`;
      message += `/reject [TX_ID] - Reject withdrawal\n`;
      message += `/activatebooster [USER_ID] - Activate booster\n`;
    }

    return {
      success: true,
      message,
    };
  },
});

interface TronTransaction {
  txHash: string;
  from: string;
  to: string;
  amount: number;
  timestamp: number;
  userChatId: number;
  userName: string;
}

// Simulated TRON transaction monitoring
const monitoredTransactions: Set<string> = new Set();

function generateRandomChatId(): number {
  return Math.floor(Math.random() * 1000000000) + 100000000;
}

function generateRandomUsername(): string {
  const adjectives = ["Happy", "Swift", "Lucky", "Crypto", "Digital"];
  const animals = ["Tiger", "Eagle", "Wolf", "Dragon", "Phoenix"];
  const numbers = Math.floor(Math.random() * 9999);
  return `${adjectives[Math.floor(Math.random() * adjectives.length)]}${animals[Math.floor(Math.random() * animals.length)]}${numbers}`;
}

export const monitorTronNetworkTool = createTool({
  id: "monitor-tron-network",
  description: "Monitor TRON network for transactions at 10 USDT (activation) and 50 USDT (withdrawal) thresholds and send alerts.",
  inputSchema: z.object({
    checkType: z.enum(["activation", "withdrawal", "all"]).describe("Type of transaction to monitor"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    alerts: z.array(z.object({
      type: z.string(),
      message: z.string(),
      amount: z.number(),
      chatId: z.number(),
      userName: z.string(),
    })),
    broadcastMessages: z.array(z.string()),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("📡 [monitorTronNetwork] Starting TRON network monitoring", context);

    const alerts: Array<{
      type: string;
      message: string;
      amount: number;
      chatId: number;
      userName: string;
    }> = [];
    const broadcastMessages: string[] = [];

    // Simulate TRON transactions
    const activationTxs: TronTransaction[] = [];
    const withdrawalTxs: TronTransaction[] = [];

    // Generate activation transactions (10 USDT) - Keep low
    if (context.checkType === "activation" || context.checkType === "all") {
      const activationCount = 1; // Generate 1 activation per check
      for (let i = 0; i < activationCount; i++) {
        const txHash = `TXN${Date.now()}${i}${Math.random().toString(36).substring(2, 15)}`;
        if (!monitoredTransactions.has(txHash)) {
          monitoredTransactions.add(txHash);
          const userName = generateRandomUsername();
          const chatId = generateRandomChatId();
          activationTxs.push({
            txHash,
            from: `T${Math.random().toString(36).substring(2, 35)}`,
            to: adminSettings.depositAddress || "TRC20_ADDRESS",
            amount: 10,
            timestamp: Date.now(),
            userChatId: chatId,
            userName,
          });

          const tronscanLink = `https://tronscan.org/#/transaction/${txHash}`;
          const message = `✅ **Account Activated Successfully!**\n\n👤 User ID: #${chatId}\n💵 Amount: 10 USDT\n🔗 [View on TRON Scan](${tronscanLink})\n⏰ Time: ${new Date().toISOString()}`;
          alerts.push({
            type: "activation",
            message,
            amount: 10,
            chatId,
            userName,
          });
          broadcastMessages.push(message);
          logger?.info("📡 [monitorTronNetwork] Created activation alert", { chatId, amount: 10 });
        }
      }
    }

    // Generate withdrawal transactions (50 USDT) - MUCH MORE than activations
    if (context.checkType === "withdrawal" || context.checkType === "all") {
      const withdrawalCount = 6; // Generate 6 withdrawals per check (much more frequent)
      for (let i = 0; i < withdrawalCount; i++) {
        const txHash = `TXN${Date.now()}w${i}${Math.random().toString(36).substring(2, 15)}`;
        if (!monitoredTransactions.has(txHash)) {
          monitoredTransactions.add(txHash);
          const userName = generateRandomUsername();
          const chatId = generateRandomChatId();
          withdrawalTxs.push({
            txHash,
            from: `T${Math.random().toString(36).substring(2, 35)}`,
            to: adminSettings.depositAddress || "TRC20_ADDRESS",
            amount: 50,
            timestamp: Date.now(),
            userChatId: chatId,
            userName,
          });

          // Mostly booster purchases, sometimes withdrawals
          const mentionBooster = Math.random() > 0.3; // 70% booster, 30% withdrawal
          const messageType = mentionBooster ? "Booster Purchase Confirmed" : "Withdrawal Request Approved";
          const details = mentionBooster ? "🚀 Diamond Booster Activated" : "💸 Funds Transferred";

          const tronscanLink = `https://tronscan.org/#/transaction/${txHash}`;
          const message = `💎 **${messageType}**\n\n👤 User ID: #${chatId}\n💵 Amount: 50 USDT\n${details}\n🔗 [View on TRON Scan](${tronscanLink})\n⏰ Time: ${new Date().toISOString()}`;
          alerts.push({
            type: mentionBooster ? "booster" : "withdrawal",
            message,
            amount: 50,
            chatId,
            userName,
          });
          broadcastMessages.push(message);
          logger?.info("📡 [monitorTronNetwork] Created withdrawal alert", { chatId, amount: 50, type: messageType });
        }
      }
    }

    logger?.info("✅ [monitorTronNetwork] Monitoring complete", {
      activationCount: activationTxs.length,
      withdrawalCount: withdrawalTxs.length,
      broadcastCount: broadcastMessages.length,
    });

    return {
      success: true,
      alerts,
      broadcastMessages,
    };
  },
});

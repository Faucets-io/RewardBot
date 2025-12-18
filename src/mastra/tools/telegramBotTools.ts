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
        message: `⏳ You have a pending withdrawal request already.\n\n📌 ID: ${pendingRequest.id}\n💰 Amount: ${pendingRequest.amount.toFixed(2)} USDT\n📝 Requested: ${new Date(pendingRequest.requestedAt).toLocaleString()}`,
      };
    }

    const txId = generateTransactionId();
    const withdrawalRequest: WithdrawalRequest = {
      id: txId,
      amount: user.balance,
      status: "pending",
      requestedAt: new Date().toISOString(),
    };

    user.withdrawalRequests.push(withdrawalRequest);

    logger?.info("✅ [requestWithdrawal] Withdrawal request created", { userId: context.userId, txId, amount: user.balance });

    return {
      success: true,
      message: `✅ Withdrawal Request Submitted!\n\n💰 Amount: ${user.balance.toFixed(2)} USDT\n📝 Transaction ID: ${txId}\n💳 Wallet: ${user.trc20Wallet}\n⏱️ Status: Pending Admin Approval\n\n📌 You will receive a notification once your request is processed.`,
    };
  },
});

export const adminSetDepositAddressTool = createTool({
  id: "admin-set-deposit-address",
  description: "Set the TRC20 deposit address for booster payments. Admin only.",
  inputSchema: z.object({
    userId: z.number().describe("Admin user ID"),
    depositAddress: z.string().describe("TRC20 address to receive booster payments"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ You don't have permission to run this command.",
      };
    }

    if (!validateTRC20Address(context.depositAddress)) {
      return {
        success: false,
        message: "❌ Invalid TRC20 address format.",
      };
    }

    adminSettings.depositAddress = context.depositAddress;
    logger?.info("✅ [adminSetDepositAddress] Deposit address updated", { address: context.depositAddress });

    return {
      success: true,
      message: `✅ Deposit Address Updated!\n\n💳 Address: ${context.depositAddress}\n\n📌 Users can now purchase boosters and send payments to this address.`,
    };
  },
});

export const adminGetPendingRequestsTool = createTool({
  id: "admin-get-pending-requests",
  description: "View all pending withdrawal and booster purchase requests. Admin only.",
  inputSchema: z.object({
    userId: z.number().describe("Admin user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ You don't have permission to run this command.",
      };
    }

    const allRequests: Array<{
      userId: number;
      txId: string;
      type: "withdrawal" | "booster";
      amount: number;
      status: string;
    }> = [];

    users.forEach((user, userId) => {
      user.withdrawalRequests.forEach(wr => {
        if (wr.status === "pending") {
          allRequests.push({
            userId,
            txId: wr.id,
            type: "withdrawal",
            amount: wr.amount,
            status: wr.status,
          });
        }
      });

      if (user.pendingBoosterPurchase) {
        allRequests.push({
          userId,
          txId: `BOOST_${userId}`,
          type: "booster",
          amount: BOOSTER_TIERS[user.pendingBoosterPurchase].price,
          status: "pending",
        });
      }
    });

    let message = "📋 PENDING REQUESTS\n\n";

    if (allRequests.length === 0) {
      message += "✅ No pending requests";
    } else {
      allRequests.forEach(req => {
        const icon = req.type === "withdrawal" ? "💸" : "🚀";
        const typeLabel = req.type === "withdrawal" ? "Withdrawal" : "Booster";
        message += `${icon} ${typeLabel}\n`;
        message += `   User: ${req.userId}\n`;
        message += `   ID: ${req.txId}\n`;
        message += `   Amount: ${req.amount.toFixed(2)} USDT\n\n`;
      });

      message += `📌 Use /approve [TX_ID] or /reject [TX_ID] to process`;
    }

    logger?.info("✅ [adminGetPendingRequests] Showing pending requests", { count: allRequests.length });

    return {
      success: true,
      message,
    };
  },
});

export const adminApproveWithdrawalTool = createTool({
  id: "admin-approve-withdrawal",
  description: "Approve a pending withdrawal request. Admin only.",
  inputSchema: z.object({
    userId: z.number().describe("Admin user ID"),
    transactionId: z.string().describe("Withdrawal transaction ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    broadcastMessage: z.string().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ You don't have permission to run this command.",
      };
    }

    let found = false;
    users.forEach(user => {
      const request = user.withdrawalRequests.find(r => r.id === context.transactionId);
      if (request && request.status === "pending") {
        request.status = "approved";
        request.processedAt = new Date().toISOString();
        user.balance = 0;
        found = true;

        logger?.info("✅ [adminApproveWithdrawal] Withdrawal approved", { txId: context.transactionId, amount: request.amount });
      }
    });

    if (!found) {
      return {
        success: false,
        message: "❌ Withdrawal request not found or already processed.",
      };
    }

    const broadcastMessage = `✅ **Withdrawal Approved!**\n\n💸 Transaction: \`${context.transactionId}\`\n⏰ Processed at: ${new Date().toISOString()}`;

    return {
      success: true,
      message: `✅ Withdrawal Approved!\n\n📌 User will be notified of the approval.`,
      broadcastMessage,
    };
  },
});

export const adminRejectWithdrawalTool = createTool({
  id: "admin-reject-withdrawal",
  description: "Reject a pending withdrawal request. Admin only.",
  inputSchema: z.object({
    userId: z.number().describe("Admin user ID"),
    transactionId: z.string().describe("Withdrawal transaction ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();

    if (!isAdmin(context.userId)) {
      return {
        success: false,
        message: "❌ You don't have permission to run this command.",
      };
    }

    let found = false;
    users.forEach(user => {
      const request = user.withdrawalRequests.find(r => r.id === context.transactionId);
      if (request && request.status === "pending") {
        request.status = "rejected";
        request.processedAt = new Date().toISOString();
        found = true;

        logger?.info("✅ [adminRejectWithdrawal] Withdrawal rejected", { txId: context.transactionId });
      }
    });

    if (!found) {
      return {
        success: false,
        message: "❌ Withdrawal request not found or already processed.",
      };
    }

    return {
      success: true,
      message: `✅ Withdrawal Rejected!\n\n📌 User will be notified of the rejection.`,
    };
  },
});

export const adminActivateBoosterTool = createTool({
  id: "admin-activate-booster",
  description: "Activate a booster tier for a user after payment verification. Admin only.",
  inputSchema: z.object({
    adminUserId: z.number().describe("Admin user ID"),
    targetUserId: z.number().describe("User ID to activate booster for"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();

    if (!isAdmin(context.adminUserId)) {
      return {
        success: false,
        message: "❌ You don't have permission to run this command.",
      };
    }

    const user = users.get(context.targetUserId);
    if (!user || !user.pendingBoosterPurchase) {
      return {
        success: false,
        message: "❌ User or pending booster not found.",
      };
    }

    const tierIndex = user.pendingBoosterPurchase;
    const tier = BOOSTER_TIERS[tierIndex];

    user.boosterTier = tierIndex;
    user.pendingBoosterPurchase = null;

    logger?.info("✅ [adminActivateBooster] Booster activated", { userId: context.targetUserId, tier: tier.name });

    return {
      success: true,
      message: `✅ Booster Activated!\n\n📌 User ${context.targetUserId} now has ${tier.name} tier.\n📈 Daily Reward: ${tier.dailyReward} USDT\n🎯 Withdraw Threshold: ${tier.withdrawThreshold} USDT`,
    };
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

interface TronGridTransaction {
  transaction_id: string;
  from: string;
  to: string;
  value: string;
  block_timestamp: number;
  token_info: {
    symbol: string;
    decimals: number;
  };
}

interface TronGridResponse {
  data: TronGridTransaction[];
  success: boolean;
}

const USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const ACTIVATION_THRESHOLD = 10;
const BOOSTER_15_THRESHOLD = 15;
const BOOSTER_30_THRESHOLD = 30;
const WITHDRAWAL_MIN_THRESHOLD = 50;
const WITHDRAWAL_MAX_THRESHOLD = 5000;
const processedTransactions: Set<string> = new Set();
let lastBlockTimestamp = 0;

async function fetchRecentUSDTTransactions(limit = 200): Promise<TronGridTransaction[]> {
  const apiKey = process.env.TRONGRID_API_KEY;

  if (!apiKey) {
    console.error("❌ TRONGRID_API_KEY not configured");
    return [];
  }

  try {
    const url = `https://api.trongrid.io/v1/accounts/${USDT_CONTRACT}/transactions/trc20?limit=${limit}&only_confirmed=true`;

    const response = await fetch(url, {
      headers: {
        "TRON-PRO-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      console.error("❌ TronGrid API error:", response.status);
      return [];
    }

    const data = (await response.json()) as TronGridResponse;

    if (!data.success || !data.data) {
      return [];
    }

    const validTransactions = data.data.filter((tx) => {
      const amount = parseInt(tx.value) / 1000000;
      const isRelevantAmount = 
        amount === ACTIVATION_THRESHOLD || 
        amount === BOOSTER_15_THRESHOLD || 
        amount === BOOSTER_30_THRESHOLD || 
        (amount >= WITHDRAWAL_MIN_THRESHOLD && amount <= WITHDRAWAL_MAX_THRESHOLD);
      
      return isRelevantAmount && tx.block_timestamp > lastBlockTimestamp;
    });

    if (validTransactions.length > 0) {
      lastBlockTimestamp = Math.max(...validTransactions.map((t) => t.block_timestamp));
    }

    return validTransactions;
  } catch (error) {
    console.error("❌ Error fetching TRON transactions:", error);
    return [];
  }
}

export const monitorTronNetworkTool = createTool({
  id: "monitor-tron-network",
  description: "Monitor TRON blockchain for real USDT transfers: 10 USDT (activation), 15/30 USDT (booster), 50-5000 USDT (withdrawal) and broadcast alerts immediately.",
  inputSchema: z.object({
    checkType: z.enum(["activation", "booster", "withdrawal", "all"]).optional().describe("Type of transaction to check"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    alerts: z.array(z.object({
      type: z.string(),
      message: z.string(),
      amount: z.number(),
      txHash: z.string(),
    })),
    broadcastMessages: z.array(z.string()),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info("📡 [monitorTronNetwork] Starting real TRON blockchain monitoring");

    const alerts: Array<{
      type: string;
      message: string;
      amount: number;
      txHash: string;
    }> = [];
    const broadcastMessages: string[] = [];

    const transactions = await fetchRecentUSDTTransactions();
    logger?.info(`📡 [monitorTronNetwork] Found ${transactions.length} matching transactions`);

    for (const tx of transactions) {
      if (processedTransactions.has(tx.transaction_id)) {
        continue;
      }
      processedTransactions.add(tx.transaction_id);

      const amount = parseInt(tx.value) / 1000000;
      const tronscanLink = `https://tronscan.org/#/transaction/${tx.transaction_id}`;

      if (amount === ACTIVATION_THRESHOLD) {
        const message = `✅ **Account Activated Successfully!**\n\n💵 Amount: 10 USDT\n🔗 [View Transaction](${tronscanLink})\n⏰ Time: ${new Date(tx.block_timestamp).toISOString()}`;
        alerts.push({
          type: "activation",
          message,
          amount,
          txHash: tx.transaction_id,
        });
        broadcastMessages.push(message);
        logger?.info("📡 [monitorTronNetwork] Detected 10 USDT activation", { txHash: tx.transaction_id });
      } else if (amount === BOOSTER_15_THRESHOLD) {
        const message = `🚀 **Booster Activated!**\n\n💵 Amount: 15 USDT\n🎯 Bronze Booster Activated\n🔗 [View Transaction](${tronscanLink})\n⏰ Time: ${new Date(tx.block_timestamp).toISOString()}`;
        alerts.push({
          type: "booster",
          message,
          amount,
          txHash: tx.transaction_id,
        });
        broadcastMessages.push(message);
        logger?.info("📡 [monitorTronNetwork] Detected 15 USDT booster", { txHash: tx.transaction_id });
      } else if (amount === BOOSTER_30_THRESHOLD) {
        const message = `🚀 **Booster Activated!**\n\n💵 Amount: 30 USDT\n🎯 Gold Booster Activated\n🔗 [View Transaction](${tronscanLink})\n⏰ Time: ${new Date(tx.block_timestamp).toISOString()}`;
        alerts.push({
          type: "booster",
          message,
          amount,
          txHash: tx.transaction_id,
        });
        broadcastMessages.push(message);
        logger?.info("📡 [monitorTronNetwork] Detected 30 USDT booster", { txHash: tx.transaction_id });
      } else if (amount >= WITHDRAWAL_MIN_THRESHOLD && amount <= WITHDRAWAL_MAX_THRESHOLD) {
        const message = `💸 **Withdrawal Alert**\n\n💵 Amount: ${amount.toFixed(2)} USDT\n💳 Withdrawal Processed\n🔗 [View Transaction](${tronscanLink})\n⏰ Time: ${new Date(tx.block_timestamp).toISOString()}`;
        alerts.push({
          type: "withdrawal",
          message,
          amount,
          txHash: tx.transaction_id,
        });
        broadcastMessages.push(message);
        logger?.info("📡 [monitorTronNetwork] Detected withdrawal", { txHash: tx.transaction_id, amount });
      }
    }

    logger?.info("✅ [monitorTronNetwork] Blockchain monitoring complete", {
      transactionsFound: transactions.length,
      broadcastCount: broadcastMessages.length,
    });

    return {
      success: true,
      alerts,
      broadcastMessages,
    };
  },
});

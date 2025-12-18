# Telegram USDT Rewards Bot - Demo System

## Project Overview
A simulated USDT rewards and booster system for Telegram with daily claims, tiered boosters, withdrawal requests, and admin management.

**Status**: Ready to test and deploy

## Features Implemented

### User Features
- **Registration**: Users register with their actual TRC20 wallet address
- **Daily Claims**: Earn 5 USDT daily (free tier)
- **Booster Tiers**: 5 packages (Free → Bronze → Silver → Gold → Diamond)
  - Bronze (10 USDT): 10 USDT/day, withdraw at 100 USDT
  - Silver (15 USDT): 15 USDT/day, withdraw at 150 USDT
  - Gold (30 USDT): 20 USDT/day, withdraw at 200 USDT
  - Diamond (50 USDT): 40 USDT/day, withdraw at 400 USDT
- **Booster Purchase**: Get payment address to send USDT (admin-configured)
- **Withdrawal Requests**: Request withdrawal when balance meets tier threshold
- **Balance & Status**: Check current balance and progress

### Admin Features
- **Set Deposit Address**: Configure TRC20 address for booster payments
- **Pending Requests**: View all pending withdrawals and booster purchases
- **Approve/Reject Withdrawals**: Admin approval workflow with broadcast notifications
- **Activate Boosters**: Confirm payment received and activate booster tier
- **Broadcast Announcements**: Send announcements to separate broadcast channel

### Commands
**User Commands:**
- `/start [TRC20_wallet]` - Register with wallet
- `/claim` - Claim daily reward
- `/balance` - Check balance
- `/boosters` - View booster packages
- `/buybooster [1-4]` - Purchase booster
- `/withdraw` - Request withdrawal
- `/help` - Show commands

**Admin Commands:**
- `/setaddress [TRC20]` - Set deposit address
- `/pending` - View pending requests
- `/approve [TX_ID]` - Approve withdrawal
- `/reject [TX_ID]` - Reject withdrawal
- `/activatebooster [USER_ID]` - Activate booster

## Architecture

### Components
1. **Agent** (`src/mastra/agents/telegramBotAgent.ts`)
   - Uses gpt-4o-mini with fallback (no API key required)
   - Has memory for conversation history
   - Access to all tools

2. **Workflow** (`src/mastra/workflows/telegramBotWorkflow.ts`)
   - 2 steps: Parse message → Send response
   - Handles Telegram API calls
   - Manages broadcast messages

3. **Tools** (`src/mastra/tools/telegramBotTools.ts`)
   - 12 tools for all user and admin operations
   - In-memory storage for demo (user data, transactions, settings)
   - TRC20 wallet validation
   - Transaction ID generation

4. **Trigger** (`src/triggers/telegramTriggers.ts`)
   - Webhook endpoint for Telegram messages
   - Extracts user info and message
   - Passes to workflow

## Environment Variables Required

**Secrets:**
- `TELEGRAM_BOT_TOKEN` - Main bot for user interactions
- `TELEGRAM_ADMIN_CHAT_ID` - Your user ID for admin commands
- `TELEGRAM_BROADCAST_BOT_TOKEN` - (Optional) Bot for announcements
- `TELEGRAM_BROADCAST_CHAT_ID` - (Optional) Channel for announcements

**Database:**
- `DATABASE_URL` - PostgreSQL connection (Replit auto-configured)

## Data Storage
- **In-Memory**: User profiles, balances, transactions, admin settings
- **PostgreSQL**: Agent memory and conversation threads
- **Note**: Data resets on restart (demo mode). For production, move to database.

## Testing
✅ **Automatic Webhook Setup** - The bot automatically registers its webhook on startup!

### On Replit (Local Testing)
1. Start the bot (already running at http://0.0.0.0:5000)
2. Message your bot in Telegram - it responds immediately

### After Publishing
1. Click "Publish" to get your public URL (https://your-app.replit.dev)
2. Webhook is **automatically registered** on startup
3. Message the bot in Telegram - it responds immediately

## Deployment Options

### 🚀 Replit Publishing (Easiest)
1. Click "Publish" button in Replit
2. Select "Autoscale Deployments"
3. **Done!** Webhook auto-registers on startup

### 🌐 Render.com Deployment
1. Create account at render.com
2. Create Web Service:
   - Build: `npm install`
   - Start: `mastra dev`
   - Port: 5000
   - Environment: Copy all secrets from Replit
3. **Done!** Webhook auto-registers on startup

### 💻 Other Platforms (Railway, Heroku, etc.)
The bot auto-detects public URL from environment variables:
- **Replit**: `REPLIT_DOMAINS`
- **Render**: `RENDER_EXTERNAL_URL`
- **Railway**: `RAILWAY_PUBLIC_DOMAIN`
- **Heroku**: `HEROKU_APP_NAME`
- **Custom**: Set `PUBLIC_URL` environment variable

### Local Testing
Run with: `npm run dev` & `./scripts/inngest.sh`

## Project Structure
```
src/
├── mastra/
│   ├── agents/
│   │   └── telegramBotAgent.ts      # Bot agent with tools
│   ├── workflows/
│   │   └── telegramBotWorkflow.ts   # 2-step workflow
│   ├── tools/
│   │   └── telegramBotTools.ts      # 12 tools for bot logic
│   ├── storage/
│   │   └── index.ts                 # PostgreSQL config
│   ├── inngest/
│   │   └── client.ts, index.ts      # Inngest config
│   └── index.ts                     # Main Mastra registration
├── triggers/
│   └── telegramTriggers.ts          # Telegram webhook handler
└── global.d.ts
```

## Technical Notes
- Uses Mastra v0.14 with Inngest for workflow orchestration
- OpenAI gpt-4o-mini (with mock fallback if no API key)
- PostgreSQL for memory storage (Replit auto-provided)
- Telegram Bot API for messaging
- TRC20 wallet format validation (T + 33 alphanumeric chars)

## Next Steps to Go Live
1. Test bot locally using the Playground
2. Deploy to Render (see instructions above)
3. Update bot webhook with your Render URL
4. Users can start registering and claiming rewards

## Demo Notes
⚠️ **Important**: This is a SIMULATION/DEMO system
- All USDT amounts and transactions are fictional
- No real cryptocurrency is handled
- Admin approval is required before any "withdrawal" is processed
- Real deployment would need proper compliance, security, and payment integration


/**
 * Automatic Telegram Webhook Registration
 * Detects the public URL and automatically sets up the webhook on startup
 */

async function getPublicUrl(): Promise<string | null> {
  // Replit
  if (process.env.REPLIT_DOMAINS) {
    const domain = process.env.REPLIT_DOMAINS.split(",")[0];
    return `https://${domain}`;
  }

  // Render.com
  if (process.env.RENDER_EXTERNAL_URL) {
    return process.env.RENDER_EXTERNAL_URL;
  }

  // Railway
  if (process.env.RAILWAY_PUBLIC_DOMAIN) {
    return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  }

  // Heroku
  if (process.env.HEROKU_APP_NAME) {
    return `https://${process.env.HEROKU_APP_NAME}.herokuapp.com`;
  }

  // Custom domain from env
  if (process.env.PUBLIC_URL) {
    return process.env.PUBLIC_URL;
  }

  return null;
}

export async function setupTelegramWebhook(logger?: any): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  if (!botToken) {
    logger?.warn("⚠️ [Webhook Setup] TELEGRAM_BOT_TOKEN not configured, skipping webhook setup");
    return;
  }

  const publicUrl = await getPublicUrl();

  if (!publicUrl) {
    logger?.warn("⚠️ [Webhook Setup] Could not detect public URL, webhook not set. Running in local mode.");
    return;
  }

  const webhookUrl = `${publicUrl}/webhooks/telegram/action`;

  logger?.info("🔗 [Webhook Setup] Setting up Telegram webhook", {
    url: webhookUrl,
  });

  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        allowed_updates: ["message"],
      }),
    });

    const result = await response.json();

    if (result.ok) {
      logger?.info("✅ [Webhook Setup] Webhook registered successfully", {
        url: webhookUrl,
      });
    } else {
      logger?.error("❌ [Webhook Setup] Failed to register webhook", {
        error: result.description,
      });
    }
  } catch (error) {
    logger?.error("❌ [Webhook Setup] Error setting up webhook", { error });
  }
}

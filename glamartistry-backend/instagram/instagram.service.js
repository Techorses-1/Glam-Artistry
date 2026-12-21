const InstagramPost = require("./InstagramPost.model");

const GRAPH_URL = "https://graph.facebook.com/v21.0";
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- Low-level call to the Graph API ----------
async function callGraph(path, params) {
    const url = new URL(`${GRAPH_URL}${path}`);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const json = await res.json().catch(() => ({}));

    if (!res.ok || json.error) {
        let message = json.error?.message || `Instagram API error (HTTP ${res.status})`;
        if (json.error?.code === 190) {
            message += " | Token expired or invalid: generate a new token and update IG_ACCESS_TOKEN in .env";
        }
        throw new Error(message);
    }
    return json;
}

// ---------- Warn in the logs when the token is close to expiring ----------
function warnIfExpiringSoon() {
    const raw = process.env.IG_TOKEN_EXPIRES_AT;
    if (!raw) return;

    const expiresAt = new Date(raw);
    if (Number.isNaN(expiresAt.getTime())) return;

    const daysLeft = Math.ceil((expiresAt.getTime() - Date.now()) / DAY_MS);
    if (daysLeft <= 7) {
        console.warn(
            `[Instagram] WARNING: token expires in ${daysLeft} day(s). Ask for a new token and update IG_ACCESS_TOKEN.`
        );
    }
}

// ---------- Fetch latest posts and save them in MongoDB ----------
async function syncPosts() {
    const token = (process.env.IG_ACCESS_TOKEN || "").trim();
    const accountId = (process.env.IG_ACCOUNT_ID || "").trim();

    if (!token || !accountId) {
        throw new Error("Set IG_ACCESS_TOKEN and IG_ACCOUNT_ID in .env");
    }

    warnIfExpiringSoon();

    const limit = Number(process.env.IG_FETCH_LIMIT) || 25;

    const json = await callGraph(`/${accountId}/media`, {
        fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp",
        limit,
        access_token: token,
    });

    const items = json.data || [];
    if (items.length === 0) return { saved: 0 };

    await InstagramPost.bulkWrite(
        items.map((item) => ({
            updateOne: {
                filter: { instagramId: item.id },
                update: {
                    $set: {
                        instagramId: item.id,
                        caption: item.caption || "",
                        mediaType: item.media_type,
                        mediaUrl: item.media_url || "",
                        thumbnailUrl: item.thumbnail_url || "",
                        permalink: item.permalink,
                        timestamp: new Date(item.timestamp),
                    },
                },
                upsert: true,
            },
        }))
    );

    // Remove posts that were deleted on Instagram
    await InstagramPost.deleteMany({ instagramId: { $nin: items.map((i) => i.id) } });

    return { saved: items.length };
}

module.exports = { syncPosts };
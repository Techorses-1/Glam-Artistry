const cron = require("node-cron");
const { syncPosts } = require("./instagram.service");

async function runSync() {
    try {
        const result = await syncPosts();
        console.log(`[Instagram] Synced ${result.saved} posts`);
    } catch (error) {
        console.error("[Instagram] Sync failed:", error.message);
    }
}

function startInstagramJobs() {
    if (!process.env.IG_ACCESS_TOKEN || !process.env.IG_ACCOUNT_ID) {
        console.log("[Instagram] IG_ACCESS_TOKEN or IG_ACCOUNT_ID missing in .env, jobs not started");
        return;
    }

    // Every hour: fetch the latest posts (Instagram image links are temporary)
    cron.schedule("0 * * * *", runSync);

    // Run once shortly after server start so the feed is filled immediately
    setTimeout(runSync, 5000);

    console.log("[Instagram] Cron job scheduled (hourly sync)");
}

module.exports = { startInstagramJobs };
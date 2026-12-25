import { Router } from "express";
import jwt from "jsonwebtoken";
import { requireAuth } from "../middleware/auth.js";
import { InstagramAccount } from "../models/InstagramAccount.js";
import { InstagramComment } from "../models/InstagramComment.js";
import { InstagramPost } from "../models/InstagramPost.js";

const router = Router();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:8000";
const JWT_SECRET = process.env.JWT_SECRET || "dev_fallback_secret_change_me";

const DEMO_POSTS = [
  {
    igPostId: "demo_post_1",
    caption: "Summer Collection — lightweight essentials now live",
    publishedDaysAgo: 12,
    comments: [
      { id: "dc_101", author: "sara.k", text: "Love the clean design and fast delivery!" },
      { id: "dc_102", author: "ali_99", text: "Great quality fabric and smooth checkout experience" },
      { id: "dc_103", author: "zainab.m", text: "Awesome collection, very happy with my order" },
      { id: "dc_104", author: "omar.t", text: "Checkout keeps timing out with errors" },
    ],
  },
  {
    igPostId: "demo_post_2",
    caption: "New Arrivals — fresh drops for the weekend",
    publishedDaysAgo: 8,
    comments: [
      { id: "dc_201", author: "hira.a", text: "Super clean look and very fast shipping" },
      { id: "dc_202", author: "bilal.dev", text: "Great performance on the new mobile site" },
      { id: "dc_203", author: "noor_f", text: "Terrible latency when loading product images" },
      { id: "dc_204", author: "fahad.s", text: "Slow response time on the order page" },
    ],
  },
  {
    igPostId: "demo_post_3",
    caption: "Customer Favourite — restocked by popular demand",
    publishedDaysAgo: 4,
    comments: [
      { id: "dc_301", author: "maham.r", text: "Broken checkout flow after the latest update" },
      { id: "dc_302", author: "danish.k", text: "Very frustrating experience with constant 500 errors" },
      { id: "dc_303", author: "ayesha.n", text: "Login page hangs indefinitely when submitting" },
      { id: "dc_304", author: "usman.b", text: "Excellent product and intuitive ordering" },
    ],
  },
  {
    igPostId: "demo_post_4",
    caption: "Winter Sale — limited time offers",
    publishedDaysAgo: 1,
    comments: [
      { id: "dc_401", author: "komal.z", text: "Best experience I have had all week, zero issues" },
      { id: "dc_402", author: "hamza.r", text: "Simple, fast, and reliable service" },
      { id: "dc_403", author: "faraz.m", text: "Great stability and fast database sync" },
    ],
  },
];

async function scoreBatchWithExistingModel(texts) {
  const response = await fetch(`${ML_SERVICE_URL}/predict-batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texts }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`ML service error (${response.status}): ${detail}`);
  }
  return response.json();
}

async function analyzePendingComments(userId) {
  const pending = await InstagramComment.find({
    userId,
    analysisStatus: "pending",
  }).limit(100);

  if (pending.length === 0) return 0;

  const texts = pending.map((c) => c.text);
  const scored = await scoreBatchWithExistingModel(texts);
  const now = new Date();

  const bulkOps = pending.map((comment, idx) => {
    const res = scored.results[idx];
    return {
      updateOne: {
        filter: { _id: comment._id },
        update: {
          $set: {
            prediction: res?.prediction || null,
            confidence: res?.confidence ?? null,
            analysisStatus: res ? "analyzed" : "failed",
            analyzedAt: now,
          },
        },
      },
    };
  });

  if (bulkOps.length > 0) {
    await InstagramComment.bulkWrite(bulkOps);
  }

  return pending.length;
}

async function recalculatePostStats(userId) {
  const posts = await InstagramPost.find({ userId });
  for (const post of posts) {
    const [positiveCount, negativeCount] = await Promise.all([
      InstagramComment.countDocuments({
        userId,
        postId: post._id,
        analysisStatus: "analyzed",
        prediction: "positive",
      }),
      InstagramComment.countDocuments({
        userId,
        postId: post._id,
        analysisStatus: "analyzed",
        prediction: "negative",
      }),
    ]);

    post.positiveCount = positiveCount;
    post.negativeCount = negativeCount;
    post.analyzedCount = positiveCount + negativeCount;
    await post.save();
  }
}

router.get("/auth-url", requireAuth, (req, res) => {
  const clientId = process.env.META_APP_ID;
  const configId = process.env.META_CONFIG_ID;
  const redirectUri =
    process.env.INSTAGRAM_REDIRECT_URI ||
    `${req.protocol}://${req.get("host")}/api/instagram/callback`;

  if (!clientId || !process.env.META_APP_SECRET) {
    return res.json({
      configured: false,
      message:
        "META_APP_ID and META_APP_SECRET are not configured yet. Use Demo Mode or add Meta App credentials to .env.",
    });
  }

  const state = jwt.sign({ sub: req.user.id, purpose: "ig_oauth" }, JWT_SECRET, {
    expiresIn: "15m",
  });

  if (configId) {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      config_id: configId,
      response_type: "code",
      state,
    });
    return res.json({
      configured: true,
      url: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`,
    });
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "instagram_business_basic,instagram_business_manage_comments",
    response_type: "code",
    state,
  });

  return res.json({
    configured: true,
    url: `https://www.instagram.com/oauth/authorize?${params.toString()}`,
  });
});

router.get("/callback", async (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || "/";
  const { code, state, error } = req.query;

  if (error || !code || !state) {
    return res.redirect(`${frontendUrl}?ig=error`);
  }

  try {
    const payload = jwt.verify(String(state), JWT_SECRET);
    if (payload.purpose !== "ig_oauth" || !payload.sub) {
      return res.redirect(`${frontendUrl}?ig=error`);
    }

    const redirectUri =
      process.env.INSTAGRAM_REDIRECT_URI ||
      `${req.protocol}://${req.get("host")}/api/instagram/callback`;

    if (process.env.META_CONFIG_ID) {
      const tokenParams = new URLSearchParams({
        client_id: process.env.META_APP_ID || "",
        client_secret: process.env.META_APP_SECRET || "",
        redirect_uri: redirectUri,
        code: String(code),
      });
      const tokenRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`
      );
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        throw new Error(tokenData.error?.message || "Failed to exchange Unified Login code");
      }

      const pagesRes = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account{id,username}&access_token=${encodeURIComponent(tokenData.access_token)}`
      );
      const pagesData = await pagesRes.json();
      const pageWithIg = (pagesData.data || []).find((p) => p.instagram_business_account);

      let igId = pageWithIg?.instagram_business_account?.id;
      let igUsername = pageWithIg?.instagram_business_account?.username || pageWithIg?.name;

      let debugData = null;
      // In Unified Login, Instagram assets can be granted directly without a Facebook Page
      if (!igId) {
        const appToken = `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`;
        const debugRes = await fetch(
          `https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(tokenData.access_token)}&access_token=${encodeURIComponent(appToken)}`
        );
        debugData = await debugRes.json();
        const scopes = debugData.data?.granular_scopes || [];
        const igScope =
          scopes.find(
            (s) => s.scope?.startsWith("instagram_") && Array.isArray(s.target_ids) && s.target_ids.length > 0
          ) ||
          scopes.find((s) => Array.isArray(s.target_ids) && s.target_ids.length > 0);
        igId = igScope?.target_ids?.[0];

        if (igId) {
          const igRes = await fetch(
            `https://graph.facebook.com/v21.0/${igId}?fields=id,username&access_token=${encodeURIComponent(tokenData.access_token)}`
          );
          if (igRes.ok) {
            const igData = await igRes.json();
            igUsername = igData.username || igUsername;
          }
        }
      }

      // Also check Business Portfolio owned/client Instagram accounts
      if (!igId) {
        const bizRes = await fetch(
          `https://graph.facebook.com/v21.0/me/businesses?fields=id,name,owned_instagram_accounts{id,username},client_instagram_accounts{id,username}&access_token=${encodeURIComponent(tokenData.access_token)}`
        );
        const bizData = await bizRes.json();
        for (const biz of bizData.data || []) {
          const igAcc =
            biz.owned_instagram_accounts?.data?.[0] ||
            biz.client_instagram_accounts?.data?.[0];
          if (igAcc?.id) {
            igId = igAcc.id;
            igUsername = igAcc.username || biz.name;
            break;
          }
        }
        if (!igId) {
          console.error(
            "Unified Login asset lookup details:",
            JSON.stringify({ pagesData, bizData, debugData })
          );
        }
      }

      if (!igId) {
        throw new Error("No Instagram Business account found in authorized assets");
      }

      await InstagramAccount.findOneAndUpdate(
        { userId: payload.sub },
        {
          userId: payload.sub,
          igUserId: String(igId),
          username: igUsername || "instagram_business",
          connected: true,
          isDemo: false,
          authProvider: "facebook_unified",
          accessToken: tokenData.access_token,
          tokenExpiresAt: new Date(Date.now() + (tokenData.expires_in || 5184000) * 1000),
          permissions: ["instagram_basic", "instagram_manage_comments"],
        },
        { upsert: true, new: true }
      );

      return res.redirect(`${frontendUrl}?ig=connected`);
    }

    const tokenForm = new URLSearchParams({
      client_id: process.env.META_APP_ID || "",
      client_secret: process.env.META_APP_SECRET || "",
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code: String(code),
    });

    const shortRes = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body: tokenForm,
    });
    const shortData = await shortRes.json();
    if (!shortRes.ok || !shortData.access_token) {
      throw new Error(shortData.error_message || "Failed to exchange OAuth code");
    }

    let finalToken = shortData.access_token;
    let expiresIn = 3600;

    // Upgrade to long-lived Instagram user token when available
    const longParams = new URLSearchParams({
      grant_type: "ig_exchange_token",
      client_secret: process.env.META_APP_SECRET || "",
      access_token: shortData.access_token,
    });
    const longRes = await fetch(
      `https://graph.instagram.com/access_token?${longParams.toString()}`
    );
    if (longRes.ok) {
      const longData = await longRes.json();
      if (longData.access_token) {
        finalToken = longData.access_token;
        expiresIn = longData.expires_in || 5184000;
      }
    }

    const meRes = await fetch(
      `https://graph.instagram.com/v21.0/me?fields=id,username&access_token=${encodeURIComponent(finalToken)}`
    );
    const meData = await meRes.json();

    await InstagramAccount.findOneAndUpdate(
      { userId: payload.sub },
      {
        userId: payload.sub,
        igUserId: String(meData.id || shortData.user_id || "unknown"),
        username: meData.username || "instagram_business",
        connected: true,
        isDemo: false,
        accessToken: finalToken,
        tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
        permissions: ["instagram_business_basic", "instagram_business_manage_comments"],
      },
      { upsert: true, new: true }
    );

    return res.redirect(`${frontendUrl}?ig=connected`);
  } catch (err) {
    console.error("Instagram OAuth callback error:", err.message);
    return res.redirect(`${frontendUrl}?ig=error`);
  }
});

router.post("/demo-connect", requireAuth, async (req, res, next) => {
  try {
    const account = await InstagramAccount.findOneAndUpdate(
      { userId: req.user.id },
      {
        userId: req.user.id,
        igUserId: "demo_ig_business_01",
        username: "pulseml.store (Demo)",
        connected: true,
        isDemo: true,
        accessToken: null,
        tokenExpiresAt: null,
        permissions: ["instagram_business_basic", "instagram_business_manage_comments"],
        lastSyncedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    for (const item of DEMO_POSTS) {
      const post = await InstagramPost.findOneAndUpdate(
        { userId: req.user.id, igPostId: item.igPostId },
        {
          userId: req.user.id,
          accountId: account._id,
          igPostId: item.igPostId,
          caption: item.caption,
          publishedAt: new Date(Date.now() - item.publishedDaysAgo * 86400000),
        },
        { upsert: true, new: true }
      );

      for (const c of item.comments) {
        await InstagramComment.findOneAndUpdate(
          { userId: req.user.id, igCommentId: c.id },
          {
            $setOnInsert: {
              userId: req.user.id,
              postId: post._id,
              igPostId: item.igPostId,
              igCommentId: c.id,
              text: c.text,
              authorUsername: c.author,
              commentedAt: new Date(),
              analysisStatus: "pending",
            },
          },
          { upsert: true }
        );
      }
    }

    const newlyAnalyzed = await analyzePendingComments(req.user.id);
    await recalculatePostStats(req.user.id);

    return res.json({
      connected: true,
      newlyAnalyzed,
      username: account.username,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/sync", requireAuth, async (req, res, next) => {
  try {
    const account = await InstagramAccount.findOne({
      userId: req.user.id,
      connected: true,
    });

    if (!account) {
      return res.status(400).json({ error: "No connected Instagram account found" });
    }

    if (!account.isDemo) {
      if (!account.accessToken) {
        return res.status(401).json({ error: "Instagram access token missing; please reconnect" });
      }

      const isUnified = account.authProvider === "facebook_unified";
      const graphBase = isUnified
        ? `https://graph.facebook.com/v21.0/${account.igUserId}`
        : "https://graph.instagram.com/v21.0/me";
      const commentBase = isUnified
        ? "https://graph.facebook.com/v21.0"
        : "https://graph.instagram.com/v21.0";

      const mediaRes = await fetch(
        `${graphBase}/media?fields=id,caption,comments_count,media_url,thumbnail_url,permalink,timestamp&limit=25&access_token=${encodeURIComponent(account.accessToken)}`
      );
      const mediaData = await mediaRes.json();
      if (!mediaRes.ok) {
        throw new Error(mediaData.error?.message || "Failed to fetch Instagram media");
      }

      let commentErrors = 0;
      for (const m of mediaData.data || []) {
        const post = await InstagramPost.findOneAndUpdate(
          { userId: req.user.id, igPostId: m.id },
          {
            userId: req.user.id,
            accountId: account._id,
            igPostId: m.id,
            caption: m.caption || "(No caption)",
            mediaUrl: m.thumbnail_url || m.media_url || null,
            permalink: m.permalink || null,
            publishedAt: m.timestamp ? new Date(m.timestamp) : null,
          },
          { upsert: true, new: true }
        );

        const commentsRes = await fetch(
          `${commentBase}/${m.id}/comments?fields=id,text,timestamp,username,from&limit=50&access_token=${encodeURIComponent(account.accessToken)}`
        );
        const commentsData = await commentsRes.json();
        if (!commentsRes.ok) {
          commentErrors += 1;
          if (commentErrors <= 2) {
            console.error(
              `Instagram comments fetch error for media ${m.id}:`,
              JSON.stringify(commentsData)
            );
          }
          continue;
        }
        for (const c of commentsData.data || []) {
          if (!c.text) continue;
          await InstagramComment.findOneAndUpdate(
            { userId: req.user.id, igCommentId: c.id },
            {
              $setOnInsert: {
                userId: req.user.id,
                postId: post._id,
                igPostId: m.id,
                igCommentId: c.id,
                text: c.text,
                authorUsername: c.username || c.from?.username || null,
                commentedAt: c.timestamp ? new Date(c.timestamp) : new Date(),
                analysisStatus: "pending",
              },
            },
            { upsert: true }
          );
        }
      }
    }

    const newlyAnalyzed = await analyzePendingComments(req.user.id);
    await recalculatePostStats(req.user.id);

    account.lastSyncedAt = new Date();
    await account.save();

    return res.json({ synced: true, newlyAnalyzed, lastSyncedAt: account.lastSyncedAt });
  } catch (err) {
    return next(err);
  }
});

router.post("/disconnect", requireAuth, async (req, res, next) => {
  try {
    const account = await InstagramAccount.findOne({ userId: req.user.id });
    if (account) {
      account.connected = false;
      account.accessToken = null;
      await account.save();
    }
    await Promise.all([
      InstagramComment.deleteMany({ userId: req.user.id }),
      InstagramPost.deleteMany({ userId: req.user.id }),
    ]);
    return res.json({ disconnected: true });
  } catch (err) {
    return next(err);
  }
});

router.get("/dashboard", requireAuth, async (req, res, next) => {
  try {
    const account = await InstagramAccount.findOne({ userId: req.user.id })
      .select("-accessToken")
      .lean();

    if (!account || !account.connected) {
      return res.json({
        account: null,
        overview: {
          postsAnalyzed: 0,
          commentsAnalyzed: 0,
          positiveCount: 0,
          negativeCount: 0,
          positivePct: 0,
          negativePct: 0,
        },
        posts: [],
      });
    }

    const posts = await InstagramPost.find({ userId: req.user.id })
      .sort({ publishedAt: -1, createdAt: -1 })
      .lean();

    const commentsAnalyzed = posts.reduce((sum, p) => sum + (p.analyzedCount || 0), 0);
    const positiveCount = posts.reduce((sum, p) => sum + (p.positiveCount || 0), 0);
    const negativeCount = posts.reduce((sum, p) => sum + (p.negativeCount || 0), 0);

    const positivePct =
      commentsAnalyzed > 0 ? Math.round((positiveCount / commentsAnalyzed) * 100) : 0;
    const negativePct = commentsAnalyzed > 0 ? 100 - positivePct : 0;

    return res.json({
      account,
      overview: {
        postsAnalyzed: posts.length,
        commentsAnalyzed,
        positiveCount,
        negativeCount,
        positivePct,
        negativePct,
      },
      posts,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/posts/:id/comments", requireAuth, async (req, res, next) => {
  try {
    const post = await InstagramPost.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!post) {
      return res.status(404).json({ error: "Instagram post not found" });
    }

    const query = { userId: req.user.id, postId: post._id };
    const sentiment = String(req.query.sentiment || "").toLowerCase();
    if (sentiment === "positive" || sentiment === "negative") {
      query.prediction = sentiment;
    }

    const comments = await InstagramComment.find(query)
      .sort({ commentedAt: -1, createdAt: -1 })
      .lean();

    return res.json({ post, comments });
  } catch (err) {
    return next(err);
  }
});

export default router;

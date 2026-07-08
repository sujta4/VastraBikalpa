const express = require("express");
const route = express.Router();
const User = require("../models/Auth");
const Product = require("../models/Blogs");
const fetchuser = require("../middleware/fetchuser");
require("dotenv").config();

const MAX_SEARCH_HISTORY = 20;
const MAX_VIEW_HISTORY = 50;
const RECENT_SIGNAL_COUNT = 10;

// Record a search term so it can influence future recommendations.
// POST http://localhost:8000/api/recomendation/search
route.post("/search", fetchuser, async (req, res) => {
  try {
    const { term } = req.body;
    if (!term || !term.trim()) {
      return res.status(400).json({ error: "Search term is required" });
    }
    await User.findByIdAndUpdate(req.user.id, {
      $push: {
        searchHistory: {
          $each: [{ term: term.trim(), date: new Date() }],
          $position: 0,
          $slice: MAX_SEARCH_HISTORY,
        },
      },
    });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// Record that a user viewed a product so it can influence future recommendations.
// POST http://localhost:8000/api/recomendation/view/:productId
route.post("/view/:productId", fetchuser, async (req, res) => {
  try {
    const { productId } = req.params;
    // Drop any earlier record of this product first so it moves back to the front.
    await User.findByIdAndUpdate(req.user.id, {
      $pull: { viewedProducts: { productId } },
    });
    await User.findByIdAndUpdate(req.user.id, {
      $push: {
        viewedProducts: {
          $each: [{ productId, date: new Date() }],
          $position: 0,
          $slice: MAX_VIEW_HISTORY,
        },
      },
    });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ---------- Collaborative filtering: based on what similar users purchased ----------
function cosineSimilarity(userA, userB) {
  const setA = new Set(userA.likedProducts.map(String));
  const setB = new Set(userB.likedProducts.map(String));
  const intersection = new Set([...setA].filter((x) => setB.has(x))).size;
  const denominator = Math.sqrt(setA.size) * Math.sqrt(setB.size);
  return denominator === 0 ? 0 : intersection / denominator;
}

async function collaborativeScores(targetUser) {
  const allUsers = await User.find({ _id: { $ne: targetUser._id } }).select(
    "likedProducts"
  );

  const scores = new Map();
  for (const user of allUsers) {
    const score = cosineSimilarity(targetUser, user);
    if (score <= 0) continue;
    for (const productId of user.likedProducts) {
      const id = String(productId);
      scores.set(id, (scores.get(id) || 0) + score);
    }
  }
  return scores;
}

// ---------- Content-based filtering: based on recent searches and viewed products ----------
function contentScores(targetUser, allProducts) {
  const scores = new Map();

  const recentViewIds = targetUser.viewedProducts
    .slice(0, RECENT_SIGNAL_COUNT)
    .map((v) => String(v.productId));

  const viewedProducts = recentViewIds
    .map((id) => allProducts.find((p) => String(p._id) === id))
    .filter(Boolean);

  // Products sharing category/subcategory/gender with recently viewed items score higher,
  // weighted so the most recently viewed items matter most.
  viewedProducts.forEach((viewed, index) => {
    const weight = RECENT_SIGNAL_COUNT - index;
    allProducts.forEach((product) => {
      if (String(product._id) === String(viewed._id)) return;
      let match = 0;
      if (String(product.categoryId) === String(viewed.categoryId)) match += 2;
      if (
        viewed.subcategoryId &&
        String(product.subcategoryId) === String(viewed.subcategoryId)
      )
        match += 2;
      if (Number(product.gendertype) === Number(viewed.gendertype)) match += 1;
      if (match > 0) {
        const id = String(product._id);
        scores.set(id, (scores.get(id) || 0) + match * weight);
      }
    });
  });

  // Products whose title/description/category match recent search keywords score higher too.
  const recentSearches = targetUser.searchHistory
    .slice(0, RECENT_SIGNAL_COUNT)
    .map((s) => s.term.toLowerCase());

  recentSearches.forEach((term, index) => {
    const weight = RECENT_SIGNAL_COUNT - index;
    allProducts.forEach((product) => {
      const haystack = [
        product.title,
        product.description,
        product.categoryName,
        product.subcategoryName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (haystack.includes(term)) {
        const id = String(product._id);
        scores.set(id, (scores.get(id) || 0) + 3 * weight);
      }
    });
  });

  return scores;
}

// GET http://localhost:8000/api/recomendation/recommend
route.get("/recommend", fetchuser, async (req, res) => {
  try {
    const targetUser = await User.findById(req.user.id);
    if (!targetUser) return res.status(404).json({ error: "User not found" });

    const allProducts = await Product.find();
    const excluded = new Set(targetUser.likedProducts.map(String));

    const collabScores = await collaborativeScores(targetUser);
    const contentBasedScores = contentScores(targetUser, allProducts);

    const combined = new Map();
    // Purchase-history signal (collaborative filtering) is a stronger intent signal
    // than a single view or search, so it's weighted higher.
    for (const [id, score] of collabScores) {
      combined.set(id, (combined.get(id) || 0) + score * 5);
    }
    for (const [id, score] of contentBasedScores) {
      combined.set(id, (combined.get(id) || 0) + score);
    }

    const ranked = [...combined.entries()]
      .filter(([id]) => !excluded.has(id))
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    let recommended = ranked
      .map((id) => allProducts.find((p) => String(p._id) === id))
      .filter(Boolean);

    // New users (no purchases/searches/views yet) get sensible defaults instead of an empty list.
    if (recommended.length < 8) {
      const fallback = [...allProducts]
        .filter((p) => !excluded.has(String(p._id)))
        .filter((p) => !recommended.some((r) => String(r._id) === String(p._id)))
        .sort(
          (a, b) =>
            b.likeId.length - a.likeId.length ||
            new Date(b.date) - new Date(a.date)
        );
      recommended = [...recommended, ...fallback];
    }

    res.json(recommended.slice(0, 10));
  } catch (error) {
    console.error("Error in recommendation:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

module.exports = route;

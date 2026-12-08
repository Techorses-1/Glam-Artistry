const express = require("express");
const router = express.Router();
const Category = require("../models/Category");
const Product = require("../models/Product");
const authAdmin = require("../middleware/authAdmin");

const capitalizeFirstLetter = (str) => {
    return str.charAt(0).toUpperCase() + str.slice(1);
};

// Capitalize every word, used for menu labels
const formatName = (str) => str.split(" ").map(capitalizeFirstLetter).join(" ");

// ========== PUBLIC MENU ==========

// GET /api/categories/menu
router.get("/menu", async (req, res) => {
    try {
        const [mainCategories, subCategories, pairs] = await Promise.all([
            Category.find({ type: "main", status: "active" }).sort({ createdAt: 1 }).lean(),
            Category.find({ type: "sub", status: "active" }).sort({ name: 1 }).lean(),
            // Unique main + sub combinations that exist in products
            Product.aggregate([
                { $group: { _id: { main: "$mainCategory", sub: "$subCategory" }, count: { $sum: 1 } } },
            ]),
        ]);

        const data = mainCategories.map((main) => ({
            _id: main._id,
            name: main.name,
            displayName: formatName(main.name),
            image: main.image,
            subCategories: subCategories.flatMap((sub) => {
                const pair = pairs.find((p) => p._id.main === main.name && p._id.sub === sub.name);
                if (!pair) return [];
                return [{
                    _id: sub._id,
                    name: sub.name,
                    displayName: formatName(sub.name),
                    image: sub.image,
                    productCount: pair.count,
                }];
            }),
        }));

        res.json({ success: true, data });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== MAIN CATEGORY APIs ==========

// CREATE MAIN CATEGORY
// POST /api/categories/main/create
router.post("/main/create", authAdmin, async (req, res) => {
    try {
        let { name, image, status } = req.body;

        if (!name) {
            return res.status(400).json({ success: false, message: "Name is required" });
        }

        name = name.toLowerCase().trim();

        const existing = await Category.findOne({ name, type: "main" });
        if (existing) {
            return res.status(400).json({
                success: false,
                message: `Main category "${capitalizeFirstLetter(name)}" already exists`
            });
        }

        const category = await Category.create({
            name,
            type: "main",
            image: image || "",
            status: status || "active",
        });

        res.status(201).json({
            success: true,
            message: "Main category created",
            data: { ...category.toObject(), displayName: capitalizeFirstLetter(category.name) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET ALL MAIN CATEGORIES
// GET /api/categories/main/get-all
router.get("/main/get-all", authAdmin, async (req, res) => {
    try {
        const categories = await Category.find({ type: "main" }).sort({ createdAt: -1 });
        const formatted = categories.map(cat => ({
            ...cat.toObject(),
            displayName: capitalizeFirstLetter(cat.name)
        }));
        res.json({ success: true, data: formatted });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET SINGLE MAIN CATEGORY
// GET /api/categories/main/get/:id
router.get("/main/get/:id", authAdmin, async (req, res) => {
    try {
        const category = await Category.findOne({ _id: req.params.id, type: "main" });
        if (!category) {
            return res.status(404).json({ success: false, message: "Main category not found" });
        }
        res.json({
            success: true,
            data: { ...category.toObject(), displayName: capitalizeFirstLetter(category.name) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// UPDATE MAIN CATEGORY
// PUT /api/categories/main/update/:id
router.put("/main/update/:id", authAdmin, async (req, res) => {
    try {
        let { name, image, status } = req.body;
        const existing = await Category.findOne({ _id: req.params.id, type: "main" });

        if (!existing) {
            return res.status(404).json({ success: false, message: "Main category not found" });
        }

        const oldName = existing.name;

        if (name) {
            name = name.toLowerCase().trim();
            const duplicate = await Category.findOne({ name, type: "main", _id: { $ne: req.params.id } });
            if (duplicate) {
                return res.status(400).json({
                    success: false,
                    message: `Main category "${capitalizeFirstLetter(name)}" already exists`
                });
            }
            existing.name = name;
        }

        if (image !== undefined) existing.image = image;
        if (status !== undefined) existing.status = status;

        await existing.save();

        // Keep products linked after a rename
        if (existing.name !== oldName) {
            await Product.updateMany({ mainCategory: oldName }, { $set: { mainCategory: existing.name } });
        }

        res.json({
            success: true,
            message: "Main category updated",
            data: { ...existing.toObject(), displayName: capitalizeFirstLetter(existing.name) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// DELETE MAIN CATEGORY
// DELETE /api/categories/main/delete/:id
router.delete("/main/delete/:id", authAdmin, async (req, res) => {
    try {
        const category = await Category.findOne({ _id: req.params.id, type: "main" });
        if (!category) {
            return res.status(404).json({ success: false, message: "Main category not found" });
        }

        const productCount = await Product.countDocuments({ mainCategory: category.name });
        if (productCount > 0) {
            return res.status(400).json({
                success: false,
                message: `Cannot delete. ${productCount} product(s) are using this main category`
            });
        }

        await category.deleteOne();
        res.json({ success: true, message: "Main category deleted" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== SUB CATEGORY APIs ==========

// CREATE SUB CATEGORY
// POST /api/categories/sub/create
router.post("/sub/create", authAdmin, async (req, res) => {
    try {
        let { name, image, status } = req.body;

        if (!name) {
            return res.status(400).json({ success: false, message: "Name is required" });
        }

        name = name.toLowerCase().trim();

        const existing = await Category.findOne({ name, type: "sub" });
        if (existing) {
            return res.status(400).json({
                success: false,
                message: `Sub category "${capitalizeFirstLetter(name)}" already exists`
            });
        }

        const category = await Category.create({
            name,
            type: "sub",
            image: image || "",
            status: status || "active",
        });

        res.status(201).json({
            success: true,
            message: "Sub category created",
            data: { ...category.toObject(), displayName: capitalizeFirstLetter(category.name) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET ALL SUB CATEGORIES
// GET /api/categories/sub/get-all
router.get("/sub/get-all", authAdmin, async (req, res) => {
    try {
        const categories = await Category.find({ type: "sub" }).sort({ createdAt: -1 });
        const formatted = categories.map(cat => ({
            ...cat.toObject(),
            displayName: capitalizeFirstLetter(cat.name)
        }));
        res.json({ success: true, data: formatted });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET SINGLE SUB CATEGORY
// GET /api/categories/sub/get/:id
router.get("/sub/get/:id", authAdmin, async (req, res) => {
    try {
        const category = await Category.findOne({ _id: req.params.id, type: "sub" });
        if (!category) {
            return res.status(404).json({ success: false, message: "Sub category not found" });
        }
        res.json({
            success: true,
            data: { ...category.toObject(), displayName: capitalizeFirstLetter(category.name) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// UPDATE SUB CATEGORY
// PUT /api/categories/sub/update/:id
router.put("/sub/update/:id", authAdmin, async (req, res) => {
    try {
        let { name, image, status } = req.body;
        const existing = await Category.findOne({ _id: req.params.id, type: "sub" });

        if (!existing) {
            return res.status(404).json({ success: false, message: "Sub category not found" });
        }

        const oldName = existing.name;

        if (name) {
            name = name.toLowerCase().trim();
            const duplicate = await Category.findOne({ name, type: "sub", _id: { $ne: req.params.id } });
            if (duplicate) {
                return res.status(400).json({
                    success: false,
                    message: `Sub category "${capitalizeFirstLetter(name)}" already exists`
                });
            }
            existing.name = name;
        }

        if (image !== undefined) existing.image = image;
        if (status !== undefined) existing.status = status;

        await existing.save();

        // Keep products linked after a rename
        if (existing.name !== oldName) {
            await Product.updateMany({ subCategory: oldName }, { $set: { subCategory: existing.name } });
        }

        res.json({
            success: true,
            message: "Sub category updated",
            data: { ...existing.toObject(), displayName: capitalizeFirstLetter(existing.name) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// DELETE SUB CATEGORY
// DELETE /api/categories/sub/delete/:id
router.delete("/sub/delete/:id", authAdmin, async (req, res) => {
    try {
        const category = await Category.findOne({ _id: req.params.id, type: "sub" });
        if (!category) {
            return res.status(404).json({ success: false, message: "Sub category not found" });
        }

        const productCount = await Product.countDocuments({ subCategory: category.name });
        if (productCount > 0) {
            return res.status(400).json({
                success: false,
                message: `Cannot delete. ${productCount} product(s) are using this sub category`
            });
        }

        await category.deleteOne();
        res.json({ success: true, message: "Sub category deleted" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
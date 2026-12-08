import React, { useEffect, useState } from "react";
import { useParams, useSearchParams, useNavigate, Link } from "react-router-dom";
import { FiHeart, FiSearch, FiX, FiChevronLeft, FiChevronRight, FiArrowUpRight } from "react-icons/fi";
import { motion } from "framer-motion";
import { toast } from "react-toastify";
import "./CategoryPage.scss";

const API = import.meta.env.VITE_API_URL;
const PAGE_SIZE = 20;

const formatName = (str = "") =>
    str.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const getCheapestVariation = (item) => {
    if (!item.variations?.length) return null;
    return item.variations.reduce(
        (min, v) => (v.sellingPrice < min.sellingPrice ? v : min),
        item.variations[0]
    );
};

// Page numbers with gaps, for example: 1 ... 4 5 6 ... 12
const getPageList = (current, total) => {
    const pages = [...new Set([1, current - 1, current, current + 1, total])]
        .filter((p) => p >= 1 && p <= total)
        .sort((a, b) => a - b);

    return pages.flatMap((p, i) => (i > 0 && p - pages[i - 1] > 1 ? [`gap-${p}`, p] : [p]));
};

const ProductCard = ({ item, index, wished, onWishlist }) => {
    const navigate = useNavigate();
    const cheapest = getCheapestVariation(item);
    const price = cheapest?.sellingPrice ?? item.minPrice ?? 0;
    const oldPrice = cheapest?.originalPrice ?? item.originalPrice ?? 0;
    const discount = oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
    const secondImage = cheapest?.images?.[0];

    return (
        <motion.article
            className="cp-card"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: (index % 4) * 0.08 }}
            onClick={() => navigate(`/product/${item.slug || item.productId}`)}
        >
            <div className={`cp-card__media ${secondImage ? "has-alt" : ""}`}>
                <img className="cp-card__img" src={item.thumbnail} alt={item.name} loading="lazy" />
                {secondImage && (
                    <img className="cp-card__img cp-card__img--alt" src={secondImage} alt="" loading="lazy" />
                )}

                {discount > 0 && <span className="cp-card__badge">{discount}% OFF</span>}

                {cheapest && (
                    <button
                        type="button"
                        className={`cp-card__wishlist ${wished ? "active" : ""}`}
                        aria-label="Toggle wishlist"
                        onClick={(e) => {
                            e.stopPropagation();
                            onWishlist(item, cheapest);
                        }}
                    >
                        <FiHeart />
                    </button>
                )}

                <span className="cp-card__view">
                    View Product <FiArrowUpRight />
                </span>
            </div>

            <div className="cp-card__info">
                <p className="cp-card__name">{item.name}</p>
                <p className="cp-card__category">{formatName(item.subCategory)}</p>
                <div className="cp-card__pricing">
                    <span className="cp-card__price">₹{price.toFixed(2)}</span>
                    {discount > 0 && <span className="cp-card__old-price">₹{oldPrice.toFixed(2)}</span>}
                </div>
            </div>
        </motion.article>
    );
};

const CategoryView = ({ mainCategory, subCategory }) => {
    const [searchParams, setSearchParams] = useSearchParams();
    const page = Math.max(parseInt(searchParams.get("page")) || 1, 1);
    const search = searchParams.get("q") || "";
    const sort = searchParams.get("sort") || "newest";

    const [input, setInput] = useState(search);
    const [result, setResult] = useState({ key: "", products: [], totalPages: 0, totalItems: 0, error: false });
    const [wishlist, setWishlist] = useState({});
    const [retry, setRetry] = useState(0);

    const query = new URLSearchParams({
        mainCategory,
        subCategory,
        page,
        limit: PAGE_SIZE,
        sort,
        search,
    }).toString();
    const requestKey = `${query}#${retry}`;
    const loading = result.key !== requestKey;

    // Keep search, sort and page in the URL so refresh and back button work
    const updateParams = (changes) => {
        const next = new URLSearchParams(searchParams);
        Object.entries(changes).forEach(([key, value]) => {
            if (value) next.set(key, value);
            else next.delete(key);
        });
        setSearchParams(next, { replace: !("page" in changes) || "q" in changes });
    };

    // Wait for the user to stop typing before searching
    useEffect(() => {
        if (input.trim() === search) return;
        const timer = setTimeout(() => updateParams({ q: input.trim(), page: "" }), 400);
        return () => clearTimeout(timer);
    }, [input, search]);

    useEffect(() => {
        const controller = new AbortController();

        const fetchProducts = async () => {
            try {
                const response = await fetch(`${API}/products/get-all?${query}`, {
                    credentials: "include",
                    signal: controller.signal,
                });
                const data = await response.json();
                if (!data.success) throw new Error(data.message);

                setResult({
                    key: requestKey,
                    products: data.data,
                    totalPages: data.pagination.totalPages,
                    totalItems: data.pagination.totalItems,
                    error: false,
                });
            } catch (error) {
                if (error.name === "AbortError") return;
                console.error("Fetch products error:", error);
                setResult({ key: requestKey, products: [], totalPages: 0, totalItems: 0, error: true });
            }
        };

        fetchProducts();
        return () => controller.abort();
    }, [requestKey]);

    useEffect(() => {
        const fetchWishlist = async () => {
            try {
                const response = await fetch(`${API}/wishlist/get`, { credentials: "include" });
                if (!response.ok) return;
                const data = await response.json();
                if (data.success && data.data) {
                    setWishlist(
                        Object.fromEntries(data.data.map((i) => [`${i.productId}-${i.variationId}`, true]))
                    );
                }
            } catch (error) {
                console.error("Fetch wishlist error:", error);
            }
        };
        fetchWishlist();
    }, []);

    const handleWishlist = async (item, variation) => {
        const { productId, name } = item;
        const { variationId, designName } = variation;
        const key = `${productId}-${variationId}`;

        try {
            const profile = await fetch(`${API}/users/profile`, { credentials: "include" });
            if (!profile.ok) {
                toast.error("Please login to add items to wishlist");
                setTimeout(() => { window.location.href = "/login"; }, 1500);
                return;
            }

            const remove = Boolean(wishlist[key]);
            const response = remove
                ? await fetch(`${API}/wishlist/remove/${productId}/${variationId}`, {
                    method: "DELETE",
                    credentials: "include",
                })
                : await fetch(`${API}/wishlist/add`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ productId, variationId }),
                });
            const data = await response.json();

            if (!data.success) {
                toast.error(data.message || "Failed to update wishlist");
                return;
            }

            setWishlist((prev) => ({ ...prev, [key]: !remove }));
            toast.success(`${name} (${designName}) ${remove ? "removed from" : "added to"} wishlist`);
        } catch (error) {
            console.error("Wishlist error:", error);
            toast.error("Something went wrong");
        }
    };

    const goToPage = (nextPage) => {
        updateParams({ page: nextPage > 1 ? String(nextPage) : "" });
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const { products, totalPages, totalItems, error } = result;

    return (
        <main className="cp-page">
            <header className="cp-hero">
                <nav className="cp-breadcrumb">
                    <Link to="/">Home</Link>
                    <span>/</span>
                    <span>{formatName(mainCategory)}</span>
                    <span>/</span>
                    <span className="current">{formatName(subCategory)}</span>
                </nav>
                <h1 className="cp-title">{formatName(subCategory)}</h1>
                <p className="cp-count">
                    {loading ? "Loading..." : `${totalItems} product${totalItems === 1 ? "" : "s"}`}
                </p>
            </header>

            <div className="cp-container">
                <div className="cp-toolbar">
                    <div className="cp-search">
                        <FiSearch />
                        <input
                            type="text"
                            value={input}
                            placeholder={`Search in ${formatName(subCategory)}`}
                            onChange={(e) => setInput(e.target.value)}
                        />
                        {input && (
                            <button type="button" aria-label="Clear search" onClick={() => setInput("")}>
                                <FiX />
                            </button>
                        )}
                    </div>

                    <select
                        className="cp-sort"
                        value={sort}
                        onChange={(e) => updateParams({ sort: e.target.value, page: "" })}
                    >
                        <option value="newest">Newest</option>
                        <option value="price_low">Price: Low to High</option>
                        <option value="price_high">Price: High to Low</option>
                    </select>
                </div>

                {loading ? (
                    <div className="cp-grid">
                        {Array.from({ length: 8 }, (_, i) => <div key={i} className="cp-skeleton" />)}
                    </div>
                ) : error ? (
                    <div className="cp-empty">
                        <p>Could not load products.</p>
                        <button type="button" onClick={() => setRetry((r) => r + 1)}>Try again</button>
                    </div>
                ) : products.length === 0 ? (
                    <div className="cp-empty">
                        <p>No products found.</p>
                        {(search || page > 1) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setInput("");
                                    updateParams({ q: "", page: "" });
                                }}
                            >
                                Show all products
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="cp-grid">
                        {products.map((item, index) => (
                            <ProductCard
                                key={item.productId}
                                item={item}
                                index={index}
                                wished={Boolean(
                                    wishlist[`${item.productId}-${getCheapestVariation(item)?.variationId}`]
                                )}
                                onWishlist={handleWishlist}
                            />
                        ))}
                    </div>
                )}

                {!loading && totalPages > 1 && products.length > 0 && (
                    <div className="cp-pagination">
                        <button type="button" disabled={page === 1} onClick={() => goToPage(page - 1)} aria-label="Previous page">
                            <FiChevronLeft />
                        </button>
                        {getPageList(page, totalPages).map((p) =>
                            typeof p === "string" ? (
                                <span key={p}>...</span>
                            ) : (
                                <button
                                    type="button"
                                    key={p}
                                    className={p === page ? "active" : ""}
                                    onClick={() => goToPage(p)}
                                >
                                    {p}
                                </button>
                            )
                        )}
                        <button type="button" disabled={page === totalPages} onClick={() => goToPage(page + 1)} aria-label="Next page">
                            <FiChevronRight />
                        </button>
                    </div>
                )}
            </div>
        </main>
    );
};

const CategoryPage = () => {
    const { mainCategory, subCategory } = useParams();

    // The key resets search and results when another sub category is opened
    return (
        <CategoryView
            key={`${mainCategory}/${subCategory}`}
            mainCategory={mainCategory}
            subCategory={subCategory}
        />
    );
};

export default CategoryPage;
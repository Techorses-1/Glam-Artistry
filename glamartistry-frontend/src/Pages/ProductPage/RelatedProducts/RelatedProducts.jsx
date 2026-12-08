import React, { useState, useEffect } from "react";
import { Swiper, SwiperSlide } from "swiper/react";
import { Navigation, A11y } from "swiper/modules";
import "swiper/css";
import "swiper/css/navigation";
import { FiChevronLeft, FiChevronRight, FiHeart, FiArrowUpRight } from "react-icons/fi";
import { motion } from "framer-motion";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import "./RelatedProducts.scss";

// Format category name for display
const formatCategory = (str) => {
    if (!str) return "Glam Artistry";
    return str.split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
};

// Get the cheapest variation (lowest selling price)
const getCheapestVariation = (product) => {
    if (!product.variations || product.variations.length === 0) return null;
    return product.variations.reduce(
        (min, current) => (current.sellingPrice < min.sellingPrice ? current : min),
        product.variations[0]
    );
};

const RelatedProductCard = ({ item, index, wished, onWishlistClick }) => {
    const navigate = useNavigate();

    const cheapest = getCheapestVariation(item);
    const sellingPrice = cheapest?.sellingPrice ?? item.minPrice ?? 0;
    const originalPrice = cheapest?.originalPrice ?? item.originalPrice ?? 0;
    const discount = originalPrice > sellingPrice
        ? Math.round(((originalPrice - sellingPrice) / originalPrice) * 100)
        : 0;
    const secondImage = cheapest?.images?.[0];

    const handleWishlistClick = (e) => {
        e.stopPropagation();
        onWishlistClick(item.productId, cheapest.variationId, cheapest.designName, item.name);
    };

    return (
        <motion.div
            className="rp-card"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: index * 0.08, ease: [0.25, 0.46, 0.45, 0.94] }}
            onClick={() => navigate(`/product/${item.slug || item.productId}`)}
        >
            <div className={`rp-card__image-wrap ${secondImage ? "has-alt" : ""}`}>
                <img
                    className="rp-card__img"
                    src={item.thumbnail}
                    alt={item.name}
                    onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = "https://via.placeholder.com/300x300?text=No+Image";
                    }}
                />
                {secondImage && (
                    <img className="rp-card__img rp-card__img--alt" src={secondImage} alt="" loading="lazy" />
                )}

                {discount > 0 && <span className="rp-card__badge">{discount}% OFF</span>}

                {cheapest && (
                    <motion.button
                        type="button"
                        className={`rp-card__wishlist ${wished ? "active" : ""}`}
                        aria-label="Toggle wishlist"
                        whileHover={{ scale: 1.15 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={handleWishlistClick}
                    >
                        <FiHeart />
                    </motion.button>
                )}

                <span className="rp-card__view">
                    View Product <FiArrowUpRight />
                </span>
            </div>

            <div className="rp-card__info">
                <p className="rp-card__name">{item.name}</p>
                <p className="rp-card__category">{formatCategory(item.subCategory)}</p>
                <div className="rp-card__pricing">
                    <span className="rp-card__price">₹{sellingPrice.toFixed(2)}</span>
                    {discount > 0 && (
                        <span className="rp-card__old-price">₹{originalPrice.toFixed(2)}</span>
                    )}
                </div>
                {item.variations?.length > 1 && (
                    <p className="rp-card__variations-count">
                        +{item.variations.length - 1} more designs
                    </p>
                )}
            </div>
        </motion.div>
    );
};

const RelatedProducts = ({ currentProductId, mainCategory, subCategory }) => {
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [wishlistMap, setWishlistMap] = useState({});
    const navigate = useNavigate();

    // Fetch wishlist
    const fetchWishlist = async () => {
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/wishlist/get`, {
                credentials: "include",
            });
            const data = await response.json();

            if (data.success && data.data) {
                const map = {};
                data.data.forEach(item => {
                    map[`${item.productId}-${item.variationId}`] = true;
                });
                setWishlistMap(map);
            }
        } catch (error) {
            console.error("Failed to fetch wishlist:", error);
        }
    };

    // Fetch related products: same sub category, then same main category, then any
    const fetchRelatedProducts = async () => {
        setLoading(true);
        try {
            const related = [];

            const addProducts = async (filters) => {
                const query = new URLSearchParams({ ...filters, limit: 10 });
                const response = await fetch(
                    `${import.meta.env.VITE_API_URL}/products/get-all?${query}`,
                    { credentials: "include" }
                );
                const data = await response.json();
                if (!data.success) return;

                related.push(...data.data.filter((p) =>
                    p.productId !== currentProductId &&
                    !related.some((r) => r.productId === p.productId)
                ));
            };

            await addProducts({ mainCategory, ...(subCategory && { subCategory }) });
            if (related.length < 4) await addProducts({ mainCategory });
            if (related.length < 4) await addProducts({});

            setProducts(related.slice(0, 4));
        } catch (error) {
            console.error("Failed to fetch related products:", error);
            toast.error("Failed to load related products");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (mainCategory) {
            fetchRelatedProducts();
            fetchWishlist();
        }
    }, [mainCategory, subCategory, currentProductId]);

    // Handle add/remove from wishlist
    const handleWishlistClick = async (productId, variationId, designName, productName) => {
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/users/profile`, {
                credentials: "include",
            });

            if (!response.ok) {
                toast.error("Please login to add items to wishlist");
                setTimeout(() => {
                    navigate("/login");
                }, 1500);
                return;
            }

            const key = `${productId}-${variationId}`;

            if (wishlistMap[key]) {
                const removeResponse = await fetch(
                    `${import.meta.env.VITE_API_URL}/wishlist/remove/${productId}/${variationId}`,
                    { method: "DELETE", credentials: "include" }
                );
                const removeData = await removeResponse.json();

                if (removeData.success) {
                    toast.success(`${productName} (${designName}) removed from wishlist`);
                    setWishlistMap((prev) => ({ ...prev, [key]: false }));
                } else {
                    toast.error(removeData.message || "Failed to remove from wishlist");
                }
            } else {
                const addResponse = await fetch(`${import.meta.env.VITE_API_URL}/wishlist/add`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ productId, variationId }),
                });
                const addData = await addResponse.json();

                if (addData.success) {
                    toast.success(`${productName} (${designName}) added to wishlist`);
                    setWishlistMap((prev) => ({ ...prev, [key]: true }));
                } else if (addData.message === "Item already in wishlist") {
                    toast.info("Item already in wishlist");
                } else {
                    toast.error(addData.message || "Failed to add to wishlist");
                }
            }
        } catch (error) {
            console.error("Wishlist error:", error);
            toast.error("Something went wrong");
        }
    };

    const renderCard = (item, index) => (
        <RelatedProductCard
            item={item}
            index={index}
            wished={Boolean(wishlistMap[`${item.productId}-${getCheapestVariation(item)?.variationId}`])}
            onWishlistClick={handleWishlistClick}
        />
    );

    // A slider when there are more products than fit, otherwise a centred row
    const renderSlider = (perView, name) => {
        if (products.length <= perView) {
            return (
                <div className="rp-grid-fallback">
                    {products.map((item, index) => (
                        <React.Fragment key={item.productId}>{renderCard(item, index)}</React.Fragment>
                    ))}
                </div>
            );
        }

        return (
            <div className="rp-slider-wrap">
                <Swiper
                    modules={[Navigation, A11y]}
                    slidesPerView={perView}
                    spaceBetween={perView > 1 ? 20 : 16}
                    speed={600}
                    loop={true}
                    loopAdditionalSlides={2}
                    navigation={{
                        prevEl: `.rp-${name}-prev`,
                        nextEl: `.rp-${name}-next`,
                    }}
                >
                    {products.map((item, index) => (
                        <SwiperSlide key={item.productId}>{renderCard(item, index)}</SwiperSlide>
                    ))}
                </Swiper>
                <div className="rp-arrows">
                    <button type="button" className={`rp-arrow rp-${name}-prev`} aria-label="Previous">
                        <FiChevronLeft />
                    </button>
                    <button type="button" className={`rp-arrow rp-${name}-next`} aria-label="Next">
                        <FiChevronRight />
                    </button>
                </div>
            </div>
        );
    };

    // Don't show if no products
    if (!loading && products.length === 0) {
        return null;
    }

    return (
        <div className="rp-section">
            <div className="rp-header">
                <h2>You May Also Like</h2>
                <div className="rp-divider"></div>
            </div>

            <div className="rp-products-wrapper">
                {loading ? (
                    <div className="rp-loading">
                        <div className="rp-spinner"></div>
                        <p>Loading related products...</p>
                    </div>
                ) : (
                    <>
                        <div className="rp-desktop-view">
                            <div className="rp-desktop-grid">
                                {products.map((item, index) => (
                                    <React.Fragment key={item.productId}>{renderCard(item, index)}</React.Fragment>
                                ))}
                            </div>
                        </div>

                        <div className="rp-tablet-view">{renderSlider(2, "tablet")}</div>

                        <div className="rp-mobile-view">{renderSlider(1, "mobile")}</div>
                    </>
                )}
            </div>
        </div>
    );
};

export default RelatedProducts;
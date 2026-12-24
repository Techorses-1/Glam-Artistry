import React, { useRef, useState, useEffect } from "react";
import "./BestSellers.scss";
import { Swiper, SwiperSlide } from "swiper/react";
import { Navigation, A11y } from "swiper/modules";
import "swiper/css";
import "swiper/css/navigation";
import { FiChevronLeft, FiChevronRight, FiHeart, FiArrowUpRight } from "react-icons/fi";
import { motion, useInView } from "framer-motion";
import { toast } from "react-toastify";
import { useNavigate, useLocation } from "react-router-dom";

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

const ProductCard = ({ item, index, wished, onWishlistClick }) => {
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
            className="bs-card"
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: (index % 4) * 0.1, ease: [0.25, 0.46, 0.45, 0.94] }}
            onClick={() => navigate(`/product/${item.slug || item.productId}`)}
        >
            <div className={`bs-card__image-wrap ${secondImage ? "has-alt" : ""}`}>
                <img
                    className="bs-card__img"
                    src={item.thumbnail}
                    alt={item.name}
                    onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = "https://via.placeholder.com/300x300?text=No+Image";
                    }}
                />
                {secondImage && (
                    <img className="bs-card__img bs-card__img--alt" src={secondImage} alt="" loading="lazy" />
                )}

                {discount > 0 && <span className="bs-card__badge">{discount}% OFF</span>}

                {cheapest && (
                    <motion.button
                        type="button"
                        className={`bs-card__wishlist ${wished ? "active" : ""}`}
                        aria-label="Toggle wishlist"
                        whileHover={{ scale: 1.15 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={handleWishlistClick}
                    >
                        <FiHeart />
                    </motion.button>
                )}

                <span className="bs-card__view">
                    View Product <FiArrowUpRight />
                </span>
            </div>

            <div className="bs-card__info">
                <p className="bs-card__name">{item.name}</p>
                <p className="bs-card__category">{formatCategory(item.subCategory)}</p>
                <div className="bs-card__pricing">
                    <span className="bs-card__price">₹{sellingPrice.toFixed(2)}</span>
                    {discount > 0 && (
                        <span className="bs-card__old-price">₹{originalPrice.toFixed(2)}</span>
                    )}
                </div>
            </div>
        </motion.div>
    );
};

const BestSellers = () => {
    const sectionRef = useRef(null);
    const navigate = useNavigate();
    const location = useLocation();
    const isInView = useInView(sectionRef, { once: true, amount: 0.1 });

    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(false);
    const [wishlistMap, setWishlistMap] = useState({});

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

    // Fetch 8 random real products
    const fetchRandomProducts = async () => {
        setLoading(true);
        try {
            const response = await fetch(
                `${import.meta.env.VITE_API_URL}/products/get-all?random=true&limit=8`,
                { credentials: "include" }
            );
            const data = await response.json();
            if (data.success) {
                setProducts(data.data);
            } else {
                toast.error(data.message || "Failed to fetch best sellers");
            }
        } catch (error) {
            console.error("Fetch error:", error);
            toast.error("Failed to load best sellers");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRandomProducts();
        fetchWishlist();
    }, []);

    // Handle add/remove from wishlist
    const handleWishlistClick = async (productId, variationId, designName, productName) => {
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/users/profile`, {
                credentials: "include",
            });

            if (!response.ok) {
                navigate("/login", {
                    state: {
                        from: { pathname: location.pathname, search: location.search },
                        message: "Please log in to save items to your wishlist",
                    },
                });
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
        <ProductCard
            item={item}
            index={index}
            wished={Boolean(wishlistMap[`${item.productId}-${getCheapestVariation(item)?.variationId}`])}
            onWishlistClick={handleWishlistClick}
        />
    );

    const titleVariants = {
        hidden: { opacity: 0, y: -30 },
        visible: {
            opacity: 1,
            y: 0,
            transition: { duration: 0.7, ease: "easeOut" }
        }
    };

    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: { staggerChildren: 0.08, delayChildren: 0.2 }
        }
    };

    const arrowVariants = {
        hover: {
            scale: 1.1,
            backgroundColor: "#2b2664",
            color: "#fff",
            transition: { duration: 0.2, ease: "easeOut" }
        },
        tap: { scale: 0.9 }
    };

    return (
        <div className="main-best-sellers">
            <motion.section
                ref={sectionRef}
                className="bs-section"
                initial={{ opacity: 0 }}
                animate={isInView ? { opacity: 1 } : { opacity: 0 }}
                transition={{ duration: 0.5 }}
            >
                <motion.h2
                    className="bs-title"
                    variants={titleVariants}
                    initial="hidden"
                    animate={isInView ? "visible" : "hidden"}
                >
                    Best Sellers
                </motion.h2>

                {products.length === 0 && !loading ? (
                    <div className="no-products">
                        <p>No products found.</p>
                    </div>
                ) : (
                    <>
                        {/* DESKTOP */}
                        <motion.div
                            className="bs-desktop-grid"
                            variants={containerVariants}
                            initial="hidden"
                            animate={isInView ? "visible" : "hidden"}
                        >
                            {products.map((item, index) => (
                                <React.Fragment key={item.productId || item.id}>
                                    {renderCard(item, index)}
                                </React.Fragment>
                            ))}
                        </motion.div>

                        {/* TABLET */}
                        <div className="bs-tablet-view">
                            <div className="bs-slider-wrap">
                                <Swiper
                                    modules={[Navigation, A11y]}
                                    slidesPerView={2}
                                    spaceBetween={20}
                                    loop={products.length > 2}
                                    navigation={{
                                        prevEl: ".bs-tablet-prev",
                                        nextEl: ".bs-tablet-next",
                                    }}
                                >
                                    {products.map((item, index) => (
                                        <SwiperSlide key={item.productId || item.id}>
                                            {renderCard(item, index)}
                                        </SwiperSlide>
                                    ))}
                                </Swiper>
                                <div className="bs-arrows">
                                    <motion.button className="bs-arrow bs-tablet-prev" variants={arrowVariants} whileHover="hover" whileTap="tap">
                                        <FiChevronLeft />
                                    </motion.button>
                                    <motion.button className="bs-arrow bs-tablet-next" variants={arrowVariants} whileHover="hover" whileTap="tap">
                                        <FiChevronRight />
                                    </motion.button>
                                </div>
                            </div>
                        </div>

                        {/* MOBILE */}
                        <div className="bs-mobile-view">
                            <div className="bs-slider-wrap">
                                <Swiper
                                    modules={[Navigation, A11y]}
                                    slidesPerView={1}
                                    spaceBetween={16}
                                    loop={products.length > 1}
                                    navigation={{
                                        prevEl: ".bs-mobile-prev",
                                        nextEl: ".bs-mobile-next",
                                    }}
                                >
                                    {products.map((item, index) => (
                                        <SwiperSlide key={item.productId || item.id}>
                                            {renderCard(item, index)}
                                        </SwiperSlide>
                                    ))}
                                </Swiper>
                                <div className="bs-arrows">
                                    <motion.button className="bs-arrow bs-mobile-prev" variants={arrowVariants} whileHover="hover" whileTap="tap">
                                        <FiChevronLeft />
                                    </motion.button>
                                    <motion.button className="bs-arrow bs-mobile-next" variants={arrowVariants} whileHover="hover" whileTap="tap">
                                        <FiChevronRight />
                                    </motion.button>
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </motion.section>
        </div>
    );
};

export default BestSellers;
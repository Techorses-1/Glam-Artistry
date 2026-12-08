import React, { useEffect, useRef, useState } from "react";
import "./ShowcaseSection.scss";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import "swiper/css";
import { FiChevronLeft, FiChevronRight, FiArrowUpRight } from "react-icons/fi";
import { motion, useInView } from "framer-motion";
import { Link } from "react-router-dom";

const MAX_ITEMS = 5;
const DESKTOP_QUERY = "(min-width: 993px)";

// Used when a sub category has no image of its own
const FALLBACK_IMAGES = [
    "https://images.unsplash.com/photo-1551024709-8f23befc6f87?q=80&w=1200",
    "https://images.unsplash.com/photo-1584568694244-14fbdf83bd30?q=80&w=1200",
];

const useIsDesktop = () => {
    const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);

    useEffect(() => {
        const media = window.matchMedia(DESKTOP_QUERY);
        const handleChange = (e) => setIsDesktop(e.matches);
        media.addEventListener("change", handleChange);
        return () => media.removeEventListener("change", handleChange);
    }, []);

    return isDesktop;
};

const imageVariants = {
    hidden: { opacity: 0, scale: 0.95 },
    visible: { opacity: 1, scale: 1, transition: { duration: 0.7, ease: "easeOut" } }
};

const contentVariants = {
    hidden: { opacity: 0, x: -30 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.7, delay: 0.2, ease: "easeOut" } }
};

const bottomVariants = {
    hidden: { opacity: 0, y: 50 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] } }
};

const ShowcaseSection = () => {
    const sectionRef = useRef(null);
    const swiperRef = useRef(null);
    const isInView = useInView(sectionRef, { once: true, amount: 0.2 });
    const isDesktop = useIsDesktop();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);

    // Top sub categories by product count
    useEffect(() => {
        const fetchSubCategories = async () => {
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/categories/menu`);
                const data = await response.json();
                if (!data.success) throw new Error(data.message);

                const top = data.data
                    .flatMap((main) =>
                        main.subCategories.map((sub) => ({
                            path: `/category/${encodeURIComponent(main.name)}/${encodeURIComponent(sub.name)}`,
                            label: sub.displayName,
                            mainLabel: main.displayName,
                            image: sub.image,
                            count: sub.productCount,
                        }))
                    )
                    .sort((a, b) => b.count - a.count)
                    .slice(0, MAX_ITEMS)
                    .map((item, index) => {
                        const fallback = FALLBACK_IMAGES[index % FALLBACK_IMAGES.length];
                        return { ...item, fallback, image: item.image || fallback };
                    });

                // Show the main category name when two sub categories share a name
                setItems(
                    top.map((item) =>
                        top.filter((t) => t.label === item.label).length > 1
                            ? { ...item, label: `${item.label} (${item.mainLabel})` }
                            : item
                    )
                );
            } catch (error) {
                console.error("[Showcase] Failed to fetch sub categories:", error);
            } finally {
                setLoading(false);
            }
        };
        fetchSubCategories();
    }, []);

    const perView = isDesktop ? 2 : 1;
    const canSlide = items.length > perView;

    // A smooth loop needs enough slides, so short lists are repeated
    const copies = canSlide ? Math.ceil(6 / items.length) : 1;
    const slides = Array.from({ length: copies }, (_, copy) =>
        items.map((item) => ({ ...item, key: `${copy}-${item.path}` }))
    ).flat();

    return (
        <section ref={sectionRef} className="showcase-section">

            <div className="main-showcase">
                <div className="showcase-top">
                    <motion.div
                        className="showcase-image"
                        variants={imageVariants}
                        initial="hidden"
                        animate={isInView ? "visible" : "hidden"}
                        whileHover={{ scale: 1.02 }}
                        transition={{ duration: 0.4 }}
                    >
                        <img
                            src="https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?q=80&w=1200"
                            alt="mugs"
                            loading="lazy"
                        />
                    </motion.div>
                    <motion.div
                        className="showcase-content"
                        variants={contentVariants}
                        initial="hidden"
                        animate={isInView ? "visible" : "hidden"}
                    >
                        <p>
                            Handcrafted for those who refuse the ordinary, these mugs transform
                            daily coffee and tea into moments of joy. Each one is artisan-shaped
                            with playful character - where even the simplest sip is elevated by
                            the cutest companion to brighten everyday.
                        </p>
                    </motion.div>
                </div>
            </div>

            {/* BOTTOM */}
            {(loading || items.length > 0) && (
                <motion.div
                    className="showcase-bottom"
                    variants={bottomVariants}
                    initial="hidden"
                    animate={isInView ? "visible" : "hidden"}
                >
                    {loading ? (
                        <div className="showcase-loading">
                            <div />
                            <div />
                        </div>
                    ) : (
                        <div className="showcase-slider">
                            <Swiper
                                key={`${perView}-${slides.length}`}
                                modules={[Autoplay]}
                                slidesPerView={perView}
                                slidesPerGroup={1}
                                spaceBetween={16}
                                speed={800}
                                loop={canSlide}
                                centerInsufficientSlides
                                autoplay={canSlide && {
                                    delay: 5000,
                                    disableOnInteraction: false,
                                    pauseOnMouseEnter: true,
                                }}
                                onSwiper={(swiper) => { swiperRef.current = swiper; }}
                            >
                                {slides.map((item) => (
                                    <SwiperSlide key={item.key}>
                                        <Link to={item.path} className="showcase-card">
                                            <div className="card-image-wrapper">
                                                <img
                                                    src={item.image}
                                                    alt={item.label}
                                                    onError={(e) => {
                                                        e.target.onerror = null;
                                                        e.target.src = item.fallback;
                                                    }}
                                                />
                                            </div>
                                            <div className="showcase-label">
                                                {item.label}
                                                <FiArrowUpRight />
                                            </div>
                                        </Link>
                                    </SwiperSlide>
                                ))}
                            </Swiper>

                            {canSlide && (
                                <>
                                    <button
                                        type="button"
                                        className="showcase-prev"
                                        aria-label="Previous"
                                        onClick={() => swiperRef.current?.slidePrev()}
                                    >
                                        <FiChevronLeft />
                                    </button>
                                    <button
                                        type="button"
                                        className="showcase-next"
                                        aria-label="Next"
                                        onClick={() => swiperRef.current?.slideNext()}
                                    >
                                        <FiChevronRight />
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </motion.div>
            )}
        </section>
    );
};

export default ShowcaseSection;
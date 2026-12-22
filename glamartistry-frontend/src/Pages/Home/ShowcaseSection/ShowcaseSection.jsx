import React, { useEffect, useRef, useState } from "react";
import "./ShowcaseSection.scss";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import "swiper/css";
import { FiChevronLeft, FiChevronRight, FiArrowUpRight } from "react-icons/fi";
import { motion, useInView } from "framer-motion";
// TEMP: product navigation disabled
// import { useNavigate } from "react-router-dom";

import about from "../../../assets/home/about/about.jpg";
import about1 from "../../../assets/home/about/about1.jpg";
import about2 from "../../../assets/home/about/about2.jpg";

const DESKTOP_QUERY = "(min-width: 993px)";

const COLLECTIONS = [
    {
        id: "christmas",
        label: "Christmas Collection",
        image: about2,
        slug: "secret-santa-gift-box",
        link: "https://www.amazon.in/dp/B0HX45CBTN",
    },
    {
        id: "new-year",
        label: "New Year Collection",
        image: about1,
        slug: "new-year-collection",
        link: "https://www.amazon.in/dp/B0HX934HTT?ref=clp_hp_h_pc",
    },
];

const MOBILE_SLIDES = [...COLLECTIONS, ...COLLECTIONS].map((item, i) => ({
    ...item,
    key: `${i}-${item.id}`,
}));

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

const Card = ({ item, onNavigate }) => (
    <div
        className="showcase-card"
        role="button"
        tabIndex={0}
        onClick={() => onNavigate(item.link)}
        onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onNavigate(item.link);
            }
        }}
    >
        <div className="card-image-wrapper">
            <img src={item.image} alt={item.label} loading="lazy" />
        </div>
        <div className="showcase-label">
            {item.label}
            <FiArrowUpRight />
        </div>
    </div>
);

const ShowcaseSection = () => {
    const sectionRef = useRef(null);
    const swiperRef = useRef(null);
    // TEMP: product navigation disabled
    // const navigate = useNavigate();
    const isInView = useInView(sectionRef, { once: true, amount: 0.2 });
    const isDesktop = useIsDesktop();

    // TEMP: original product page logic, uncomment later
    // const handleNavigate = (slug) => {
    //     if (!slug) return;
    //     navigate(`/product/${slug}`);
    // };

    // TEMP: open the item's Amazon buy link in a new tab
    const handleNavigate = (url) => {
        if (!url) return;
        window.open(url, "_blank", "noopener,noreferrer");
    };

    return (
        <section ref={sectionRef} className="showcase-section">

            {/* ─── FIRST: 2 COLLECTION CARDS (now with the tinted bg) ─── */}
            <div className="main-showcase">
                <motion.div
                    className="showcase-bottom"
                    variants={bottomVariants}
                    initial="hidden"
                    animate={isInView ? "visible" : "hidden"}
                >
                    {isDesktop ? (
                        <div className="showcase-grid">
                            {COLLECTIONS.map((item) => (
                                <Card key={item.id} item={item} onNavigate={handleNavigate} />
                            ))}
                        </div>
                    ) : (
                        <div className="showcase-slider">
                            <Swiper
                                modules={[Autoplay]}
                                slidesPerView={1}
                                spaceBetween={16}
                                speed={800}
                                loop
                                autoplay={{
                                    delay: 5000,
                                    disableOnInteraction: false,
                                    pauseOnMouseEnter: true,
                                }}
                                onSwiper={(swiper) => { swiperRef.current = swiper; }}
                            >
                                {MOBILE_SLIDES.map((item) => (
                                    <SwiperSlide key={item.key}>
                                        <Card item={item} onNavigate={handleNavigate} />
                                    </SwiperSlide>
                                ))}
                            </Swiper>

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
                        </div>
                    )}
                </motion.div>
            </div>

            {/* ─── SECOND: IMAGE + CONTENT (now on white/transparent) ─── */}
            <div className="showcase-content-section">
                <div className="showcase-top">
                    <motion.div
                        className="showcase-image"
                        variants={imageVariants}
                        initial="hidden"
                        animate={isInView ? "visible" : "hidden"}
                        whileHover={{ scale: 1.02 }}
                        transition={{ duration: 0.4 }}
                    >
                        <img src={about} alt="mugs" loading="lazy" />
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

        </section>
    );
};

export default ShowcaseSection;
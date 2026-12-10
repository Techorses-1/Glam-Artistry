import React, { useEffect, useRef, useState } from "react";
import "./ShowcaseSection.scss";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import "swiper/css";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { motion, useInView } from "framer-motion";

import about from "../../../assets/home/about/about.jpg";
import about1 from "../../../assets/home/about/about1.jpg";
import about2 from "../../../assets/home/about/about2.jpg";

const DESKTOP_QUERY = "(min-width: 993px)";

const COLLECTIONS = [
    { id: "christmas", label: "Christmas Collection", image: about2 },
    { id: "new-year", label: "New Year Collection", image: about1 },
];

// Repeated so the mobile loop works smoothly with only 2 items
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

const Card = ({ item }) => (
    <div className="showcase-card">
        <div className="card-image-wrapper">
            <img src={item.image} alt={item.label} loading="lazy" />
        </div>
        <div className="showcase-label">{item.label}</div>
    </div>
);

const ShowcaseSection = () => {
    const sectionRef = useRef(null);
    const swiperRef = useRef(null);
    const isInView = useInView(sectionRef, { once: true, amount: 0.2 });
    const isDesktop = useIsDesktop();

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

            {/* BOTTOM */}
            <motion.div
                className="showcase-bottom"
                variants={bottomVariants}
                initial="hidden"
                animate={isInView ? "visible" : "hidden"}
            >
                {isDesktop ? (
                    /* Desktop: 2 static images */
                    <div className="showcase-grid">
                        {COLLECTIONS.map((item) => (
                            <Card key={item.id} item={item} />
                        ))}
                    </div>
                ) : (
                    /* Mobile: slider */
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
                                    <Card item={item} />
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
        </section>
    );
};

export default ShowcaseSection;
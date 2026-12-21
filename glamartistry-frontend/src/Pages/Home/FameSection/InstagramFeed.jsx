import React, { useEffect, useRef, useState } from "react";
import "./InstagramFeed.scss";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import "swiper/css";
import {
    FiArrowLeft,
    FiArrowRight,
    FiArrowUpRight,
    FiPlay,
    FiCopy,
    FiInstagram,
} from "react-icons/fi";
import { motion, useInView } from "framer-motion";

// ───────── Settings (change here) ─────────
const FEED_LIMIT = 8;                 // how many posts to show
const AUTOPLAY_DELAY = 5000;          // auto slide time in ms (5 sec)
const MIN_SLIDES_FOR_LOOP = 8;        // below this the slider rewinds instead of looping
const INSTAGRAM_URL = "https://www.instagram.com/buyglamartistry/";

const wrapperVariants = {
    hidden: { opacity: 0, y: 40 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] } },
};

const PostCard = ({ post }) => {
    const altText = post.caption ? post.caption.slice(0, 80) : "Instagram post";

    return (
        <a
            className="insta-card"
            href={post.permalink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={post.isReel ? "Watch reel on Instagram" : "View post on Instagram"}
        >
            <img src={post.previewUrl} alt={altText} loading="lazy" referrerPolicy="no-referrer" />

            {(post.isReel || post.isCarousel) && (
                <span className="insta-card__badge">
                    {post.isReel ? <FiPlay /> : <FiCopy />}
                </span>
            )}

            <div className="insta-card__meta">
                {post.caption && <p>{post.caption}</p>}
                <span className="insta-card__cta">
                    {post.isReel ? "Watch reel" : "View post"}
                    <FiArrowUpRight />
                </span>
            </div>
        </a>
    );
};

const InstagramFeed = () => {
    const sectionRef = useRef(null);
    const swiperRef = useRef(null);
    const isInView = useInView(sectionRef, { once: true, amount: 0.2 });

    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isActive = true;

        const fetchFeed = async () => {
            setLoading(true);
            try {
                const response = await fetch(
                    `${import.meta.env.VITE_API_URL}/instagram/feed?limit=${FEED_LIMIT}`,
                    { credentials: "include" }
                );
                const data = await response.json();

                if (isActive && data.success) {
                    setPosts(data.data || []);
                }
            } catch (error) {
                console.error("Failed to fetch Instagram feed:", error);
            } finally {
                if (isActive) setLoading(false);
            }
        };

        fetchFeed();

        return () => {
            isActive = false;
        };
    }, []);

    // If the feed is empty or failed, hide the block so the page layout does not break
    if (!loading && posts.length === 0) return null;

    const canLoop = posts.length >= MIN_SLIDES_FOR_LOOP;

    return (
        <motion.div
            ref={sectionRef}
            className="insta-feed"
            variants={wrapperVariants}
            initial="hidden"
            animate={isInView ? "visible" : "hidden"}
        >
            {loading ? (
                <div className="insta-skeleton">
                    {[0, 1, 2, 3].map((n) => (
                        <div key={n} />
                    ))}
                </div>
            ) : (
                <div className="insta-slider">
                    <Swiper
                        key={posts.length}
                        modules={[Autoplay]}
                        slidesPerView={1.2}
                        spaceBetween={16}
                        speed={800}
                        loop={canLoop}
                        rewind={!canLoop}
                        autoplay={{
                            delay: AUTOPLAY_DELAY,
                            disableOnInteraction: false,
                            pauseOnMouseEnter: true,
                        }}
                        breakpoints={{
                            576: { slidesPerView: 2 },
                            768: { slidesPerView: 3 },
                            993: { slidesPerView: 4 },
                        }}
                        onSwiper={(swiper) => {
                            swiperRef.current = swiper;
                        }}
                    >
                        {posts.map((post) => (
                            <SwiperSlide key={post.id}>
                                <PostCard post={post} />
                            </SwiperSlide>
                        ))}
                    </Swiper>

                    <button
                        type="button"
                        className="insta-prev"
                        aria-label="Previous"
                        onClick={() => swiperRef.current?.slidePrev()}
                    >
                        <FiArrowLeft />
                    </button>
                    <button
                        type="button"
                        className="insta-next"
                        aria-label="Next"
                        onClick={() => swiperRef.current?.slideNext()}
                    >
                        <FiArrowRight />
                    </button>
                </div>
            )}

            {!loading && (
                <a
                    className="insta-follow"
                    href={INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <FiInstagram />
                    <span>Follow @buyglamartistry</span>
                    <FiArrowUpRight />
                </a>
            )}
        </motion.div>
    );
};

export default InstagramFeed;
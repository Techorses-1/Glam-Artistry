import React from "react";
import "./FameSection.scss";
import { motion, useInView } from "framer-motion";
import InstagramFeed from "./InstagramFeed";

// Import logos
import amazonLogo from "../../../assets/home/logos/amazon.png";
import flipkartLogo from "../../../assets/home/logos/flipkart.png";

const logos = [
  { name: "Amazon", logo: amazonLogo, backgroundColor: "#FFFFFF" },
  { name: "Flipkart", logo: flipkartLogo, backgroundColor: "#FFFFFF" },
];

// Repeated COPIES times for a seamless infinite scroll.
// If you change COPIES, update the keyframe percentage in SCSS (100 / COPIES).
const COPIES = 6;
const marqueeLogos = Array.from({ length: COPIES }, () => logos).flat();

const FameSection = () => {
  const sectionRef = React.useRef(null);
  const isInView = useInView(sectionRef, { once: true, amount: 0.2 });

  const titleVariants = {
    hidden: { opacity: 0, y: -40 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.7,
        ease: [0.25, 0.46, 0.45, 0.94]
      }
    }
  };

  const subtitleVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.6,
        delay: 0.3,
        ease: "easeOut"
      }
    }
  };

  const logoVariants = {
    hover: {
      y: -8,
      scale: 1.05,
      transition: {
        duration: 0.3,
        ease: "easeOut"
      }
    }
  };

  return (
    <motion.section
      className="fame-section"
      ref={sectionRef}
      initial={{ opacity: 0 }}
      animate={isInView ? { opacity: 1 } : { opacity: 0 }}
      transition={{ duration: 0.5 }}
    >
      <motion.h2
        className="fame-title"
        variants={titleVariants}
        initial="hidden"
        animate={isInView ? "visible" : "hidden"}
      >
        Join The Fame
      </motion.h2>

      {/* INSTAGRAM FEED SLIDER (live from backend) */}
      <InstagramFeed />

      {/* BOTTOM SECTION */}
      <motion.div
        className="fame-platforms"
        variants={subtitleVariants}
        initial="hidden"
        animate={isInView ? "visible" : "hidden"}
      >
        <h2 className="fame-subtitle">Now Closer to You</h2>

        {/* LOGOS MARQUEE */}
        <div className="fame-logos-outer">
          <div className="fame-logos-inner">
            {marqueeLogos.map((item, i) => (
              <motion.div
                className="fame-logo-item"
                key={i}
                variants={logoVariants}
                whileHover="hover"
              >
                <div
                  className="fame-logo-box"
                  style={{ backgroundColor: item.backgroundColor }}
                >
                  <img src={item.logo} alt={`${item.name} logo`} />
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.div>

    </motion.section>
  );
};

export default FameSection;
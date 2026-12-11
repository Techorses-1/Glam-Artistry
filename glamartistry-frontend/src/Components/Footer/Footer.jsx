import React, { useEffect, useRef, useState } from "react";
import { useLocation, Link } from "react-router-dom";
import "./Footer.scss";
import {
  FiInstagram, FiFacebook, FiLinkedin, FiYoutube, FiMapPin, FiPhone, FiMail,
  FiHome, FiMessageCircle, FiGift, FiChevronRight, FiArrowUpRight, FiArrowUp
} from "react-icons/fi";
import { motion, useInView } from "framer-motion";
import logo from "../../assets/logo/footer-logo.png";

const MAX_FOOTER_LINKS = 5;

const categoryPath = (main, sub) =>
  `/category/${encodeURIComponent(main)}/${encodeURIComponent(sub)}`;

const companyLinks = [
  { path: "/", label: "Home", Icon: FiHome },
  { path: "/contact", label: "Contact", Icon: FiMessageCircle },
  { path: "/gifts", label: "Gifts", Icon: FiGift },
];

const contactLinks = [
  { href: "tel:+917486008505", label: "+91 7486 008 505", Icon: FiPhone },
  { href: "mailto:marketing@glamourdecor.in", label: "marketing@glamourdecor.in", Icon: FiMail },
  {
    href: "https://www.google.com/maps/search/?api=1&query=41+Luna+Rd+Padra+Vadodara+391440",
    label: "41, Luna Rd, Taluko: Padra, District: Vadodara, Pincode: 391440, Gujarat.",
    Icon: FiMapPin,
    external: true,
  },
];

const socialLinks = [
  { href: "https://instagram.com", label: "Instagram", Icon: FiInstagram },
  { href: "https://facebook.com", label: "Facebook", Icon: FiFacebook },
  { href: "https://linkedin.com", label: "LinkedIn", Icon: FiLinkedin },
  { href: "https://youtube.com", label: "YouTube", Icon: FiYoutube },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1, delayChildren: 0.2 } }
};

const itemVariants = {
  hidden: { opacity: 0, y: 30 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] } }
};

const Footer = () => {
  const sectionRef = useRef(null);
  const isInView = useInView(sectionRef, { once: true, amount: 0.1 });
  const location = useLocation();
  const [productLinks, setProductLinks] = useState([]);

  // Show the sub categories that have the most products
  useEffect(() => {
    const fetchLinks = async () => {
      try {
        const response = await fetch(`${import.meta.env.VITE_API_URL}/categories/menu`);
        const data = await response.json();
        if (!data.success) return;

        const links = data.data
          .flatMap((main) =>
            main.subCategories.map((sub) => ({
              path: categoryPath(main.name, sub.name),
              label: sub.displayName,
              mainLabel: main.displayName,
              count: sub.productCount,
            }))
          )
          .sort((a, b) => b.count - a.count)
          .slice(0, MAX_FOOTER_LINKS);

        // Add the main category name when two sub categories share a name
        setProductLinks(
          links.map((link) =>
            links.filter((l) => l.label === link.label).length > 1
              ? { ...link, label: `${link.label} (${link.mainLabel})` }
              : link
          )
        );
      } catch (error) {
        console.error("[Footer] Failed to fetch categories:", error);
      }
    };
    fetchLinks();
  }, []);

  // Check if a link is active
  const isActive = (path) => location.pathname === path;

  return (
    <motion.footer
      className="footer"
      ref={sectionRef}
      variants={containerVariants}
      initial="hidden"
      animate={isInView ? "visible" : "hidden"}
    >
      <div className="footer-container">

        {/* LOGO + TAGLINE */}
        <motion.div className="footer-col footer-logo" variants={itemVariants}>
          <Link to="/" className="footer-logo__link">
            <img src={logo} alt="logo" />
          </Link>
          <p className="footer-tagline">YOUR TABLE,<br />YOUR CANVAS!</p>
        </motion.div>

        {/* COMPANY */}
        <motion.div className="footer-col page-links" variants={itemVariants}>
          <h4>COMPANY</h4>
          <ul>
            {companyLinks.map(({ path, label, Icon }) => (
              <li key={path}>
                <Link to={path} className={`footer-link ${isActive(path) ? "active-link" : ""}`}>
                  <Icon className="footer-link__icon" />
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </motion.div>

        {/* PRODUCTS */}
        {productLinks.length > 0 && (
          <motion.div className="footer-col" variants={itemVariants}>
            <h4>PRODUCTS</h4>
            <ul>
              {productLinks.map((link) => (
                <li key={link.path}>
                  <Link to={link.path} className={`footer-link ${isActive(link.path) ? "active-link" : ""}`}>
                    <FiChevronRight className="footer-link__icon" />
                    <span>{link.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </motion.div>
        )}

        {/* CONTACT */}
        <motion.div className="footer-col footer-contact" variants={itemVariants}>
          <h4>GET IN TOUCH</h4>
          <ul>
            {contactLinks.map(({ href, label, Icon, external }) => (
              <li key={href}>
                <a
                  href={href}
                  className="footer-contact__card"
                  {...(external && { target: "_blank", rel: "noopener noreferrer" })}
                >
                  <span className="footer-contact__icon"><Icon /></span>
                  <span className="footer-contact__text">{label}</span>
                  <FiArrowUpRight className="footer-contact__arrow" />
                </a>
              </li>
            ))}
          </ul>
        </motion.div>

      </div>

      {/* BOTTOM */}
      <motion.div className="footer-bottom" variants={itemVariants}>
        <div className="footer-copy">
          <p>Copyright © 2026 Glam Artistry, All Rights Reserved.</p>
          <p>
            Design and Developed by{" "}
            <a href="https://techorses.com" target="_blank" rel="noopener noreferrer">
              Techorses
            </a>
          </p>
        </div>

        <div className="footer-social">
          {socialLinks.map(({ href, label, Icon }) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>
              <Icon />
            </a>
          ))}

          <button
            type="button"
            className="footer-top"
            aria-label="Back to top"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            <FiArrowUp />
          </button>
        </div>
      </motion.div>
    </motion.footer>
  );
};

export default Footer;
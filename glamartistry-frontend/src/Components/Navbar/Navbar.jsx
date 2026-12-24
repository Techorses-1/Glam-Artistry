import React, { useState, useEffect, useRef } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
    FiSearch, FiHeart, FiShoppingCart, FiUser, FiChevronDown, FiChevronRight
} from "react-icons/fi";
import logo from "../../assets/logo/red-logo.png";
import "./Navbar.scss";
import CartSidebar from "../../Pages/Cart/CartSidebar";

const categoryPath = (main, sub) =>
    `/category/${encodeURIComponent(main)}/${encodeURIComponent(sub)}`;

const Navbar = () => {
    const [menuOpen, setMenuOpen] = useState(false);
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [showCartSidebar, setShowCartSidebar] = useState(false);
    const [cartCount, setCartCount] = useState(0);
    const [wishlistCount, setWishlistCount] = useState(0);
    const [categories, setCategories] = useState([]);
    const [menuStatus, setMenuStatus] = useState("loading");
    const [activeMain, setActiveMain] = useState(null);
    const [mobileMain, setMobileMain] = useState(null);
    const menuRef = useRef(null);
    const hamburgerRef = useRef(null);
    const dropdownRef = useRef(null);
    const location = useLocation();
    const navigate = useNavigate();

    // Fetch main categories with their sub categories
    useEffect(() => {
        const fetchMenu = async () => {
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/categories/menu`);
                const data = await response.json();
                if (!data.success) throw new Error(data.message);
                setCategories(data.data);
                setMenuStatus("ready");
            } catch (error) {
                console.error("[Navbar] Failed to fetch category menu:", error);
                setMenuStatus("error");
            }
        };
        fetchMenu();
    }, []);

    // Check if user is logged in
    const checkAuth = async () => {
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/users/profile`, {
                credentials: "include",
            });
            setIsLoggedIn(response.ok);
            return response.ok;
        } catch (err) {
            console.error("[Navbar] checkAuth error:", err);
            setIsLoggedIn(false);
            return false;
        }
    };

    // Fetch cart + wishlist counts
    const fetchCounts = async () => {
        try {
            const [cartRes, wishlistRes] = await Promise.all([
                fetch(`${import.meta.env.VITE_API_URL}/cart/summary`, {
                    credentials: "include",
                }),
                fetch(`${import.meta.env.VITE_API_URL}/wishlist/get`, {
                    credentials: "include",
                }),
            ]);

            if (cartRes.ok) {
                const cartData = await cartRes.json();
                if (cartData.success) setCartCount(cartData.totalItems || 0);
            }

            if (wishlistRes.ok) {
                const wishlistData = await wishlistRes.json();
                if (wishlistData.success) setWishlistCount(wishlistData.count || 0);
            }
        } catch (error) {
            console.error("[Navbar] Failed to fetch counts:", error);
        }
    };

    // On route change: verify auth, then fetch counts
    useEffect(() => {
        const run = async () => {
            const loggedIn = await checkAuth();
            if (loggedIn) {
                await fetchCounts();
            } else {
                setCartCount(0);
                setWishlistCount(0);
            }
        };
        run();
    }, [location]);

    // Lock scroll when menu open
    useEffect(() => {
        if (menuOpen) {
            document.body.style.overflow = "hidden";
        } else {
            document.body.style.overflow = "";
        }
        return () => { document.body.style.overflow = ""; };
    }, [menuOpen]);

    // Close on outside click
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (
                menuOpen &&
                menuRef.current &&
                !menuRef.current.contains(e.target) &&
                hamburgerRef.current &&
                !hamburgerRef.current.contains(e.target)
            ) {
                setMenuOpen(false);
            }
            if (
                dropdownOpen &&
                dropdownRef.current &&
                !dropdownRef.current.contains(e.target)
            ) {
                setDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [menuOpen, dropdownOpen]);

    // Close menus on route change
    useEffect(() => {
        setDropdownOpen(false);
        setMenuOpen(false);
    }, [location]);

    // Reset the opened sub menus when a menu closes
    useEffect(() => {
        if (!dropdownOpen) setActiveMain(null);
    }, [dropdownOpen]);

    useEffect(() => {
        if (!menuOpen) setMobileMain(null);
    }, [menuOpen]);

    // Handle protected navigation
    const handleProtectedNavigation = (path) => {
        if (isLoggedIn) {
            navigate(path);
        } else {
            navigate("/login", { state: { from: { pathname: path }, message: "Please log in to continue" } });
        }
    };

    // Handle cart click - opens sidebar instead of navigating
    const handleCartClick = () => {
        if (isLoggedIn) {
            setShowCartSidebar(true);
        } else {
            // come back to this page after login and open the cart
            navigate("/login", {
                state: {
                    from: { pathname: location.pathname, search: location.search, state: { ...location.state, openCart: true } },
                    message: "Please log in to see your cart",
                },
            });
        }
    };

    useEffect(() => {
        if (location.state?.openCart) setShowCartSidebar(true);
    }, [location]);

    // Check if a category page is active
    const isProductsActive = location.pathname.startsWith("/category/");

    const menuMessage =
        menuStatus === "loading" ? "Loading..."
            : menuStatus === "error" ? "Could not load categories"
                : categories.length === 0 ? "No categories available"
                    : "";

    return (
        <>
            {/* TOP BAR */}
            <div className="navbar-topbar">
                <p>" UP TO 50% OFF - LIMITED TIME ONLY! HURRY UP. "</p>
            </div>

            {/* MAIN NAV */}
            <nav className="navbar-main">
                <div className="navbar-container">

                    {/* LOGO */}
                    <div className="navbar-logo">
                        <NavLink to="/">
                            <img src={logo} alt="logo" />
                        </NavLink>
                    </div>

                    {/* DESKTOP LINKS */}
                    <ul className="navbar-links">
                        <li><NavLink to="/" className="navbar-link">HOME</NavLink></li>

                        {/* PRODUCTS DROPDOWN */}
                        <li
                            className={`navbar-dropdown ${dropdownOpen ? "active" : ""}`}
                            ref={dropdownRef}
                        >
                            <div
                                className={`navbar-dropdown-trigger ${isProductsActive ? "active-parent" : ""}`}
                                onClick={() => setDropdownOpen(!dropdownOpen)}
                            >
                                <span>PRODUCTS</span>
                                <FiChevronDown className={`dropdown-icon ${dropdownOpen ? "rotate" : ""}`} />
                            </div>

                            <ul className="navbar-dropdown-menu cat-menu">
                                {menuMessage && <li className="cat-empty">{menuMessage}</li>}

                                {categories.map((main) => (
                                    <li
                                        key={main._id}
                                        className={`cat-item ${activeMain === main._id ? "open" : ""}`}
                                        onMouseEnter={() => setActiveMain(main._id)}
                                        onMouseLeave={() => setActiveMain(null)}
                                    >
                                        <button
                                            type="button"
                                            className="cat-main"
                                            onClick={() => setActiveMain(main._id)}
                                            onFocus={() => setActiveMain(main._id)}
                                        >
                                            <span>{main.displayName}</span>
                                            <FiChevronRight />
                                        </button>

                                        {activeMain === main._id && (
                                            <ul className="cat-sub">
                                                {main.subCategories.length === 0 ? (
                                                    <li className="cat-empty">No products available</li>
                                                ) : (
                                                    main.subCategories.map((sub) => (
                                                        <li key={sub._id}>
                                                            <NavLink
                                                                to={categoryPath(main.name, sub.name)}
                                                                className="cat-link"
                                                                onClick={() => setDropdownOpen(false)}
                                                            >
                                                                <span>{sub.displayName}</span>
                                                                <small>{sub.productCount}</small>
                                                            </NavLink>
                                                        </li>
                                                    ))
                                                )}
                                            </ul>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </li>

                        <li><NavLink to="/contact" className="navbar-link">CONTACT</NavLink></li>
                        {/* <li><NavLink to="/gifts" className="navbar-link">GIFTS</NavLink></li> */}
                    </ul>

                    {/* DESKTOP ICONS */}
                    <div className="navbar-icons">
                        <FiSearch />

                        <div
                            className="navbar-icon-wrap"
                            onClick={() => handleProtectedNavigation("/wishlist")}
                        >
                            <FiHeart className={`navbar-heart ${wishlistCount > 0 ? "active" : ""}`} />
                            {wishlistCount > 0 && (
                                <span className="navbar-badge">{wishlistCount}</span>
                            )}
                        </div>

                        <div
                            className="navbar-icon-wrap"
                            onClick={handleCartClick}
                        >
                            <FiShoppingCart />
                            {cartCount > 0 && (
                                <span className="navbar-badge">{cartCount}</span>
                            )}
                        </div>

                        <FiUser onClick={() => handleProtectedNavigation("/profile")} />
                    </div>

                    {/* HAMBURGER */}
                    <button
                        ref={hamburgerRef}
                        className={`menu__icon navbar-hamburger ${menuOpen ? "is-open" : ""}`}
                        onClick={() => setMenuOpen((prev) => !prev)}
                        aria-label="Toggle menu"
                    >
                        <span></span>
                        <span></span>
                        <span></span>
                    </button>

                </div>
            </nav>

            {/* OVERLAY */}
            {menuOpen && <div className="navbar-overlay" onClick={() => setMenuOpen(false)} />}

            {/* MOBILE MENU */}
            <div
                ref={menuRef}
                className={`navbar-mobile ${menuOpen ? "active" : ""}`}
            >
                {/* CLOSE BUTTON inside menu */}
                <div className="navbar-mobile-header">
                    <NavLink to="/" onClick={() => setMenuOpen(false)}>
                        <img src={logo} alt="logo" className="navbar-mobile-logo" />
                    </NavLink>
                    <button
                        className={`menu__icon ${menuOpen ? "is-open" : ""}`}
                        onClick={() => setMenuOpen(false)}
                        aria-label="Close menu"
                    >
                        <span></span>
                        <span></span>
                        <span></span>
                    </button>
                </div>

                <ul className="navbar-mobile-links">
                    <li><NavLink to="/" onClick={() => setMenuOpen(false)}>Home</NavLink></li>

                    {/* MOBILE PRODUCTS SUBMENU */}
                    <li className="mobile-submenu">
                        <div className="mobile-submenu-title">Products</div>
                        <ul className="mobile-submenu-links">
                            {menuMessage && <li className="cat-empty">{menuMessage}</li>}

                            {categories.map((main) => (
                                <li key={main._id}>
                                    <button
                                        type="button"
                                        className={`cat-mobile-main ${mobileMain === main._id ? "open" : ""}`}
                                        onClick={() => setMobileMain(mobileMain === main._id ? null : main._id)}
                                    >
                                        <span>{main.displayName}</span>
                                        <FiChevronDown />
                                    </button>

                                    {mobileMain === main._id && (
                                        <ul className="cat-mobile-sub">
                                            {main.subCategories.length === 0 ? (
                                                <li className="cat-empty">No products available</li>
                                            ) : (
                                                main.subCategories.map((sub) => (
                                                    <li key={sub._id}>
                                                        <NavLink
                                                            to={categoryPath(main.name, sub.name)}
                                                            onClick={() => setMenuOpen(false)}
                                                        >
                                                            {sub.displayName}
                                                        </NavLink>
                                                    </li>
                                                ))
                                            )}
                                        </ul>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </li>

                    <li><NavLink to="/contact" onClick={() => setMenuOpen(false)}>Contact</NavLink></li>
                    {/* <li><NavLink to="/gifts" onClick={() => setMenuOpen(false)}>Gifts</NavLink></li> */}
                </ul>

                {/* MOBILE ICONS */}
                <div className="navbar-mobile-icons">
                    <FiSearch />

                    <div
                        className="navbar-icon-wrap"
                        onClick={() => {
                            setMenuOpen(false);
                            handleProtectedNavigation("/wishlist");
                        }}
                    >
                        <FiHeart className={`navbar-heart ${wishlistCount > 0 ? "active" : ""}`} />
                        {wishlistCount > 0 && (
                            <span className="navbar-badge">{wishlistCount}</span>
                        )}
                    </div>

                    <div
                        className="navbar-icon-wrap"
                        onClick={() => {
                            setMenuOpen(false);
                            handleCartClick();
                        }}
                    >
                        <FiShoppingCart />
                        {cartCount > 0 && (
                            <span className="navbar-badge">{cartCount}</span>
                        )}
                    </div>

                    <FiUser onClick={() => {
                        setMenuOpen(false);
                        handleProtectedNavigation("/profile");
                    }} />
                </div>
            </div>

            {/* Cart Sidebar Component */}
            {showCartSidebar && (
                <CartSidebar
                    isOpen={showCartSidebar}
                    onClose={() => setShowCartSidebar(false)}
                />
            )}
        </>
    );
};

export default Navbar;
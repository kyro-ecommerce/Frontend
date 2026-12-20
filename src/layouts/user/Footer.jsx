import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiMapPin, FiPhone, FiMail, FiFacebook, FiInstagram, FiCreditCard } from "react-icons/fi";
import { productService } from "../../services/user/product.service";

const CATEGORY_LABELS = {
  phone: "Điện thoại",
  laptop: "Laptop",
  tablet: "Máy tính bảng",
  accessory: "Phụ kiện",
  accessories: "Phụ kiện",
  "desktop-computers": "Máy tính bàn",
  "other-products": "Sản phẩm khác",
  monitor: "Màn hình",
  mouse: "Chuột",
  keyboard: "Bàn phím",
  "2-in-1": "Laptop 2-trong-1",
  gaming: "Laptop Gaming",
  "gaming-console": "Máy chơi game",
};

const toSlug = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, "-");

const getCategoryLabel = (name) => {
  const key = toSlug(name);
  return CATEGORY_LABELS[key] || name;
};

const FooterLinkSection = ({ title, titlePath, links }) => {
  return (
    <div>
      <h3 className="mb-4 text-xs sm:text-sm font-bold text-white uppercase tracking-wider border-l-2 border-blue-500 pl-2.5">
        {titlePath ? (
          <Link to={titlePath} className="hover:text-blue-400 transition-colors">
            {title}
          </Link>
        ) : (
          title
        )}
      </h3>
      <ul className="space-y-2">
        {links.map((item) => (
          <li key={item.to}>
            <Link
              to={item.to}
              className="text-xs sm:text-sm text-gray-400 hover:text-blue-400 hover:translate-x-1 transition-all duration-200 inline-block"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};

const Footer = () => {
  const [categoryTree, setCategoryTree] = useState([]);

  useEffect(() => {
    let cancelled = false;
    productService
      .getCategories()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data)) {
          setCategoryTree(res.data);
        }
      })
      .catch(() => {
        if (!cancelled) setCategoryTree([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const footerSections = useMemo(() => {
    const byKey = new Map();
    for (const cat of categoryTree) {
      if (!cat?.name) continue;
      byKey.set(toSlug(cat.name), cat);
    }

    const buildSubLinks = (cat, prefix) =>
      (cat?.subCategories || []).map((sub) => ({
        label: getCategoryLabel(sub.name),
        to: `${prefix}/${encodeURIComponent(toSlug(sub.name))}`,
      }));

    const sections = [];

    const phoneCat = byKey.get("phone");
    if (phoneCat) {
      sections.push({
        key: "phone",
        title: getCategoryLabel(phoneCat.name),
        titlePath: "/categories/phone",
        links: [{ label: "Tất cả điện thoại", to: "/categories/phone" }, ...buildSubLinks(phoneCat, "/categories/phone")],
      });
    }

    const laptopCat = byKey.get("laptop");
    if (laptopCat) {
      sections.push({
        key: "laptop",
        title: getCategoryLabel(laptopCat.name),
        titlePath: "/categories/laptop",
        links: [{ label: "Tất cả laptop", to: "/categories/laptop" }, ...buildSubLinks(laptopCat, "/categories/laptop")],
      });
    }

    const tabletCat = byKey.get("tablet");
    if (tabletCat) {
      sections.push({
        key: "tablet",
        title: getCategoryLabel(tabletCat.name),
        titlePath: "/categories/tablet",
        links: [{ label: "Tất cả máy tính bảng", to: "/categories/tablet" }, ...buildSubLinks(tabletCat, "/categories/tablet")],
      });
    }

    const accessoriesCat = byKey.get("accessories");
    const accessoryCat = byKey.get("accessory");
    if (accessoriesCat || accessoryCat) {
      const seen = new Set();
      const mergedLinks = [
        ...buildSubLinks(accessoriesCat, "/categories/accessories"),
        ...buildSubLinks(accessoryCat, "/categories/accessories"),
      ].filter((item) => {
        if (seen.has(item.to)) return false;
        seen.add(item.to);
        return true;
      });
      sections.push({
        key: "accessories",
        title: "Phụ kiện",
        titlePath: "/categories/accessories",
        links: [{ label: "Tất cả phụ kiện", to: "/categories/accessories" }, ...mergedLinks],
      });
    }

    const desktopCat = byKey.get("desktop-computers");
    const otherCat = byKey.get("other-products");
    const extraLinks = [];
    if (desktopCat) {
      extraLinks.push({ label: getCategoryLabel(desktopCat.name), to: "/categories/desktop-computers" });
      extraLinks.push(...buildSubLinks(desktopCat, "/categories/desktop-computers"));
    }
    if (otherCat) {
      extraLinks.push(...buildSubLinks(otherCat, "/categories/other-products"));
    }
    extraLinks.push({ label: "Tất cả sản phẩm", to: "/products" });

    sections.push({
      key: "others",
      title: "PC & Thiết bị khác",
      titlePath: "/products",
      links: extraLinks,
    });

    return sections;
  }, [categoryTree]);

  return (
    <footer className="bg-[#0B0F17] text-gray-300 border-t border-gray-800/60 font-sans">
      <div className="max-w-screen-xl mx-auto px-6 py-12 md:py-16">
        {/* Dynamic Category Navigation Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-8 mb-12">
          {footerSections.map((section) => (
            <FooterLinkSection
              key={section.key}
              title={section.title}
              titlePath={section.titlePath}
              links={section.links}
            />
          ))}
        </div>

        {/* Divider */}
        <div className="border-t border-gray-800/80 pt-8 mt-8">
          <div className="flex flex-col lg:flex-row justify-between items-center gap-6 text-center lg:text-left">
            
            {/* Address & Contact */}
            <div className="text-xs sm:text-sm text-gray-400 space-y-2">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-3">Địa chỉ & Liên hệ</h4>
              <p className="flex items-center justify-center lg:justify-start gap-2">
                <FiMapPin className="text-blue-500 shrink-0" />
                <span>97 Man Thiện, Thủ Đức, TP. Hồ Chí Minh</span>
              </p>
              <p className="flex items-center justify-center lg:justify-start gap-2">
                <FiPhone className="text-blue-500 shrink-0" />
                <span>Phone: <a href="tel:0012345678" className="text-gray-300 hover:text-blue-400 transition-colors">(00) 1234 5678</a></span>
              </p>
              <p className="flex items-center justify-center lg:justify-start gap-2">
                <FiMail className="text-blue-500 shrink-0" />
                <span>E-mail: <a href="mailto:shop@email.com" className="text-gray-300 hover:text-blue-400 transition-colors">shop@email.com</a></span>
              </p>
            </div>

            {/* Social & Payment Links */}
            <div className="flex flex-col items-center gap-3">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Kết nối với chúng tôi</span>
              <div className="flex items-center space-x-3">
                <a
                  href="https://www.facebook.com/tran.si.cuong.2025"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full bg-gray-800/80 border border-gray-700/60 flex items-center justify-center text-gray-300 hover:text-white hover:bg-blue-600 hover:border-blue-600 transition-all duration-300"
                  title="Facebook"
                >
                  <FiFacebook className="text-base" />
                </a>
                <a
                  href="https://www.facebook.com/tran.si.cuong.2025"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full bg-gray-800/80 border border-gray-700/60 flex items-center justify-center text-gray-300 hover:text-white hover:bg-pink-600 hover:border-pink-600 transition-all duration-300"
                  title="Instagram"
                >
                  <FiInstagram className="text-base" />
                </a>
                <a
                  href="https://vnpay.vn"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full bg-gray-800/80 border border-gray-700/60 flex items-center justify-center text-gray-300 hover:text-white hover:bg-blue-500 hover:border-blue-500 transition-all duration-300"
                  title="VNPay"
                >
                  <FiCreditCard className="text-base" />
                </a>
              </div>
            </div>

            {/* Copyright */}
            <div className="text-xs text-gray-500">
              <p>Copyright © 2026 Kyro Store Pty. Ltd.</p>
              <p className="mt-1">Tất cả các quyền được bảo lưu.</p>
            </div>

          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;

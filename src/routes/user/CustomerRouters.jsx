import React, { useEffect } from 'react';
import { Navigate, Routes, Route, useLocation, useParams } from 'react-router-dom';
import Home from '../../pages/user/Home/Home';
import UserAccount from '../../pages/user/UserAccount/UserAccount';
import UserOrders from '../../pages/user/UserAccount/UserOrders';
import OrderDetail from '../../pages/user/UserAccount/OrderDetail';
import Cart from '../../pages/user/Cart/Cart';
import Catalog from '../../pages/user/Catalog/Catalog';
import ProductDetail from '../../pages/user/ProductDetail/ProductDetail';
import AppLayout from '../../layouts/user/AppLayout';
import { FilterProvider } from '../../features/user/catalog/FilterContext';
import ForgotPassword from '../../pages/user/Auth/ForgotPassword';
import LoginPage from '../../pages/user/Auth/LoginPage';
import Checkout from '../../pages/user/Checkout/Checkout';
import OAuthRedirect from '../../pages/user/Auth/OAuthRedirect';
import ProtectedRoute from './ProtectedRoute';

const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
};

const categories = {
  laptop: 'laptop',
  'desktop-computers': 'desktops',
  accessories: 'accessories',
  phone: 'phone',
  tablet: 'tablet',
  'computer-parts': 'components',
  'other-products': 'others',
};

// Preserve bookmarks, checkout state and links shared before the route change.
const LegacyRedirect = ({ base }) => {
  const { id, page, term } = useParams();
  const { search, hash, state } = useLocation();
  const params = new URLSearchParams(search);
  if (term && !params.has('q')) params.set('q', term.replace(/^search=/, ''));
  if (page && !params.has('page')) params.set('page', page);
  const pathname = id ? `${base}/${encodeURIComponent(id)}` : base;
  return (
    <Navigate replace state={state} to={{ pathname, search: params.toString(), hash }} />
  );
};

const CustomerRouters = () => {
  return (
    <div>
      <ScrollToTop />
      <FilterProvider>
        <Routes>
          <Route path="/" element={<AppLayout />}>
            <Route index element={<Home />} />
            <Route path="products" element={<Catalog category="all" />} />
            <Route path="products/:productId" element={<ProductDetail />} />
            {Object.entries(categories).map(([slug, category]) => (
              <Route key={slug} path={`categories/${slug}/:secondLevelCategory?`}
                element={<Catalog category={category} />} />
            ))}

            <Route path="product/all/:page?" element={<LegacyRedirect base="/products" />} />
            <Route path="product/:id" element={<LegacyRedirect base="/products" />} />
            <Route path="search/:term?/:page?" element={<LegacyRedirect base="/products" />} />
            <Route path="my-order/:id?" element={<LegacyRedirect base="/orders" />} />
            {Object.entries(categories).flatMap(([slug, category]) =>
              // Older sidebar links sometimes used the internal category key.
              [...new Set([slug, category])].map(alias => (
                <Route key={`legacy-${alias}`} path={`${alias}/:id?/:page?`}
                  element={<LegacyRedirect base={`/categories/${slug}`} />} />
              ))
            )}

            {/* Protected Routes */}
            <Route path="orders" element={
              <ProtectedRoute>
                <UserOrders />
              </ProtectedRoute>
            } />
            
            <Route path="account" element={
              <ProtectedRoute>
                <UserAccount />
              </ProtectedRoute>
            } />
            
            <Route path="orders/:orderId" element={
              <ProtectedRoute>
                <OrderDetail />
              </ProtectedRoute>
            } />

            <Route path="cart" element={
              <ProtectedRoute>
                <Cart />
              </ProtectedRoute>
            } />

            <Route path="checkout" element={
              <ProtectedRoute>
                <Checkout />
              </ProtectedRoute>
            } />

            {/* Public Routes */}
            <Route path="login" element={<LoginPage />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="oauth2/redirect" element={<OAuthRedirect />} />
          </Route>
        </Routes>
      </FilterProvider>
    </div>
  )
}

export default CustomerRouters

import { Suspense, lazy, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { PublicLayout } from '@/components/layout/public-layout';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { AdminLayout } from '@/components/layout/admin-layout';
import { AccountLayout } from '@/components/layout/account-layout';
import { RequireAuth } from '@/components/require-auth';
import { InstallPrompt } from '@/components/install-prompt';
import { PwaUpdates } from '@/components/pwa-updates';
import { PageLoader } from '@/components/ui/states';
import { HomePage } from '@/pages/home';
import { LoginPage } from '@/pages/login';
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from '@/pages/auth-recovery';
import { ContactPage, PrivacyPage, RefundPolicyPage, TermsPage } from '@/pages/legal';
import { playOrderChime } from '@/lib/sound';
import { showOrderBrowserNotification } from '@/lib/browser-alerts';
import { RegisterPage } from '@/pages/register';
import { NotFoundPage } from '@/pages/not-found';
import { OfflinePage } from '@/pages/offline';
import { tokenStore } from '@/lib/api';
import { bindRealtime, connectRealtime, disconnectRealtime } from '@/lib/socket';
import { useAuthStore } from '@/stores/auth';

// Pages load on demand so the first visit downloads only the shell and the
// current screen. Each page keeps its own chunk.
const MarketplacePage = lazy(() => import('@/pages/marketplace').then((m) => ({ default: m.MarketplacePage })));
const StorefrontPage = lazy(() => import('@/pages/storefront').then((m) => ({ default: m.StorefrontPage })));
const ProductPage = lazy(() => import('@/pages/product').then((m) => ({ default: m.ProductPage })));
const AccountPage = lazy(() => import('@/pages/account').then((m) => ({ default: m.AccountPage })));
const CartPage = lazy(() => import('@/pages/cart').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import('@/pages/checkout').then((m) => ({ default: m.CheckoutPage })));
const OrdersPage = lazy(() => import('@/pages/orders').then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => import('@/pages/order-detail').then((m) => ({ default: m.OrderDetailPage })));
const NotificationsPage = lazy(() => import('@/pages/notifications').then((m) => ({ default: m.NotificationsPage })));
const StaffInvitesPage = lazy(() => import('@/pages/staff-invites').then((m) => ({ default: m.StaffInvitesPage })));
const DeliveriesPage = lazy(() => import('@/pages/deliveries').then((m) => ({ default: m.DeliveriesPage })));
const ClinicsPage = lazy(() => import('@/pages/clinics').then((m) => ({ default: m.ClinicsPage })));
const ClinicDetailPage = lazy(() => import('@/pages/clinic-detail').then((m) => ({ default: m.ClinicDetailPage })));
const BookingsPage = lazy(() => import('@/pages/bookings').then((m) => ({ default: m.BookingsPage })));
const RegisterClinicPage = lazy(() => import('@/pages/register-clinic').then((m) => ({ default: m.RegisterClinicPage })));
const OwnerClinicPage = lazy(() => import('@/pages/owner/clinic').then((m) => ({ default: m.OwnerClinicPage })));
const SalonsPage = lazy(() => import('@/pages/salons').then((m) => ({ default: m.SalonsPage })));
const SalonDetailPage = lazy(() => import('@/pages/salon-detail').then((m) => ({ default: m.SalonDetailPage })));
const RegisterSalonPage = lazy(() => import('@/pages/register-salon').then((m) => ({ default: m.RegisterSalonPage })));
const OwnerSalonPage = lazy(() => import('@/pages/owner/salon').then((m) => ({ default: m.OwnerSalonPage })));
const OwnerOverviewPage = lazy(() => import('@/pages/owner/overview').then((m) => ({ default: m.OwnerOverviewPage })));
const ShopProfilePage = lazy(() => import('@/pages/owner/shop-profile').then((m) => ({ default: m.ShopProfilePage })));
const OwnerProductsPage = lazy(() => import('@/pages/owner/products').then((m) => ({ default: m.OwnerProductsPage })));
const ProductFormPage = lazy(() => import('@/pages/owner/product-form').then((m) => ({ default: m.ProductFormPage })));
const OwnerCategoriesPage = lazy(() => import('@/pages/owner/categories').then((m) => ({ default: m.OwnerCategoriesPage })));
const OwnerStorefrontPage = lazy(() => import('@/pages/owner/storefront').then((m) => ({ default: m.OwnerStorefrontPage })));
const OwnerOrdersPage = lazy(() => import('@/pages/owner/orders').then((m) => ({ default: m.OwnerOrdersPage })));
const OwnerOrderDetailPage = lazy(() => import('@/pages/owner/order-detail').then((m) => ({ default: m.OwnerOrderDetailPage })));
const OwnerStaffPage = lazy(() => import('@/pages/owner/staff').then((m) => ({ default: m.OwnerStaffPage })));
const OwnerSubscriptionPage = lazy(() => import('@/pages/owner/subscription').then((m) => ({ default: m.OwnerSubscriptionPage })));
const OwnerAnalyticsPage = lazy(() => import('@/pages/owner/analytics').then((m) => ({ default: m.OwnerAnalyticsPage })));
const AdminOverviewPage = lazy(() => import('@/pages/admin/overview').then((m) => ({ default: m.AdminOverviewPage })));
const AdminUsersPage = lazy(() => import('@/pages/admin/users').then((m) => ({ default: m.AdminUsersPage })));
const AdminShopsPage = lazy(() => import('@/pages/admin/shops').then((m) => ({ default: m.AdminShopsPage })));
const AdminShopDetailPage = lazy(() => import('@/pages/admin/shop-detail').then((m) => ({ default: m.AdminShopDetailPage })));
const AdminSubscriptionsPage = lazy(() => import('@/pages/admin/subscriptions').then((m) => ({ default: m.AdminSubscriptionsPage })));
const FavoritesPage = lazy(() => import('@/pages/favorites').then((m) => ({ default: m.FavoritesPage })));
const OwnerCouponsPage = lazy(() => import('@/pages/owner/coupons').then((m) => ({ default: m.OwnerCouponsPage })));
const OwnerReviewsPage = lazy(() => import('@/pages/owner/reviews').then((m) => ({ default: m.OwnerReviewsPage })));
const AdminCategoriesPage = lazy(() => import('@/pages/admin/categories').then((m) => ({ default: m.AdminCategoriesPage })));

function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const element = document.getElementById(hash.replace('#', ''));
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname, hash]);
  return null;
}

function useOnlineStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/**
 * Opens one socket for the signed-in user and refreshes the affected lists when
 * a new event arrives. The API decides what each user is allowed to hear.
 * The socket client loads on demand so guests do not download it.
 */
function RealtimeBridge() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;

  useEffect(() => {
    const token = tokenStore.get();
    if (!userId || !token) {
      disconnectRealtime();
      return;
    }

    let cancelled = false;
    let unbind: (() => void) | undefined;

    void connectRealtime(token).then((socket) => {
      if (!socket || cancelled) return;
      unbind = bindRealtime(socket, {
        onNotification: (notification) => {
          void queryClient.invalidateQueries({ queryKey: ['notifications'] });
          void queryClient.invalidateQueries({ queryKey: ['notification-unread'] });
          if (notification.type === 'order.new') {
            playOrderChime();
            void showOrderBrowserNotification(notification);
          }
          toast(notification.title, { description: notification.body });
        },
        onChange: () => {
          void queryClient.invalidateQueries({ queryKey: ['owner-orders'] });
          void queryClient.invalidateQueries({ queryKey: ['orders'] });
          void queryClient.invalidateQueries({ queryKey: ['deliveries'] });
          void queryClient.invalidateQueries({ queryKey: ['order'] });
          void queryClient.invalidateQueries({ queryKey: ['cart'] });
          void queryClient.invalidateQueries({ queryKey: ['bookings'] });
          void queryClient.invalidateQueries({ queryKey: ['owner-clinic-bookings'] });
          void queryClient.invalidateQueries({ queryKey: ['owner-clinic-slots'] });
          void queryClient.invalidateQueries({ queryKey: ['owner-clinic-services'] });
          void queryClient.invalidateQueries({ queryKey: ['clinic'] });
          void queryClient.invalidateQueries({ queryKey: ['salon'] });
        },
      });
    });

    return () => {
      cancelled = true;
      unbind?.();
      disconnectRealtime();
    };
  }, [userId, queryClient]);

  return null;
}

export default function App() {
  const initialize = useAuthStore((state) => state.initialize);
  const online = useOnlineStatus();

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return (
    <>
      <ScrollManager />
      <RealtimeBridge />
      <PwaUpdates />
      {!online ? (
        <div
          role="status"
          className="sticky top-0 z-[70] flex items-center justify-center gap-2 border-b border-warning/30 bg-warning/15 px-4 py-1.5 text-xs font-medium text-warning"
        >
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          You are offline. Saved pages stay open. New changes wait for the network.
        </div>
      ) : null}
      <InstallPrompt />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<HomePage />} />
            <Route path="marketplace" element={<MarketplacePage />} />
            <Route path="shop/:slug" element={<StorefrontPage />} />
            <Route path="product/:shopSlug/:productSlug" element={<ProductPage />} />
            <Route path="clinics" element={<ClinicsPage />} />
            <Route path="clinics/:slug" element={<ClinicDetailPage />} />
            <Route path="salons" element={<SalonsPage />} />
            <Route path="salons/:slug" element={<SalonDetailPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="forgot-password" element={<ForgotPasswordPage />} />
            <Route path="reset-password" element={<ResetPasswordPage />} />
            <Route path="verify-email" element={<VerifyEmailPage />} />
            <Route path="terms" element={<TermsPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
            <Route path="refund-policy" element={<RefundPolicyPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="offline" element={<OfflinePage />} />

            {/* Cart, checkout and orders need a session. */}
            <Route element={<RequireAuth />}>
              <Route path="cart" element={<CartPage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="favorites" element={<FavoritesPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="orders/:orderId" element={<OrderDetailPage />} />
              <Route path="bookings" element={<BookingsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="staff/invites" element={<StaffInvitesPage />} />
            </Route>

            <Route element={<RequireAuth roles={['SHOP_OWNER', 'SUPER_ADMIN']} />}>
              <Route path="register-clinic" element={<RegisterClinicPage />} />
              <Route path="register-salon" element={<RegisterSalonPage />} />
            </Route>

            <Route element={<RequireAuth roles={['STAFF', 'SHOP_OWNER', 'SUPER_ADMIN']} />}>
              <Route
                path="staff/deliveries"
                element={
                  <div className="container py-8">
                    <DeliveriesPage staffMode />
                  </div>
                }
              />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route element={<RequireAuth />}>
            <Route path="account" element={<AccountLayout />}>
              <Route index element={<AccountPage />} />
            </Route>
          </Route>

          <Route element={<RequireAuth roles={['SHOP_OWNER', 'SUPER_ADMIN']} />}>
            <Route path="dashboard" element={<DashboardLayout />}>
              <Route index element={<OwnerOverviewPage />} />
              <Route path="shop" element={<ShopProfilePage />} />
              <Route path="products" element={<OwnerProductsPage />} />
              <Route path="products/new" element={<ProductFormPage />} />
              <Route path="products/:productId" element={<ProductFormPage />} />
              <Route path="categories" element={<OwnerCategoriesPage />} />
              <Route path="storefront" element={<OwnerStorefrontPage />} />
              <Route path="orders" element={<OwnerOrdersPage />} />
              <Route path="orders/:orderId" element={<OwnerOrderDetailPage />} />
              <Route path="deliveries" element={<DeliveriesPage />} />
              <Route path="coupons" element={<OwnerCouponsPage />} />
              <Route path="reviews" element={<OwnerReviewsPage />} />
              <Route path="staff" element={<OwnerStaffPage />} />
              <Route path="clinic" element={<OwnerClinicPage />} />
              <Route path="salon" element={<OwnerSalonPage />} />
              <Route path="subscription" element={<OwnerSubscriptionPage />} />
              <Route path="analytics" element={<OwnerAnalyticsPage />} />
            </Route>
          </Route>

          <Route element={<RequireAuth roles={['SUPER_ADMIN']} />}>
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<AdminOverviewPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="shops" element={<AdminShopsPage />} />
              <Route path="shops/:shopId" element={<AdminShopDetailPage />} />
              <Route path="subscriptions" element={<AdminSubscriptionsPage />} />
              <Route path="categories" element={<AdminCategoriesPage />} />
            </Route>
          </Route>

          <Route path="/storefront" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

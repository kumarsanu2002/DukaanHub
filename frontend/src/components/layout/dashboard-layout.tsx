import { Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  CreditCard,
  FolderTree,
  LayoutDashboard,
  Package,
  MessageSquare,
  Palette,
  Scissors,
  ShoppingBag,
  Tag,
  Stethoscope,
  Store,
  Truck,
  UserRound,
  Users,
} from 'lucide-react';
import { OrderAlertsBanner } from '@/components/order-alerts';
import { api } from '@/lib/api';
import type { DashboardShop } from '@/types/api';
import { AppShell, type NavItem } from './app-shell';

const shopNavItems: NavItem[] = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, end: true },
  { label: 'Analytics', to: '/dashboard/analytics', icon: BarChart3 },
  { label: 'My shop', to: '/dashboard/shop', icon: Store },
  { label: 'Products', to: '/dashboard/products', icon: Package },
  { label: 'Orders', to: '/dashboard/orders', icon: ShoppingBag },
  { label: 'Coupons', to: '/dashboard/coupons', icon: Tag },
  { label: 'Reviews', to: '/dashboard/reviews', icon: MessageSquare },
  { label: 'Deliveries', to: '/dashboard/deliveries', icon: Truck },
  { label: 'Staff', to: '/dashboard/staff', icon: Users },
  { label: 'Plan & billing', to: '/dashboard/subscription', icon: CreditCard },
  { label: 'Categories', to: '/dashboard/categories', icon: FolderTree },
  { label: 'Storefront', to: '/dashboard/storefront', icon: Palette },
];

const clinicNavItem: NavItem = { label: 'Clinic & bookings', to: '/dashboard/clinic', icon: Stethoscope };
const salonNavItem: NavItem = { label: 'Salon & bookings', to: '/dashboard/salon', icon: Scissors };

export function DashboardLayout() {
  const shopQuery = useQuery({
    queryKey: ['owner-shop'],
    queryFn: () => api.get<{ shop: DashboardShop | null }>('/owner/shop'),
  });
  const isClinic = shopQuery.data?.shop?.kind === 'CLINIC';
  const isSalon = shopQuery.data?.shop?.kind === 'SALON';
  const isBookingBusiness = isClinic || isSalon;
  const hasShop = Boolean(shopQuery.data?.shop);
  const navItems: NavItem[] = [
    ...shopNavItems,
    ...(isClinic ? [clinicNavItem] : []),
    ...(isSalon ? [salonNavItem] : []),
    { label: 'Account', to: '/account', icon: UserRound },
  ];

  return (
    <AppShell
      productName={isClinic ? 'Clinic dashboard' : isSalon ? 'Salon dashboard' : 'Shop dashboard'}
      navItems={navItems}
      help={{ phone: '+916204874825', label: '+91 62048 74825' }}
      footerNote={
        isClinic
          ? 'Keep your clinic profile and time slots current. Patients book directly with you.'
          : isSalon
            ? 'Keep your salon services, prices and time slots current. Customers book directly with you.'
            : 'Keep your shop address and UPI ID accurate. Customers pay you directly.'
      }
    >
      {hasShop && !isBookingBusiness ? <OrderAlertsBanner /> : null}
      <Outlet />
    </AppShell>
  );
}

import { FolderTree, LayoutDashboard, ReceiptText, Store, Users } from 'lucide-react';
import { AppShell, type NavItem } from './app-shell';

const navItems: NavItem[] = [
  { label: 'Platform overview', to: '/admin', icon: LayoutDashboard, end: true },
  { label: 'Shops', to: '/admin/shops', icon: Store },
  { label: 'Plan payments', to: '/admin/subscriptions', icon: ReceiptText },
  { label: 'Marketplace categories', to: '/admin/categories', icon: FolderTree },
  { label: 'Users', to: '/admin/users', icon: Users },
];

export function AdminLayout() {
  return <AppShell productName="Admin console" navItems={navItems} footerNote="Admin actions are audited." />;
}

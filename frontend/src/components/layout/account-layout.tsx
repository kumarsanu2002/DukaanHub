import { UserRound } from 'lucide-react';
import { AppShell, type NavItem } from './app-shell';

const navItems: NavItem[] = [{ label: 'Profile', to: '/account', icon: UserRound, end: true }];

export function AccountLayout() {
  return <AppShell productName="My account" navItems={navItems} />;
}

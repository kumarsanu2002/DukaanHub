import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown, LogOut, Menu, Phone, PhoneCall, ShieldCheck, X } from 'lucide-react';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/stores/auth';
import { cn, initials } from '@/lib/utils';

export type NavItem = { label: string; to: string; icon: LucideIcon; end?: boolean };

export function AppShell({
  productName,
  navItems,
  footerNote,
  help,
  children,
}: {
  productName: string;
  navItems: NavItem[];
  footerNote?: string;
  help?: { phone: string; label: string };
  children?: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { user, logout } = useAuthStore();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-dvh bg-muted/30">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r bg-card transition-transform duration-200 lg:translate-x-0',
          mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full',
        )}
        aria-label="Dashboard navigation"
      >
        <div className="flex h-16 items-center justify-between border-b px-5">
          <Link to="/" className="flex items-center gap-2.5" aria-label="DukaanHub home">
            <LogoMark />
            <span className="text-[15px] font-semibold leading-tight">
              DukaanHub
              <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {productName}
              </span>
            </span>
          </Link>
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border lg:hidden"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => (
            <NavEntry key={item.to} item={item} />
          ))}
        </nav>

        <div className="space-y-3 border-t p-4">
          {footerNote ? <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">{footerNote}</p> : null}
          {help ? (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold">
                <PhoneCall className="h-4 w-4 text-primary" aria-hidden="true" />
                Need help setting up?
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Call our team. We will help you set up your shop.
              </p>
              <a
                href={`tel:${help.phone}`}
                className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                {help.label}
              </a>
            </div>
          ) : null}
          <div className="flex items-center gap-2.5 rounded-lg border bg-muted/40 p-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {user ? initials(user.fullName) : '—'}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium">{user?.fullName}</p>
              <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-foreground/30 backdrop-blur-sm lg:hidden"
          aria-label="Close navigation overlay"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <div className="lg:pl-72">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/85 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden text-sm font-medium text-muted-foreground sm:inline">{productName}</span>
          </div>

          <div className="flex items-center gap-2">
            {user?.roles.includes('SUPER_ADMIN') ? (
              <Badge variant="outline" className="hidden gap-1 sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {user.roles.includes('SHOP_OWNER') ? 'Owner + admin' : 'Super admin'}
              </Badge>
            ) : null}
            {help ? (
              <a
                href={`tel:${help.phone}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted lg:hidden"
                aria-label={`Call DukaanHub setup help at ${help.label}`}
              >
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Help</span>
              </a>
            ) : null}
            <Link
              to="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted"
            >
              View marketplace
            </Link>
            <details className="relative">
              <summary
                className="flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg border px-2 text-sm hover:bg-muted [&::-webkit-details-marker]:hidden"
                aria-label="Account menu"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                  {user ? initials(user.fullName) : '—'}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              </summary>
              <div className="absolute right-0 top-11 w-56 rounded-lg border bg-card p-1.5 shadow-lg">
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-medium">{user?.fullName}</p>
                  <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                </div>
                <div className="my-1 border-t" />
                <Link to="/account" className="block rounded-md px-2.5 py-2 text-sm hover:bg-muted">
                  My account
                </Link>
                <button
                  type="button"
                  className="block w-full rounded-md px-2.5 py-2 text-left text-sm text-destructive hover:bg-destructive/10"
                  onClick={() => void logout()}
                >
                  Sign out
                </button>
              </div>
            </details>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}

function NavEntry({ item }: { item: NavItem }) {
  const location = useLocation();
  const active = item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
        active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
      aria-current={active ? 'page' : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {item.label}
    </Link>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">{eyebrow}</p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, Store, X } from 'lucide-react';
import { CartLink } from '@/components/cart-link';
import { NotificationBell } from '@/components/notification-bell';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth';
import { cn } from '@/lib/utils';

const navLinks = [
  { label: 'Find shops', to: '/marketplace' },
  { label: 'Find clinics', to: '/clinics' },
  { label: 'Find salons', to: '/salons' },
  { label: 'For shop owners', to: '/#for-shops' },
  { label: 'Pricing', to: '/#pricing' },
  { label: 'How it works', to: '/#how-it-works' },
];

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, status, logout } = useAuthStore();
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const isShopOwner = user?.roles.includes('SHOP_OWNER');
  const isStaff = user?.roles.includes('STAFF') && !isShopOwner;
  const isAdmin = user?.roles.includes('SUPER_ADMIN');

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="container flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <Logo />
            <nav className="hidden items-center gap-6 md:flex" aria-label="Main">
              {navLinks.map((link) =>
                link.to.startsWith('/#') ? (
                  <a
                    key={link.to}
                    href={link.to}
                    className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {link.label}
                  </a>
                ) : (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                ),
              )}
            </nav>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            {status === 'authenticated' && user ? (
              <>
                <CartLink />
                <NotificationBell />
                <Button asChild variant="ghost" size="sm">
                  <Link to="/orders">Orders</Link>
                </Button>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/bookings">Bookings</Link>
                </Button>
                {isAdmin ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/admin">Admin</Link>
                  </Button>
                ) : null}
                {isStaff ? (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/staff/deliveries">
                      <Store className="h-4 w-4" aria-hidden="true" />
                      Staff area
                    </Link>
                  </Button>
                ) : null}
                {isShopOwner ? (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/dashboard">
                      <Store className="h-4 w-4" aria-hidden="true" />
                      My dashboard
                    </Link>
                  </Button>
                ) : isStaff ? null : (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/account">My account</Link>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void logout();
                  }}
                >
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link to="/register">Start free setup</Link>
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border md:hidden"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen ? (
          <div className="border-t bg-background md:hidden">
            <nav className="container flex flex-col gap-1 py-4" aria-label="Mobile">
              {navLinks.map((link) =>
                link.to.startsWith('/#') ? (
                  <a
                    key={link.to}
                    href={link.to}
                    className="rounded-lg px-2 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted"
                    onClick={() => setMobileOpen(false)}
                  >
                    {link.label}
                  </a>
                ) : (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="rounded-lg px-2 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted"
                    onClick={() => setMobileOpen(false)}
                  >
                    {link.label}
                  </Link>
                ),
              )}
              <div className="mt-2 flex flex-col gap-2 border-t pt-3">
                {status === 'authenticated' && user ? (
                  <>
                    <Button asChild variant="outline">
                      <Link to="/cart">My cart</Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link to="/orders">My orders</Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link to="/bookings">My bookings</Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link to="/notifications">Alerts</Link>
                    </Button>
                    {isStaff ? (
                      <Button asChild variant="outline">
                        <Link to="/staff/deliveries">Staff area</Link>
                      </Button>
                    ) : null}
                    {isShopOwner ? (
                      <Button asChild variant="outline">
                        <Link to="/dashboard">My dashboard</Link>
                      </Button>
                    ) : null}
                    {isAdmin ? (
                      <Button asChild variant="outline">
                        <Link to="/admin">Admin console</Link>
                      </Button>
                    ) : null}
                    <Button asChild variant="ghost">
                      <Link to="/account">My account</Link>
                    </Button>
                    <Button variant="ghost" onClick={() => void logout()}>
                      Sign out
                    </Button>
                  </>
                ) : (
                  <>
                    <Button asChild variant="outline">
                      <Link to="/login">Sign in</Link>
                    </Button>
                    <Button asChild>
                      <Link to="/register">Start free setup</Link>
                    </Button>
                  </>
                )}
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t bg-muted/40">
        <div className="container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              The marketplace and online store builder for neighbourhood shops. Your storefront, your customers, your
              UPI payments.
            </p>
          </div>
          <FooterColumn
            title="For shops"
            links={[
              { label: 'Create your shop', to: '/register' },
              { label: 'Open a clinic profile', to: '/register-clinic' },
              { label: 'Open a salon profile', to: '/register-salon' },
              { label: 'Pricing', to: '/#pricing' },
              { label: 'Owner sign in', to: '/login' },
            ]}
          />
          <FooterColumn
            title="For customers"
            links={[
              { label: 'Browse shops', to: '/marketplace' },
              { label: 'Find clinics', to: '/clinics' },
              { label: 'Find salons', to: '/salons' },
              { label: 'Create an account', to: '/register' },
              { label: 'Sign in', to: '/login' },
              { label: 'Saved shops', to: '/favorites' },
              { label: 'My account', to: '/account' },
            ]}
          />
          <FooterColumn
            title="Platform"
            links={[
              { label: 'How it works', to: '/#how-it-works' },
              { label: 'Why no commission', to: '/#for-shops' },
              { label: 'Contact us', to: '/contact' },
              { label: 'Terms of Service', to: '/terms' },
              { label: 'Privacy Policy', to: '/privacy' },
              { label: 'Refund Policy', to: '/refund-policy' },
            ]}
          />
        </div>
        <div className="border-t">
          <div className="container flex flex-col items-start justify-between gap-2 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} DukaanHub. Built for local shops in India.</p>
            <p className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-success" aria-hidden="true" />
              Marketplace and shop data stay in PostgreSQL
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterColumn({ title, links }: { title: string; links: Array<{ label: string; to: string }> }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-3 space-y-2">
        {links.map((link) => (
          <li key={link.label}>
            {link.to.startsWith('/#') ? (
              <a href={link.to} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                {link.label}
              </a>
            ) : (
              <Link to={link.to} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                {link.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PublicNavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn('text-sm font-medium transition-colors', isActive ? 'text-foreground' : 'text-muted-foreground')
      }
    >
      {children}
    </NavLink>
  );
}

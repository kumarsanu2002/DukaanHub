import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Logo } from '@/components/logo';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="grid min-h-[calc(100dvh-4rem)] lg:grid-cols-[1.05fr_0.95fr]">
      <div className="relative hidden overflow-hidden bg-primary p-10 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 opacity-[0.12] grid-hairline" aria-hidden="true" />
        <div className="relative">
          <Link to="/" className="inline-flex items-center gap-2.5 text-primary-foreground">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-foreground/15">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
                <path d="M6 9h12l-1 10H7L6 9Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                <path d="M9 9V7a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </span>
            <span className="text-base font-semibold">DukaanHub</span>
          </Link>
          <h2 className="mt-16 max-w-md text-3xl font-semibold leading-tight tracking-tight text-balance">
            A storefront that works as hard as you do.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-primary-foreground/80">
            Your shop, your link, your customers. Orders and payments stay between you and your buyer.
          </p>
        </div>

        <ul className="relative space-y-3 text-sm">
          {[
            'No commission on customer orders',
            'Direct UPI payments to your shop',
            'Orders, stock and delivery in one place',
            'Installable on your phone as an app',
          ].map((item) => (
            <li key={item} className="flex items-center gap-2.5 text-primary-foreground/90">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-foreground/15">
                <Check className="h-3 w-3" aria-hidden="true" />
              </span>
              {item}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-sm text-muted-foreground">{footer}</div>
        </div>
      </div>
    </div>
  );
}

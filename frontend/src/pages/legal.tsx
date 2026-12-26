import type { ReactNode } from 'react';
import { Mail, ShieldCheck } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { usePageMeta } from '@/lib/seo';

export const SUPPORT_EMAIL = 'support@dukaanhub.com';

function LegalPage({
  title,
  path,
  updated = '20 December 2026',
  children,
}: {
  title: string;
  path: string;
  updated?: string;
  children: ReactNode;
}) {
  usePageMeta({ title: `${title} | DukaanHub`, description: `${title} for the DukaanHub marketplace and shop platform.`, path });
  return (
    <div className="container max-w-3xl py-10 sm:py-14">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">DukaanHub</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Last updated: {updated}</p>
      <Card className="mt-6">
        <CardContent className="prose-sm max-w-none space-y-5 pt-6 text-sm leading-relaxed text-muted-foreground [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-foreground">
          {children}
        </CardContent>
      </Card>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalPage title="Terms of Service" path="/terms">
      <p>By creating an account or using DukaanHub, you agree to these terms. DukaanHub is a marketplace and shop-page platform for local shops and clinics in India.</p>
      <h2>Using the platform</h2>
      <ul>
        <li>Give true details for your account, shop and clinic.</li>
        <li>Keep your password private. You are responsible for actions in your account.</li>
        <li>Do not post illegal items, misleading claims or harmful content.</li>
        <li>Shops and clinics need platform approval before customers can see them.</li>
      </ul>
      <h2>Orders and payments</h2>
      <ul>
        <li>Each shop is the seller. The shop sets prices, stock, delivery and pickup rules.</li>
        <li>Buyers pay the shop directly by UPI. DukaanHub does not hold order money and takes no commission on sales.</li>
        <li>Payment proofs are checked by the shop. Disputes about an order are between the buyer and the shop; DukaanHub may help with records.</li>
      </ul>
      <h2>Shop and clinic plans</h2>
      <ul>
        <li>Shop and clinic owners pay a subscription plan (Monthly or Yearly) through Razorpay.</li>
        <li>Plan limits and periods are shown on the plan page. An expired plan hides the shop from customers but does not delete data.</li>
        <li>We may suspend accounts or shops that break these terms or the law.</li>
      </ul>
      <h2>Liability</h2>
      <p>DukaanHub works to keep the platform available and correct, but is not liable for a shop&apos;s goods, services, medical advice or payment disputes. Use of the platform is at your own risk.</p>
      <p>Questions: <a className="text-primary hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </LegalPage>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" path="/privacy">
      <p>This policy explains what DukaanHub collects and why.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account details: name, email, phone, password hash and roles.</li>
        <li>Shop and clinic details, products, orders, bookings, reviews and saved addresses you add.</li>
        <li>Payment records for plan payments from Razorpay. Card and UPI details are handled by Razorpay, not stored by us.</li>
        <li>Basic device and log data such as IP address and browser type for security.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To run your account, show shops, process orders and bookings, and send service messages.</li>
        <li>To keep the platform safe, prevent misuse and meet legal duties.</li>
        <li>We do not sell personal data.</li>
      </ul>
      <h2>Who sees it</h2>
      <ul>
        <li>A shop or clinic sees the order or booking details it needs to serve you.</li>
        <li>Public shop pages show shop details, products and published reviews.</li>
        <li>Service providers such as our hosting, payment and email partners process data only to provide their service.</li>
      </ul>
      <h2>Your choices</h2>
      <p>You can edit your profile, saved addresses and shop details in your account. For data access or deletion requests, write to <a className="text-primary hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </LegalPage>
  );
}

export function RefundPolicyPage() {
  return (
    <LegalPage title="Refund Policy" path="/refund-policy">
      <p>This policy covers subscription plan payments to DukaanHub and order payments made to shops.</p>
      <h2>Subscription plans</h2>
      <ul>
        <li>Plan payments are for the Monthly or Yearly period shown at checkout.</li>
        <li>If you were charged but the plan did not start, contact us within 7 days for a full refund or a plan fix.</li>
        <li>Part-used periods are not refunded unless the law requires it. You can stop renewing at any time; the plan runs to the paid end date.</li>
        <li>Plan payments that were approved by mistake can be refunded through the original Razorpay payment method.</li>
      </ul>
      <h2>Shop orders</h2>
      <ul>
        <li>Order payments go directly to the shop by UPI. Refunds, replacements and cancellations are handled by the shop.</li>
        <li>A buyer can cancel an order in the app before the shop accepts it. After that, contact the shop.</li>
        <li>If a shop does not resolve a problem, contact us with the order number and payment proof. We may share records and limit the shop&apos;s account.</li>
      </ul>
      <h2>Clinic appointments</h2>
      <p>Clinic fees are paid at the clinic unless the clinic says otherwise. Cancellation and refund rules for a booking are set by the clinic.</p>
      <h2>How to ask</h2>
      <p>Email <a className="text-primary hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> with your order or payment reference. We reply within 3 working days.</p>
    </LegalPage>
  );
}

export function ContactPage() {
  return (
    <LegalPage title="Contact Us" path="/contact">
      <p>We are here to help buyers, shop owners and clinics.</p>
      <div className="not-prose grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Mail className="h-4 w-4 text-primary" aria-hidden="true" /> Support
          </p>
          <p className="mt-1 text-sm">
            <a className="text-primary hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Monday to Saturday, 10:00 to 18:00 IST. We reply within 3 working days.</p>
        </div>
        <div className="rounded-xl border p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> Grievance Officer
          </p>
          <p className="mt-1 text-sm">Grievance Officer, DukaanHub</p>
          <p className="text-sm">
            <a className="text-primary hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">We acknowledge complaints within 48 hours and resolve them within 30 days.</p>
        </div>
      </div>
      <h2>Common questions</h2>
      <ul>
        <li>Forgot your password? Use the &quot;Forgot password?&quot; link on the sign-in page.</li>
        <li>Order or payment problem? Keep the order number ready and contact the shop first.</li>
        <li>Shop plan or billing? Open the plan page in your dashboard, or email us.</li>
      </ul>
    </LegalPage>
  );
}

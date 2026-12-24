-- Each plan now has one fixed billing cycle (monthly or yearly).
ALTER TABLE "SubscriptionPlan" ADD COLUMN "billingCycle" "PlanInterval" NOT NULL DEFAULT 'MONTHLY';

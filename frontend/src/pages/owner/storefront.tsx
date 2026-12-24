import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ExternalLink,
  Eye,
  ImageIcon,
  Link2,
  Palette,
  Rocket,
  RotateCcw,
  Save,
  Type,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { ImageUploader } from '@/components/image-uploader';
import { StorefrontPreview } from '@/components/storefront-preview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { STOREFRONT_ACCENTS, defaultStorefrontTheme } from '@/lib/storefront';
import { cn } from '@/lib/utils';
import type { OwnerStorefront, StorefrontTheme } from '@/types/api';

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  SUSPENDED: 'secondary',
};

export function OwnerStorefrontPage() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<StorefrontTheme>(defaultStorefrontTheme);

  const query = useQuery({
    queryKey: ['owner-storefront'],
    queryFn: () => api.get<OwnerStorefront>('/owner/storefront'),
  });

  useEffect(() => {
    if (query.data) setDraft(query.data.theme);
  }, [query.data]);

  const save = useMutation({
    mutationFn: (theme: StorefrontTheme) => api.put<OwnerStorefront>('/owner/storefront', theme),
    onSuccess: (data) => {
      queryClient.setQueryData(['owner-storefront'], data);
      toast.success('Draft saved. Publish it when you are ready.');
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'The storefront draft could not be saved'),
  });

  const publish = useMutation({
    mutationFn: async (theme: StorefrontTheme) => {
      await api.put('/owner/storefront', theme);
      return api.post<OwnerStorefront>('/owner/storefront/publish');
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['owner-storefront'], data);
      void queryClient.invalidateQueries({ queryKey: ['storefront'] });
      void queryClient.invalidateQueries({ queryKey: ['marketplace-shops'] });
      toast.success('Your storefront is live');
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'The storefront could not be published'),
  });

  const patch = (next: Partial<StorefrontTheme>) => setDraft((current) => ({ ...current, ...next }));

  if (query.isError) {
    return (
      <>
        <PageHeading title="Storefront" />
        <ErrorState message="The storefront settings could not be loaded." onRetry={() => void query.refetch()} />
      </>
    );
  }

  if (query.isLoading || !query.data) {
    return (
      <>
        <PageHeading eyebrow="Storefront" title="Customize your storefront" />
        <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="h-[540px] animate-pulse rounded-xl border bg-muted/50" aria-hidden="true" />
          <div className="h-[420px] animate-pulse rounded-xl border bg-muted/50" aria-hidden="true" />
        </div>
      </>
    );
  }

  const data = query.data;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.theme) || data.hasUnpublishedChanges;
  const busy = save.isPending || publish.isPending;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${data.publicUrl}`);
      toast.success('Store link copied');
    } catch {
      toast.error('Could not copy the link. Copy it from the address bar instead.');
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="Storefront"
        title="Customize your storefront"
        description="Pick a look, write your welcome text and publish. Customers only see published versions."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to={data.publicUrl} target="_blank" rel="noreferrer">
                <Eye className="h-4 w-4" aria-hidden="true" />
                View store
              </Link>
            </Button>
            <Button onClick={() => publish.mutate(draft)} isLoading={publish.isPending} disabled={busy}>
              <Rocket className="h-4 w-4" aria-hidden="true" />
              Publish
            </Button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={statusVariant[data.shop.status] ?? 'secondary'}>{data.shop.status}</Badge>
        {data.isPublished ? (
          <Badge variant="success">Live · revision {data.revision}</Badge>
        ) : (
          <Badge variant="secondary">Not published yet</Badge>
        )}
        {data.hasUnpublishedChanges ? <Badge variant="warning">Unpublished changes</Badge> : null}
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <Link2 className="h-3 w-3" aria-hidden="true" />
          {data.publicUrl}
        </button>
      </div>

      {data.shop.status !== 'APPROVED' ? (
        <div className="mb-5 rounded-xl border border-warning/30 bg-warning/[0.06] p-4 text-sm">
          <p className="font-medium">Your storefront is hidden until the shop is approved.</p>
          <p className="mt-0.5 text-muted-foreground">
            You can prepare and publish the design now. Customers see it as soon as an admin approves the shop.
          </p>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-primary" aria-hidden="true" />
                Colour and type
              </CardTitle>
              <CardDescription>Accent colour, font and product layout for your store.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Accent colour</Label>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(STOREFRONT_ACCENTS) as Array<keyof typeof STOREFRONT_ACCENTS>).map((key) => {
                    const accent = STOREFRONT_ACCENTS[key];
                    const active = draft.accent === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => patch({ accent: key })}
                        aria-pressed={active}
                        className={cn(
                          'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                          active ? 'border-foreground/30 bg-muted' : 'hover:bg-muted/70',
                        )}
                      >
                        <span
                          className="flex h-4 w-4 items-center justify-center rounded-full"
                          style={{ backgroundColor: accent.color }}
                        >
                          {active ? <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" /> : null}
                        </span>
                        {accent.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    <Type className="h-3.5 w-3.5" aria-hidden="true" />
                    Font
                  </Label>
                  <div className="inline-flex w-full rounded-lg border bg-card p-1" role="group" aria-label="Font">
                    {([
                      ['sans', 'Clean'],
                      ['serif', 'Classic'],
                      ['rounded', 'Friendly'],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => patch({ font: value })}
                        aria-pressed={draft.font === value}
                        className={cn(
                          'flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                          draft.font === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Layout</Label>
                  <div className="inline-flex w-full rounded-lg border bg-card p-1" role="group" aria-label="Layout">
                    {([
                      ['grid', 'Grid'],
                      ['showcase', 'Showcase'],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => patch({ layout: value })}
                        aria-pressed={draft.layout === value}
                        className={cn(
                          'flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                          draft.layout === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {draft.layout === 'grid' ? (
                <div className="space-y-2">
                  <Label>Products per row</Label>
                  <div className="inline-flex rounded-lg border bg-card p-1" role="group" aria-label="Products per row">
                    {([2, 3, 4] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => patch({ productColumns: value })}
                        aria-pressed={draft.productColumns === value}
                        className={cn(
                          'rounded-md px-4 py-1.5 text-xs font-medium transition-colors',
                          draft.productColumns === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                Hero and announcement
              </CardTitle>
              <CardDescription>Your welcome message at the top of the store.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="announcement">Announcement bar (optional)</Label>
                <Input
                  id="announcement"
                  value={draft.announcement ?? ''}
                  maxLength={120}
                  placeholder="Free delivery on orders above ₹499 this week"
                  onChange={(event) => patch({ announcement: event.target.value || null })}
                />
                <p className="text-[11px] text-muted-foreground">Up to 120 characters.</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="hero-heading">Hero heading</Label>
                <Input
                  id="hero-heading"
                  value={draft.hero.heading ?? ''}
                  maxLength={80}
                  placeholder={data.shop.name}
                  onChange={(event) =>
                    patch({ hero: { ...draft.hero, heading: event.target.value || null } })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="hero-subheading">Hero subheading</Label>
                <textarea
                  id="hero-subheading"
                  rows={2}
                  maxLength={160}
                  value={draft.hero.subheading ?? ''}
                  placeholder="Ethnic and western wear for the whole family."
                  className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  onChange={(event) =>
                    patch({ hero: { ...draft.hero, subheading: event.target.value || null } })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label>Hero background</Label>
                <div className="inline-flex rounded-lg border bg-card p-1" role="group" aria-label="Hero background">
                  {([
                    ['gradient', 'Gradient'],
                    ['plain', 'Soft colour'],
                    ['image', 'Image'],
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => patch({ hero: { ...draft.hero, style: value } })}
                      aria-pressed={draft.hero.style === value}
                      className={cn(
                        'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                        draft.hero.style === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {draft.hero.style === 'image' ? (
                <div className="space-y-2">
                  <Label>Hero image</Label>
                  <ImageUploader
                    value={draft.hero.imageUrl ? [draft.hero.imageUrl] : []}
                    onChange={(next) => patch({ hero: { ...draft.hero, imageUrl: next[0] ?? null } })}
                    label="Upload a wide image"
                    hint="Use a bright photo at least 1200 px wide. JPEG, PNG or WebP."
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sections</CardTitle>
              <CardDescription>Choose what customers see on the storefront.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {([
                ['showFeatured', 'Featured products', 'A short row of products you mark as featured.'],
                ['showCategories', 'Category filter', 'Let customers browse by your product categories.'],
                ['showAbout', 'About and contact', 'Address, phone, email, opening hours and UPI ID.'],
              ] as const).map(([key, label, hint]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={draft[key]}
                    onChange={(event) => patch({ [key]: event.target.checked } as Partial<StorefrontTheme>)}
                    className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                  />
                  <span>
                    <span className="block font-medium">{label}</span>
                    <span className="block text-xs text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between gap-2 text-sm">
                Live preview
                <Badge variant={data.isPublished ? 'success' : 'outline'}>
                  {data.isPublished ? `Live revision ${data.revision}` : 'Not yet published'}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <StorefrontPreview
                theme={draft}
                shopName={data.shop.name}
                logoUrl={data.shop.logoUrl}
                city={data.shop.city}
              />
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                This preview uses the same colours, type and layout as your public storefront. Sample products are
                placeholders.
              </p>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <Button onClick={() => save.mutate(draft)} isLoading={save.isPending} disabled={busy}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save draft
            </Button>
            <Button
              variant="outline"
              onClick={() => publish.mutate(draft)}
              isLoading={publish.isPending}
              disabled={busy}
            >
              <Rocket className="h-4 w-4" aria-hidden="true" />
              {data.isPublished ? 'Publish changes' : 'Publish storefront'}
            </Button>
            {data.liveTheme ? (
              <Button variant="ghost" size="sm" onClick={() => data.liveTheme && setDraft(data.liveTheme)} disabled={busy}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Discard changes and use live version
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDraft(defaultStorefrontTheme)}
                disabled={busy}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset to defaults
              </Button>
            )}
            <Button variant="ghost" size="sm" asChild>
              <Link to={data.publicUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open public storefront
              </Link>
            </Button>
            {dirty ? (
              <p className="px-1 text-[11px] text-muted-foreground">
                You have changes that are not published yet.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';

type Coupon = {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minOrderAmount: number | null;
  maxUses: number | null;
  usedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
};

export function OwnerCouponsPage() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [type, setType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [value, setValue] = useState('');
  const [minOrder, setMinOrder] = useState('');
  const [maxUses, setMaxUses] = useState('');

  const query = useQuery({ queryKey: ['owner-coupons'], queryFn: () => api.get<Coupon[]>('/owner/coupons') });

  const create = useMutation({
    mutationFn: () =>
      api.post<Coupon>('/owner/coupons', {
        code: code.trim(),
        type,
        value: Number(value),
        minOrderAmount: minOrder ? Number(minOrder) : null,
        maxUses: maxUses ? Number(maxUses) : null,
      }),
    onSuccess: () => {
      toast.success('Coupon created');
      setCode('');
      setValue('');
      setMinOrder('');
      setMaxUses('');
      void queryClient.invalidateQueries({ queryKey: ['owner-coupons'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not create the coupon'),
  });

  const toggle = useMutation({
    mutationFn: (coupon: Coupon) => api.patch(`/owner/coupons/${coupon.id}`, { isActive: !coupon.isActive }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['owner-coupons'] }),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not update the coupon'),
  });

  const remove = useMutation({
    mutationFn: (couponId: string) => api.delete(`/owner/coupons/${couponId}`),
    onSuccess: () => {
      toast.success('Coupon switched off');
      void queryClient.invalidateQueries({ queryKey: ['owner-coupons'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not remove the coupon'),
  });

  const submit = () => {
    if (code.trim().length < 3) return toast.error('Use at least 3 characters for the code');
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Enter a discount value');
    if (type === 'PERCENT' && amount > 100) return toast.error('A percentage discount cannot be more than 100');
    create.mutate();
  };

  const coupons = query.data ?? [];

  return (
    <>
      <PageHeading
        eyebrow="Shop dashboard"
        title="Coupons"
        description="Give buyers a code to get money off. Buyers enter the code at checkout."
      />

      <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-primary" aria-hidden="true" /> New coupon
            </CardTitle>
            <CardDescription>Codes are not case sensitive.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="coupon-code">Code</Label>
              <Input id="coupon-code" placeholder="WELCOME10" value={code} maxLength={24} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="coupon-type">Type</Label>
                <select id="coupon-type" className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm" value={type} onChange={(e) => setType(e.target.value as 'PERCENT' | 'FIXED')}>
                  <option value="PERCENT">Percent off</option>
                  <option value="FIXED">Rupees off</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="coupon-value">{type === 'PERCENT' ? 'Percent (%)' : 'Amount (₹)'}</Label>
                <Input id="coupon-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="coupon-min">Min order (₹)</Label>
                <Input id="coupon-min" inputMode="decimal" placeholder="Optional" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="coupon-uses">Total uses</Label>
                <Input id="coupon-uses" inputMode="numeric" placeholder="Unlimited" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
              </div>
            </div>
            <Button className="w-full" isLoading={create.isPending} onClick={submit}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Create coupon
            </Button>
          </CardContent>
        </Card>

        <div>
          {query.isError ? (
            <ErrorState message="Coupons could not be loaded." onRetry={() => void query.refetch()} />
          ) : query.isLoading ? (
            <div className="h-52 animate-pulse rounded-xl border bg-muted/40" aria-hidden="true" />
          ) : coupons.length === 0 ? (
            <Card>
              <CardContent className="pt-6 text-sm text-muted-foreground">No coupons yet. Create your first code on the left.</CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {coupons.map((coupon) => (
                <Card key={coupon.id}>
                  <CardContent className="flex flex-wrap items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-semibold">
                        {coupon.code}
                        <Badge variant={coupon.isActive ? 'success' : 'secondary'}>{coupon.isActive ? 'Active' : 'Off'}</Badge>
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {coupon.type === 'PERCENT' ? `${coupon.value}% off` : `${formatMoney(coupon.value)} off`}
                        {coupon.minOrderAmount ? ` · min order ${formatMoney(coupon.minOrderAmount)}` : ''} · used {coupon.usedCount}
                        {coupon.maxUses ? ` of ${coupon.maxUses}` : ''}
                        {coupon.endsAt ? ` · ends ${formatDate(coupon.endsAt)}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => toggle.mutate(coupon)}>
                        {coupon.isActive ? 'Switch off' : 'Switch on'}
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Remove ${coupon.code}`} onClick={() => remove.mutate(coupon.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

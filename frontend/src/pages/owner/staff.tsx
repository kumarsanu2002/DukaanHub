import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MailPlus, ShieldAlert, UserMinus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import type { StaffMember, StaffRole } from '@/types/api';
import { useState } from 'react';

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  role: z.enum(['MANAGER', 'ORDER_MANAGER', 'DELIVERY']),
});

type FormValues = z.infer<typeof schema>;

const roleLabel: Record<StaffRole, string> = {
  MANAGER: 'Manager',
  ORDER_MANAGER: 'Order manager',
  DELIVERY: 'Delivery rider',
};

const roleHelp: Record<StaffRole, string> = {
  MANAGER: 'Orders, payments and deliveries.',
  ORDER_MANAGER: 'Orders and payment checks only.',
  DELIVERY: 'Only the deliveries assigned to them.',
};

export function OwnerStaffPage() {
  const queryClient = useQueryClient();
  const [toRemove, setToRemove] = useState<StaffMember | null>(null);

  const query = useQuery({
    queryKey: ['owner-staff'],
    queryFn: () => api.get<{ items: StaffMember[]; staffLimit: number | null; planActive: boolean }>('/owner/staff'),
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', role: 'ORDER_MANAGER' },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['owner-staff'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const invite = useMutation({
    mutationFn: (values: FormValues) => api.post<StaffMember>('/owner/staff', values),
    onSuccess: (member) => {
      reset({ email: '', role: 'ORDER_MANAGER' });
      refresh();
      toast.success(`Invite sent to ${member.user.email}`);
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The invite could not be sent'),
  });

  const changeRole = useMutation({
    mutationFn: ({ staffId, role }: { staffId: string; role: StaffRole }) =>
      api.patch<StaffMember>(`/owner/staff/${staffId}`, { role }),
    onSuccess: () => {
      refresh();
      toast.success('Role updated');
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The role could not be changed'),
  });

  const deactivate = useMutation({
    mutationFn: (staffId: string) => api.delete<void>(`/owner/staff/${staffId}`),
    onSuccess: () => {
      setToRemove(null);
      refresh();
      toast.success('Staff access removed');
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Access could not be removed'),
  });

  const members = query.data?.items ?? [];
  const limit = query.data?.staffLimit ?? null;
  const planActive = query.data?.planActive ?? true;
  const selectedRole = watch('role');

  return (
    <>
      <PageHeading
        eyebrow="Team"
        title="Staff accounts"
        description="Let trusted people help with orders or deliveries. Each person accepts the invite first."
      />

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MailPlus className="h-4 w-4 text-primary" aria-hidden="true" />
              Invite a person
            </CardTitle>
            <CardDescription>They need a DukaanHub account with this email.</CardDescription>
          </CardHeader>
          <CardContent>
            {!planActive ? (
              <div className="space-y-3 text-sm">
                <p className="font-medium">Choose a plan to invite staff</p>
                <p className="text-muted-foreground">
                  Staff invites need an active subscription plan. Your current team stays as it is.
                </p>
                <Button asChild className="w-full">
                  <Link to="/dashboard/subscription">Choose a plan</Link>
                </Button>
              </div>
            ) : (
            <form onSubmit={handleSubmit((values) => invite.mutate(values))} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="staff-email">Email address</Label>
                <Input
                  id="staff-email"
                  type="email"
                  placeholder="name@example.com"
                  aria-invalid={Boolean(errors.email)}
                  {...register('email')}
                />
                <FieldError message={errors.email?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="staff-role">Role</Label>
                <select
                  id="staff-role"
                  className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  {...register('role')}
                >
                  {(Object.keys(roleLabel) as StaffRole[]).map((role) => (
                    <option key={role} value={role}>
                      {roleLabel[role]}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">{roleHelp[selectedRole]}</p>
              </div>
              <Button type="submit" className="w-full" isLoading={isSubmitting || invite.isPending}>
                Send invite
              </Button>
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {limit !== null
                  ? `${members.length} of ${limit} staff accounts on your plan.`
                  : `${members.length} staff account${members.length === 1 ? '' : 's'}.`}
              </p>
            </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" aria-hidden="true" />
              Your team
            </CardTitle>
            <CardDescription>You can change a role or pause access at any time.</CardDescription>
          </CardHeader>
          <CardContent>
            {query.isError ? (
              <ErrorState message="Your staff list could not be loaded." onRetry={() => void query.refetch()} />
            ) : query.isLoading ? (
              <div className="space-y-2" aria-hidden="true">
                {Array.from({ length: 2 }).map((_, index) => (
                  <div key={index} className="h-16 animate-pulse rounded-lg bg-muted/60" />
                ))}
              </div>
            ) : members.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No staff yet"
                description="Invite a person to help with orders or deliveries."
              />
            ) : (
              <div className="divide-y">
                {members.map((member) => (
                  <div key={member.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{member.user.fullName}</p>
                        <p className="text-xs text-muted-foreground">{member.user.email}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Invited {formatDate(member.invitedAt)}
                          {member.acceptedAt ? ` · joined ${formatDate(member.acceptedAt)}` : ' · waiting to accept'}
                        </p>
                      </div>
                      <Badge
                        variant={
                          member.status === 'ACTIVE' ? 'success' : member.status === 'INVITED' ? 'warning' : 'secondary'
                        }
                      >
                        {member.status === 'ACTIVE' ? 'Active' : member.status === 'INVITED' ? 'Invited' : 'Paused'}
                      </Badge>
                    </div>

                    {member.status !== 'INACTIVE' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={member.role}
                          onChange={(event) =>
                            changeRole.mutate({ staffId: member.id, role: event.target.value as StaffRole })
                          }
                          className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm"
                          aria-label={`Role for ${member.user.fullName}`}
                        >
                          {(Object.keys(roleLabel) as StaffRole[]).map((role) => (
                            <option key={role} value={role}>
                              {roleLabel[role]}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10"
                          onClick={() => setToRemove(member)}
                        >
                          <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                          Remove access
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(toRemove)}
        title="Remove this staff member?"
        description={
          toRemove
            ? `${toRemove.user.fullName} loses access to your shop. Deliveries assigned to them stay in your list.`
            : undefined
        }
        confirmLabel="Remove access"
        destructive
        busy={deactivate.isPending}
        onCancel={() => setToRemove(null)}
        onConfirm={() => {
          if (toRemove) deactivate.mutate(toRemove.id);
        }}
      />
    </>
  );
}

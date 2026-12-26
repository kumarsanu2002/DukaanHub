import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Star } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate } from '@/lib/utils';

type OwnerReview = {
  id: string;
  rating: number;
  comment: string | null;
  ownerReply: string | null;
  ownerReplyAt: string | null;
  createdAt: string;
  customerName: string;
  orderNumber?: string;
};

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, index) => (
        <Star key={index} className={index < rating ? 'h-3.5 w-3.5 fill-warning text-warning' : 'h-3.5 w-3.5 text-muted-foreground/40'} aria-hidden="true" />
      ))}
    </span>
  );
}

export function OwnerReviewsPage() {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const query = useQuery({ queryKey: ['owner-reviews'], queryFn: () => api.get<OwnerReview[]>('/owner/reviews') });

  const reply = useMutation({
    mutationFn: (input: { id: string; reply: string | null }) => api.patch(`/owner/reviews/${input.id}/reply`, { reply: input.reply }),
    onSuccess: () => {
      toast.success('Reply saved');
      void queryClient.invalidateQueries({ queryKey: ['owner-reviews'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not save the reply'),
  });

  const reviews = query.data ?? [];

  return (
    <>
      <PageHeading
        eyebrow="Shop dashboard"
        title="Reviews"
        description="Reviews come from buyers with a delivered and paid order. Your reply appears under the review."
      />
      {query.isError ? (
        <ErrorState message="Reviews could not be loaded." onRetry={() => void query.refetch()} />
      ) : query.isLoading ? (
        <div className="h-52 animate-pulse rounded-xl border bg-muted/40" aria-hidden="true" />
      ) : reviews.length === 0 ? (
        <Card>
          <CardContent className="flex items-start gap-3 pt-6 text-sm text-muted-foreground">
            <MessageSquare className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            No reviews yet. Buyers can review after a delivered and paid order.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {reviews.map((review) => {
            const draft = drafts[review.id] ?? review.ownerReply ?? '';
            return (
              <Card key={review.id}>
                <CardContent className="space-y-3 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">{review.customerName}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(review.createdAt)}
                        {review.orderNumber ? ` · ${review.orderNumber}` : ''}
                      </p>
                    </div>
                    <Stars rating={review.rating} />
                  </div>
                  {review.comment ? <p className="text-sm text-muted-foreground">{review.comment}</p> : null}
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      maxLength={500}
                      placeholder="Write a public reply to this review."
                      className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      value={draft}
                      onChange={(e) => setDrafts((current) => ({ ...current, [review.id]: e.target.value }))}
                    />
                    <div className="flex gap-2">
                      <Button size="sm" isLoading={reply.isPending && reply.variables?.id === review.id} onClick={() => reply.mutate({ id: review.id, reply: draft.trim() || null })}>
                        {review.ownerReply ? 'Update reply' : 'Send reply'}
                      </Button>
                      {review.ownerReply ? (
                        <Button size="sm" variant="ghost" onClick={() => { setDrafts((current) => ({ ...current, [review.id]: '' })); reply.mutate({ id: review.id, reply: null }); }}>
                          Remove reply
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

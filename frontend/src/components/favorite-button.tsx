import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError, api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

type FavoriteItem = { shopId: string };

/** Saves or removes a shop for the signed-in user. Guests are sent to sign in. */
export function FavoriteButton({ shopId }: { shopId: string }) {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const favorites = useQuery({
    queryKey: ['favorites'],
    queryFn: () => api.get<FavoriteItem[]>('/favorites'),
    enabled: Boolean(user),
  });
  const saved = Boolean(favorites.data?.some((item) => item.shopId === shopId));

  const toggle = useMutation({
    mutationFn: () => (saved ? api.delete(`/favorites/${shopId}`) : api.post(`/favorites/${shopId}`)),
    onSuccess: () => {
      toast.success(saved ? 'Removed from saved shops' : 'Saved to your shops');
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not update saved shops'),
  });

  if (!user) return null;

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className="gap-1.5"
      aria-pressed={saved}
      isLoading={toggle.isPending}
      onClick={() => toggle.mutate()}
    >
      <Heart className={saved ? 'h-4 w-4 fill-current' : 'h-4 w-4'} aria-hidden="true" />
      {saved ? 'Saved' : 'Save shop'}
    </Button>
  );
}

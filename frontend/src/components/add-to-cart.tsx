import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError, api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import type { Cart } from '@/types/api';

export function AddToCartButton({
  productId,
  productName,
  disabled,
  className,
}: {
  productId: string;
  productName: string;
  disabled?: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { status } = useAuthStore();

  const add = useMutation({
    mutationFn: () => api.post<Cart>('/cart/items', { productId, quantity: 1 }),
    onSuccess: (cart) => {
      queryClient.setQueryData(['cart'], cart);
      toast.success(`${productName} is in your cart`);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'The product could not be added to the cart');
    },
  });

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className={className}
      disabled={disabled}
      isLoading={add.isPending}
      onClick={() => {
        if (status !== 'authenticated') {
          navigate(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        add.mutate();
      }}
    >
      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
      {disabled ? 'Out of stock' : 'Add to cart'}
    </Button>
  );
}

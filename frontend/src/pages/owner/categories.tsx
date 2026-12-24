import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FolderTree, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import type { ProductCategoryItem } from '@/types/api';

export function OwnerCategoriesPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [toDelete, setToDelete] = useState<ProductCategoryItem | null>(null);

  const query = useQuery({
    queryKey: ['owner-product-categories'],
    queryFn: () => api.get<ProductCategoryItem[]>('/owner/categories'),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['owner-product-categories'] });
    void queryClient.invalidateQueries({ queryKey: ['owner-products'] });
  };

  const create = useMutation({
    mutationFn: (value: string) => api.post<ProductCategoryItem>('/owner/categories', { name: value }),
    onSuccess: () => {
      toast.success('Category added');
      setName('');
      invalidate();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The category could not be added'),
  });

  const rename = useMutation({
    mutationFn: (value: { id: string; name: string }) =>
      api.patch<ProductCategoryItem>(`/owner/categories/${value.id}`, { name: value.name }),
    onSuccess: () => {
      toast.success('Category renamed');
      setEditing(null);
      invalidate();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The category could not be updated'),
  });

  const toggleActive = useMutation({
    mutationFn: (category: ProductCategoryItem) =>
      api.patch<ProductCategoryItem>(`/owner/categories/${category.id}`, { isActive: !category.isActive }),
    onSuccess: () => invalidate(),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The category could not be updated'),
  });

  const remove = useMutation({
    mutationFn: (category: ProductCategoryItem) => api.delete<void>(`/owner/categories/${category.id}`),
    onSuccess: () => {
      toast.success('Category deleted');
      setToDelete(null);
      invalidate();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The category could not be deleted'),
  });

  const categories = query.data ?? [];

  return (
    <>
      <PageHeading
        eyebrow="Catalogue"
        title="Categories"
        description="Group products so customers can browse faster. Categories are private to your shop."
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-primary" aria-hidden="true" />
              New category
            </CardTitle>
            <CardDescription>Use short names like “Ethnic wear” or “Masalas”.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (name.trim().length < 2) {
                  toast.error('Use at least two characters');
                  return;
                }
                create.mutate(name.trim());
              }}
            >
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Category name"
                aria-label="Category name"
                maxLength={60}
              />
              <Button type="submit" className="w-full" isLoading={create.isPending}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add category
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your categories</CardTitle>
            <CardDescription>Hidden categories stay attached to existing products.</CardDescription>
          </CardHeader>
          <CardContent>
            {query.isError ? (
              <ErrorState message="Categories could not be loaded." onRetry={() => void query.refetch()} />
            ) : query.isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="h-12 animate-pulse rounded-lg bg-muted/70" />
                ))}
              </div>
            ) : categories.length === 0 ? (
              <EmptyState
                icon={FolderTree}
                title="No categories yet"
                description="Add a category to group your products. Products can stay uncategorised too."
              />
            ) : (
              <ul className="divide-y">
                {categories.map((category) => (
                  <li key={category.id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0">
                    {editing?.id === category.id ? (
                      <div className="flex flex-1 items-center gap-2">
                        <Input
                          value={editing.name}
                          onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                          aria-label="Category name"
                          maxLength={60}
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Save category name"
                          isLoading={rename.isPending}
                          onClick={() => rename.mutate({ id: category.id, name: editing.name.trim() })}
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Cancel rename" onClick={() => setEditing(null)}>
                          <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-sm font-medium">
                            {category.name}
                            {!category.isActive ? <Badge variant="secondary">Hidden</Badge> : null}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {category.productCount} product{category.productCount === 1 ? '' : 's'}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => toggleActive.mutate(category)}
                          disabled={toggleActive.isPending}
                        >
                          {category.isActive ? 'Hide' : 'Show'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditing({ id: category.id, name: category.name })}
                          aria-label={`Rename ${category.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10"
                          onClick={() => setToDelete(category)}
                          aria-label={`Delete ${category.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete this category?"
        description={
          toDelete
            ? `${toDelete.name} will be removed. ${toDelete.productCount} product${toDelete.productCount === 1 ? '' : 's'} will become uncategorised.`
            : undefined
        }
        confirmLabel="Delete category"
        destructive
        busy={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) remove.mutate(toDelete);
        }}
      />
    </>
  );
}

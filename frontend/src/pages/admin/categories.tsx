import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FolderTree, Pencil, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import type { MarketplaceCategory } from '@/types/api';

export function AdminCategoriesPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', icon: '', description: '' });
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const query = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => api.get<MarketplaceCategory[]>('/admin/categories'),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
    void queryClient.invalidateQueries({ queryKey: ['marketplace-categories'] });
  };

  const create = useMutation({
    mutationFn: () =>
      api.post<MarketplaceCategory>('/admin/categories', {
        name: form.name.trim(),
        ...(form.icon.trim() ? { icon: form.icon.trim() } : {}),
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
      }),
    onSuccess: () => {
      toast.success('Marketplace category added');
      setForm({ name: '', icon: '', description: '' });
      invalidate();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The category could not be added'),
  });

  const update = useMutation({
    mutationFn: (input: { id: string; data: Partial<{ name: string; isActive: boolean }> }) =>
      api.patch<MarketplaceCategory>(`/admin/categories/${input.id}`, input.data),
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The category could not be updated'),
  });

  const categories = query.data ?? [];

  return (
    <>
      <PageHeading
        eyebrow="Admin console"
        title="Marketplace categories"
        description="This taxonomy is used by shop registration and, later, marketplace discovery."
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_1.7fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-primary" aria-hidden="true" />
              New category
            </CardTitle>
            <CardDescription>Shop owners pick from this list.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (form.name.trim().length < 2) {
                  toast.error('Use at least two characters for the name');
                  return;
                }
                create.mutate();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="category-name">Name</Label>
                <Input
                  id="category-name"
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  placeholder="Pet supplies"
                  maxLength={80}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-icon">Lucide icon name (optional)</Label>
                <Input
                  id="category-icon"
                  value={form.icon}
                  onChange={(event) => setForm((current) => ({ ...current, icon: event.target.value }))}
                  placeholder="paw-print"
                  maxLength={60}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-description">Description (optional)</Label>
                <Input
                  id="category-description"
                  value={form.description}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                  placeholder="Food, toys and daily care for pets"
                  maxLength={300}
                />
              </div>
              <Button type="submit" className="w-full" isLoading={create.isPending}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add category
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>All categories</CardTitle>
            <CardDescription>Inactive categories stay on existing shops but cannot be selected.</CardDescription>
          </CardHeader>
          <CardContent>
            {query.isError ? (
              <ErrorState message="Categories could not be loaded." onRetry={() => void query.refetch()} />
            ) : query.isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="h-12 animate-pulse rounded-lg bg-muted/70" />
                ))}
              </div>
            ) : categories.length === 0 ? (
              <EmptyState icon={FolderTree} title="No categories" description="Add the first marketplace category." />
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
                          maxLength={80}
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Save name"
                          isLoading={update.isPending}
                          onClick={() => update.mutate({ id: category.id, data: { name: editing.name.trim() } })}
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Cancel" onClick={() => setEditing(null)}>
                          <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-sm font-medium">
                            {category.name}
                            {category.isActive === false ? <Badge variant="secondary">Hidden</Badge> : null}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            /{category.slug}
                            {category.description ? ` · ${category.description}` : ''}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => update.mutate({ id: category.id, data: { isActive: category.isActive === false } })}
                          disabled={update.isPending}
                        >
                          {category.isActive === false ? 'Show' : 'Hide'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Rename ${category.name}`}
                          onClick={() => setEditing({ id: category.id, name: category.name })}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
    </>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { ImageUploader } from '@/components/image-uploader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import type { Product, ProductCategoryItem } from '@/types/api';

const numeric = (min: number, max: number, required = true, integer = false) =>
  z.string().trim().refine((value) => {
    if (!value && !required) return true;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return false;
    if (integer && !Number.isInteger(parsed)) return false;
    return parsed >= min && parsed <= max;
  }, 'Enter a valid number');

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a product name').max(140),
  categoryId: z.string().optional(),
  price: numeric(0.01, 10_000_000),
  compareAtPrice: numeric(0, 10_000_000, false),
  sku: z.string().trim().max(64).optional(),
  stockQuantity: numeric(0, 1_000_000, true, true),
  taxPercent: numeric(0, 28),
  description: z.string().trim().max(4000).optional(),
  isActive: z.boolean(),
  isFeatured: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

type VariantRow = { key: string; name: string; value: string; price: string; stockQuantity: string; sku: string };

const emptyVariant = (): VariantRow => ({
  key: crypto.randomUUID(),
  name: '',
  value: '',
  price: '',
  stockQuantity: '0',
  sku: '',
});

export function ProductFormPage() {
  const { productId } = useParams<{ productId: string }>();
  const isEdit = Boolean(productId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [images, setImages] = useState<string[]>([]);
  const [variants, setVariants] = useState<VariantRow[]>([]);

  const categoriesQuery = useQuery({
    queryKey: ['owner-product-categories'],
    queryFn: () => api.get<ProductCategoryItem[]>('/owner/categories'),
  });

  const productQuery = useQuery({
    queryKey: ['owner-product', productId],
    queryFn: () => api.get<Product>(`/owner/products/${productId}`),
    enabled: isEdit,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      categoryId: '',
      price: '',
      compareAtPrice: '',
      sku: '',
      stockQuantity: '0',
      taxPercent: '0',
      description: '',
      isActive: true,
      isFeatured: false,
    },
  });

  useEffect(() => {
    const product = productQuery.data;
    if (!product) return;
    reset({
      name: product.name,
      categoryId: product.category?.id ?? '',
      price: String(product.price),
      compareAtPrice: product.compareAtPrice !== null ? String(product.compareAtPrice) : '',
      sku: product.sku ?? '',
      stockQuantity: String(product.stockQuantity),
      taxPercent: String(product.taxPercent),
      description: product.description ?? '',
      isActive: product.isActive,
      isFeatured: product.isFeatured,
    });
    setImages(product.images.map((image) => image.url));
    setVariants(
      product.variants.map((variant) => ({
        key: variant.id,
        name: variant.name,
        value: variant.value,
        price: variant.price !== null ? String(variant.price) : '',
        stockQuantity: String(variant.stockQuantity),
        sku: variant.sku ?? '',
      })),
    );
  }, [productQuery.data, reset]);

  const onSubmit = async (values: FormValues) => {
    const cleanVariants = variants.filter((variant) => variant.name.trim() && variant.value.trim());
    const duplicate = cleanVariants.find(
      (variant, index) =>
        cleanVariants.findIndex(
          (other, otherIndex) =>
            otherIndex < index &&
            other.name.trim().toLowerCase() === variant.name.trim().toLowerCase() &&
            other.value.trim().toLowerCase() === variant.value.trim().toLowerCase(),
        ) !== -1,
    );
    if (duplicate) {
      toast.error(`The variant "${duplicate.name}: ${duplicate.value}" is repeated`);
      return;
    }

    const payload = {
      name: values.name,
      description: values.description || null,
      price: Number(values.price),
      compareAtPrice: values.compareAtPrice ? Number(values.compareAtPrice) : null,
      sku: values.sku || null,
      stockQuantity: Number(values.stockQuantity),
      taxPercent: Number(values.taxPercent),
      categoryId: values.categoryId || null,
      isActive: values.isActive,
      isFeatured: values.isFeatured,
      imageUrls: images,
      variants: cleanVariants.map((variant) => ({
        name: variant.name.trim(),
        value: variant.value.trim(),
        ...(variant.price ? { price: Number(variant.price) } : {}),
        stockQuantity: Number(variant.stockQuantity || 0),
        ...(variant.sku ? { sku: variant.sku.trim() } : {}),
      })),
    };

    try {
      if (isEdit) {
        await api.patch(`/owner/products/${productId}`, payload);
        toast.success('Product updated');
      } else {
        await api.post('/owner/products', payload);
        toast.success('Product added');
      }
      void queryClient.invalidateQueries({ queryKey: ['owner-products'] });
      void queryClient.invalidateQueries({ queryKey: ['owner-shop'] });
      navigate('/dashboard/products');
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'The product could not be saved');
    }
  };

  if (isEdit && productQuery.isError) {
    return (
      <>
        <PageHeading title="Edit product" />
        <ErrorState message="This product could not be loaded." onRetry={() => void productQuery.refetch()} />
      </>
    );
  }

  return (
    <>
      <PageHeading
        eyebrow="Catalogue"
        title={isEdit ? 'Edit product' : 'Add product'}
        description={isEdit ? 'Update price, stock and photos.' : 'Customers see this information on your storefront.'}
        actions={
          <Button asChild variant="outline">
            <Link to="/dashboard/products">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to products
            </Link>
          </Button>
        }
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle>Product details</CardTitle>
                <CardDescription>Use a clear name and a short description.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="name">Product name</Label>
                  <Input id="name" placeholder="Handloom cotton kurta" aria-invalid={Boolean(errors.name)} {...register('name')} />
                  <FieldError message={errors.name?.message} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="description">Description</Label>
                  <textarea
                    id="description"
                    rows={4}
                    className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                    placeholder="Material, size, care instructions, what makes it special."
                    {...register('description')}
                  />
                  <FieldError message={errors.description?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="categoryId">Category</Label>
                  <select
                    id="categoryId"
                    className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    {...register('categoryId')}
                  >
                    <option value="">No category</option>
                    {(categoriesQuery.data ?? []).map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  {categoriesQuery.data?.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      <Link to="/dashboard/categories" className="text-primary hover:underline">
                        Create a category
                      </Link>{' '}
                      to group products.
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sku">SKU</Label>
                  <Input id="sku" placeholder="KURTA-01" {...register('sku')} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Price and stock</CardTitle>
                <CardDescription>Prices are in Indian rupees.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="price">Selling price (₹)</Label>
                  <Input id="price" inputMode="decimal" aria-invalid={Boolean(errors.price)} {...register('price')} />
                  <FieldError message={errors.price?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="compareAtPrice">Compare at (₹)</Label>
                  <Input id="compareAtPrice" inputMode="decimal" aria-invalid={Boolean(errors.compareAtPrice)} {...register('compareAtPrice')} />
                  <FieldError message={errors.compareAtPrice?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="taxPercent">Tax (%)</Label>
                  <Input id="taxPercent" inputMode="decimal" aria-invalid={Boolean(errors.taxPercent)} {...register('taxPercent')} />
                  <FieldError message={errors.taxPercent?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="stockQuantity">Stock quantity</Label>
                  <Input id="stockQuantity" inputMode="numeric" aria-invalid={Boolean(errors.stockQuantity)} {...register('stockQuantity')} />
                  <FieldError message={errors.stockQuantity?.message} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Visibility</Label>
                  <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                    <label className="flex items-center gap-2.5 text-sm">
                      <input type="checkbox" className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]" {...register('isActive')} />
                      Show this product in my shop
                    </label>
                    <label className="flex items-center gap-2.5 text-sm">
                      <input type="checkbox" className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]" {...register('isFeatured')} />
                      Feature it at the top of the shop
                    </label>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Variants</CardTitle>
                <CardDescription>Optional sizes, colours or pack sizes.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {variants.length === 0 ? (
                  <p className="text-sm text-muted-foreground">This product has no variants.</p>
                ) : null}
                {variants.map((variant, index) => (
                  <div key={variant.key} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_90px_90px_1fr_auto]">
                    <div>
                      <Label className="mb-1 block text-xs">Name</Label>
                      <Input
                        value={variant.name}
                        placeholder="Size"
                        aria-label={`Variant ${index + 1} name`}
                        onChange={(event) =>
                          setVariants((current) =>
                            current.map((entry) => (entry.key === variant.key ? { ...entry, name: event.target.value } : entry)),
                          )
                        }
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">Value</Label>
                      <Input
                        value={variant.value}
                        placeholder="M"
                        aria-label={`Variant ${index + 1} value`}
                        onChange={(event) =>
                          setVariants((current) =>
                            current.map((entry) => (entry.key === variant.key ? { ...entry, value: event.target.value } : entry)),
                          )
                        }
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">Price (₹)</Label>
                      <Input
                        value={variant.price}
                        inputMode="decimal"
                        placeholder="Optional"
                        aria-label={`Variant ${index + 1} price`}
                        onChange={(event) =>
                          setVariants((current) =>
                            current.map((entry) => (entry.key === variant.key ? { ...entry, price: event.target.value } : entry)),
                          )
                        }
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">Stock</Label>
                      <Input
                        value={variant.stockQuantity}
                        inputMode="numeric"
                        aria-label={`Variant ${index + 1} stock`}
                        onChange={(event) =>
                          setVariants((current) =>
                            current.map((entry) =>
                              entry.key === variant.key ? { ...entry, stockQuantity: event.target.value } : entry,
                            ),
                          )
                        }
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">SKU</Label>
                      <Input
                        value={variant.sku}
                        placeholder="Optional"
                        aria-label={`Variant ${index + 1} SKU`}
                        onChange={(event) =>
                          setVariants((current) =>
                            current.map((entry) => (entry.key === variant.key ? { ...entry, sku: event.target.value } : entry)),
                          )
                        }
                      />
                    </div>
                    <div className="flex items-end">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10"
                        aria-label={`Remove variant ${index + 1}`}
                        onClick={() => setVariants((current) => current.filter((entry) => entry.key !== variant.key))}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVariants((current) => [...current, emptyVariant()])}
                  disabled={variants.length >= 20}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add variant
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle>Product photos</CardTitle>
                <CardDescription>Up to three images, 1 MB each. The first image is the cover.</CardDescription>
              </CardHeader>
              <CardContent>
                <ImageUploader value={images} onChange={setImages} max={3} label="Upload photos" />
              </CardContent>
            </Card>

            <div className="sticky bottom-4">
              <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {isEdit ? 'Save product' : 'Add product'}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </>
  );
}

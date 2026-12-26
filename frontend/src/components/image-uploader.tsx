import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/utils';

type UploadResponse = { url: string };

const MAX_IMAGE_BYTES = 1 * 1024 * 1024; // 1 MB

export function ImageUploader({
  value,
  onChange,
  max = 1,
  label = 'Upload image',
  hint = 'JPEG, PNG or WebP up to 1 MB',
  className,
  previewClassName,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  max?: number;
  label?: string;
  hint?: string;
  className?: string;
  previewClassName?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const selected = Array.from(files);
    if (value.length + selected.length > max) {
      toast.error(`You can add up to ${max} image${max === 1 ? '' : 's'}`);
      return;
    }

    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of selected) {
        if (file.size > MAX_IMAGE_BYTES) {
          toast.error(`${file.name} is larger than 1 MB`);
          continue;
        }
        const formData = new FormData();
        formData.append('file', file);
        const result = await api.upload<UploadResponse>('/owner/uploads', formData);
        uploaded.push(result.url);
      }
      if (uploaded.length > 0) onChange([...value, ...uploaded].slice(0, max));
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'The image could not be uploaded');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={cn('space-y-2.5', className)}>
      {value.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {value.map((url) => (
            <div key={url} className="group relative overflow-hidden rounded-lg border bg-muted">
              <img
                src={url}
                alt="Uploaded preview"
                className={cn('h-20 w-full object-cover', previewClassName)}
                loading="lazy"
              />
              <button
                type="button"
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-foreground/70 text-background transition-opacity hover:bg-destructive"
                aria-label="Remove image"
                onClick={() => onChange(value.filter((item) => item !== url))}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {value.length < max ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className={cn(
            'flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed bg-muted/30 px-4 py-5 text-center transition-colors hover:bg-muted/60',
            uploading && 'opacity-70',
          )}
        >
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : (
            <ImagePlus className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          )}
          <span className="text-sm font-medium">{uploading ? 'Uploading…' : label}</span>
          <span className="text-[11px] text-muted-foreground">{hint}</span>
        </button>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={max > 1}
        className="hidden"
        onChange={(event) => void handleFiles(event.target.files)}
      />
    </div>
  );
}

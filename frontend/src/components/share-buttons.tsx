import { Facebook, Instagram, MessageCircle, Twitter } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { copyText } from '@/lib/share';

/** Social share links for one public URL. Instagram has no share URL, so it copies the link. */
export function SocialShareLinks({ url, text }: { url: string; text: string }) {
  const copyForInstagram = async () => {
    const copied = await copyText(url);
    if (copied) toast.message('Link copied. Paste it in your Instagram bio or story.');
    else toast.error('The link could not be copied. Select the link and copy it.');
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Share on social media</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" asChild>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            WhatsApp
          </a>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <a
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noreferrer"
          >
            <Facebook className="h-4 w-4" aria-hidden="true" />
            Facebook
          </a>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <a
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noreferrer"
          >
            <Twitter className="h-4 w-4" aria-hidden="true" />
            X
          </a>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <a
            href="https://www.instagram.com/"
            target="_blank"
            rel="noreferrer"
            onClick={() => void copyForInstagram()}
          >
            <Instagram className="h-4 w-4" aria-hidden="true" />
            Instagram
          </a>
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Instagram has no direct share link. The link is copied; paste it in your bio or story.
      </p>
    </div>
  );
}

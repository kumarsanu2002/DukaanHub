import type { OpeningHours } from '@/types/api';

const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

function istNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekdayIndex = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const day = DAY_KEYS[(weekdayIndex + 7) % 7] ?? 'monday';
  return { day, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};

/** Open now in Indian Standard Time (UTC+5:30). Returns null when no hours are saved. */
export function openStatus(hours: OpeningHours | null | undefined, now = new Date()) {
  if (!hours) return null;
  const { day, minutes } = istNow(now);
  let shift = 0;
  for (let i = 0; i < 2; i += 1) {
    const index = (DAY_KEYS.indexOf(day as (typeof DAY_KEYS)[number]) - shift + 7) % 7;
    const entry = hours[DAY_KEYS[index] ?? 'monday'];
    if (entry?.open && entry?.close) {
      const open = toMinutes(entry.open);
      const close = toMinutes(entry.close);
      // Overnight hours run past midnight.
      const adjustedClose = close <= open ? close + 24 * 60 : close;
      const adjustedNow = shift === 1 ? minutes + 24 * 60 : minutes;
      if (adjustedNow >= open && adjustedNow < adjustedClose) {
        return { open: true, label: 'Open now', today: `${entry.open}–${entry.close}` };
      }
    }
    shift += 1;
  }
  return { open: false, label: 'Closed now', today: null as string | null };
}

/** Google Maps link. Uses saved coordinates first, then the address. */
export function directionsUrl(input: {
  name: string;
  address?: Array<string | null | undefined>;
  latitude?: number | null;
  longitude?: number | null;
}) {
  if (input.latitude !== null && input.latitude !== undefined && input.longitude !== null && input.longitude !== undefined) {
    return `https://www.google.com/maps/dir/?api=1&destination=${input.latitude},${input.longitude}`;
  }
  const text = [input.name, ...(input.address ?? [])].filter(Boolean).join(', ');
  if (!text) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
}

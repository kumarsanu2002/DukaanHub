import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance. Used when PostGIS is not installed. */
export function haversineKm(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(fromLat)) * Math.cos(toRadians(toLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

let spatialAvailability: Promise<boolean> | null = null;

/**
 * PostGIS is optional (local development runs plain PostgreSQL). The check is
 * cached per process: the extension and the synced `location` column either
 * exist or they do not.
 */
export function spatialSearchAvailable() {
  if (!spatialAvailability) {
    spatialAvailability = prisma
      .$queryRaw<Array<{ available: boolean }>>(Prisma.sql`
        SELECT (
          EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis')
          AND EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'Shop' AND column_name = 'location'
          )
        ) AS available
      `)
      .then((rows) => Boolean(rows[0]?.available))
      .catch(() => false);
  }
  return spatialAvailability;
}

/**
 * Distance in kilometres from a point to each shop, computed by PostGIS on the
 * geography column. Returns an empty map when PostGIS is unavailable so callers
 * can fall back to Haversine on the decimal coordinates.
 */
export async function spatialDistances(lat: number, lng: number, shopIds: string[]) {
  if (shopIds.length === 0) return new Map<string, number>();
  if (!(await spatialSearchAvailable())) return new Map<string, number>();

  const rows = await prisma.$queryRaw<Array<{ id: string; distance_km: number | string }>>(Prisma.sql`
    SELECT s.id,
      ST_Distance(
        s."location",
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
      ) / 1000.0 AS distance_km
    FROM "Shop" s
    WHERE s.id IN (${Prisma.join(shopIds)})
      AND s."location" IS NOT NULL
  `);

  return new Map(rows.map((row) => [row.id, Number(row.distance_km)]));
}

/** For tests and diagnostics: forget the cached capability check. */
export function resetSpatialCache() {
  spatialAvailability = null;
}

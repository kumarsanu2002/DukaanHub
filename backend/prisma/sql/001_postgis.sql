-- Optional PostGIS layer. Run with: npm run db:spatial --workspace backend
-- Requires the PostGIS extension (the docker-compose database image includes it).
-- Keeps shop locations as geography(Point,4326) with a GiST index for fast
-- distance queries, synced from the decimal latitude/longitude columns.
CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE "Shop"
  ADD COLUMN IF NOT EXISTS "location" geography(Point, 4326);

CREATE OR REPLACE FUNCTION dukaanhub_sync_shop_location()
RETURNS trigger AS $$
BEGIN
  IF NEW."latitude" IS NOT NULL AND NEW."longitude" IS NOT NULL THEN
    NEW."location" := ST_SetSRID(
      ST_MakePoint(NEW."longitude"::double precision, NEW."latitude"::double precision),
      4326
    )::geography;
  ELSE
    NEW."location" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS shop_location_sync ON "Shop";
CREATE TRIGGER shop_location_sync
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "Shop"
  FOR EACH ROW EXECUTE FUNCTION dukaanhub_sync_shop_location();

UPDATE "Shop"
SET "latitude" = "latitude"
WHERE "latitude" IS NOT NULL AND "longitude" IS NOT NULL;

CREATE INDEX IF NOT EXISTS shop_location_gist ON "Shop" USING GIST ("location");

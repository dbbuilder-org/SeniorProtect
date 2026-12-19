import { query } from '../../config/database.js';
import { env } from '../../config/env.js';

export interface GeoArea {
  id?: string;
  zip_prefix: string;
  city: string | null;
  county: string | null;
  state_code: string | null;
  state_name: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface LocalResource {
  name: string;
  domain: string;
  category: string;
  description: string;
  zip_prefix: string;
  address: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  place_id: string | null;
}

interface ResourceSearchDef {
  queryTemplate: string;
  category: string;
  maxResults: number;
}

const RESOURCE_SEARCHES: ResourceSearchDef[] = [
  { queryTemplate: 'city hall in {city}, {state}', category: 'government', maxResults: 2 },
  { queryTemplate: 'police department non-emergency in {city}, {state}', category: 'government', maxResults: 2 },
  { queryTemplate: 'fire department in {city}, {state}', category: 'government', maxResults: 2 },
  { queryTemplate: 'hospital near {city}, {state}', category: 'healthcare', maxResults: 3 },
  { queryTemplate: 'public library in {city}, {state}', category: 'community', maxResults: 3 },
  { queryTemplate: 'elections office in {city}, {state}', category: 'government', maxResults: 2 },
  { queryTemplate: 'senior center in {city}, {state}', category: 'community', maxResults: 3 },
];

/**
 * Resolve a zip code to geographic info via zippopotam.us (free, no key needed).
 * Upserts into geo_areas and returns the row.
 */
export async function resolveGeo(zipCode: string): Promise<GeoArea | null> {
  const prefix = zipCode.slice(0, 3);

  try {
    const resp = await fetch(`https://api.zippopotam.us/us/${zipCode}`);
    if (!resp.ok) {
      console.warn(`[localResourceAgent] zippopotam.us returned ${resp.status} for zip ${zipCode}`);
      return null;
    }

    const data = await resp.json() as { places?: Record<string, string>[] };
    const place = data.places?.[0];
    if (!place) return null;

    const city = place['place name'] || null;
    const stateCode = place['state abbreviation'] || null;
    const stateName = place.state || null;
    const latitude = parseFloat(place.latitude) || null;
    const longitude = parseFloat(place.longitude) || null;

    const result = await query(
      `INSERT INTO geo_areas (zip_prefix, city, state_code, state_name, latitude, longitude)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (zip_prefix) DO UPDATE SET
         city = EXCLUDED.city,
         state_code = EXCLUDED.state_code,
         state_name = EXCLUDED.state_name,
         latitude = EXCLUDED.latitude,
         longitude = EXCLUDED.longitude,
         updated_at = NOW()
       RETURNING *`,
      [prefix, city, stateCode, stateName, latitude, longitude]
    );

    return result.rows[0] as GeoArea;
  } catch (err) {
    console.error(`[localResourceAgent] Failed to resolve geo for zip ${zipCode}:`, err);
    return null;
  }
}

/**
 * Discover local resources for a geo area using Google Places API (New) Text Search.
 */
export async function discoverResources(geo: GeoArea): Promise<LocalResource[]> {
  if (!env.googlePlacesApiKey) {
    console.warn('[localResourceAgent] GOOGLE_PLACES_API_KEY not set, skipping discovery');
    return [];
  }

  if (!geo.city || !geo.state_code) {
    console.warn('[localResourceAgent] Geo area missing city/state, skipping discovery');
    return [];
  }

  const resources: LocalResource[] = [];

  for (const search of RESOURCE_SEARCHES) {
    const textQuery = search.queryTemplate
      .replace('{city}', geo.city)
      .replace('{state}', geo.state_code);

    try {
      const resp = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': env.googlePlacesApiKey,
          'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.location,places.websiteUri,places.id',
        },
        body: JSON.stringify({
          textQuery,
          maxResultCount: search.maxResults,
        }),
      });

      if (!resp.ok) {
        const errText = await resp.text();
        console.warn(`[localResourceAgent] Places API error for "${textQuery}": ${resp.status} ${errText}`);
        continue;
      }

      interface PlaceResult {
        displayName?: { text?: string };
        formattedAddress?: string;
        nationalPhoneNumber?: string;
        websiteUri?: string;
        location?: { latitude?: number; longitude?: number };
        id?: string;
      }
      const data = await resp.json() as { places?: PlaceResult[] };
      const places = data.places || [];

      for (const place of places) {
        const websiteUri = place.websiteUri || '';
        let domain = '';
        try {
          if (websiteUri) {
            domain = new URL(websiteUri).hostname.replace(/^www\./, '');
          }
        } catch {
          domain = websiteUri;
        }

        resources.push({
          name: place.displayName?.text || 'Unknown',
          domain,
          category: search.category,
          description: textQuery.split(' in ')[0] || search.category,
          zip_prefix: geo.zip_prefix,
          address: place.formattedAddress || null,
          phone: place.nationalPhoneNumber || null,
          latitude: place.location?.latitude || null,
          longitude: place.location?.longitude || null,
          place_id: place.id || null,
        });
      }

      // Small delay between searches to avoid rate limiting
      await sleep(200);
    } catch (err) {
      console.error(`[localResourceAgent] Failed Places search "${textQuery}":`, err);
    }
  }

  return resources;
}

/**
 * Poll a zip prefix: resolve geo, discover resources, upsert into local_sites.
 * Skips if the prefix was polled within the last 90 days.
 */
export async function pollZipPrefix(zipPrefix: string, zipCode?: string): Promise<void> {
  // Check staleness
  const pollResult = await query(
    `SELECT last_polled_at FROM zip_poll_log WHERE zip_prefix = $1`,
    [zipPrefix]
  );

  if (pollResult.rows.length > 0) {
    const lastPolled = new Date(pollResult.rows[0].last_polled_at);
    const daysSince = (Date.now() - lastPolled.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSince < 90) {
      console.log(`[localResourceAgent] Prefix ${zipPrefix} polled ${Math.round(daysSince)}d ago, skipping`);
      return;
    }
  }

  const fullZip = zipCode || `${zipPrefix}01`;
  console.log(`[localResourceAgent] Polling prefix ${zipPrefix} (zip: ${fullZip})`);

  const geo = await resolveGeo(fullZip);
  if (!geo) {
    await upsertPollLog(zipPrefix, 0, 'geo_failed');
    return;
  }

  const resources = await discoverResources(geo);
  if (resources.length === 0) {
    await upsertPollLog(zipPrefix, 0, 'no_results');
    return;
  }

  // Upsert resources into local_sites
  let upsertCount = 0;
  for (const r of resources) {
    try {
      if (r.place_id) {
        await query(
          `INSERT INTO local_sites (name, domain, category, description, zip_prefix, address, phone, latitude, longitude, place_id, verified, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, NOW())
           ON CONFLICT (place_id) WHERE place_id IS NOT NULL DO UPDATE SET
             name = EXCLUDED.name,
             domain = EXCLUDED.domain,
             description = EXCLUDED.description,
             address = EXCLUDED.address,
             phone = EXCLUDED.phone,
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             updated_at = NOW()`,
          [r.name, r.domain, r.category, r.description, r.zip_prefix, r.address, r.phone, r.latitude, r.longitude, r.place_id]
        );
      } else {
        await query(
          `INSERT INTO local_sites (name, domain, category, description, zip_prefix, address, phone, latitude, longitude, verified, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, NOW())`,
          [r.name, r.domain, r.category, r.description, r.zip_prefix, r.address, r.phone, r.latitude, r.longitude]
        );
      }
      upsertCount++;
    } catch (err) {
      console.error(`[localResourceAgent] Failed to upsert resource "${r.name}":`, err);
    }
  }

  await upsertPollLog(zipPrefix, upsertCount, 'success');
  console.log(`[localResourceAgent] Prefix ${zipPrefix}: upserted ${upsertCount} resources`);
}

/**
 * Check if a zip prefix is stale (>90 days or never polled).
 */
export async function isStale(zipPrefix: string): Promise<boolean> {
  const result = await query(
    `SELECT last_polled_at FROM zip_poll_log WHERE zip_prefix = $1`,
    [zipPrefix]
  );
  if (result.rows.length === 0) return true;
  const daysSince = (Date.now() - new Date(result.rows[0].last_polled_at).getTime()) / (1000 * 60 * 60 * 24);
  return daysSince >= 90;
}

async function upsertPollLog(zipPrefix: string, resourceCount: number, status: string): Promise<void> {
  await query(
    `INSERT INTO zip_poll_log (zip_prefix, last_polled_at, resource_count, status)
     VALUES ($1, NOW(), $2, $3)
     ON CONFLICT (zip_prefix) DO UPDATE SET
       last_polled_at = NOW(),
       resource_count = EXCLUDED.resource_count,
       status = EXCLUDED.status`,
    [zipPrefix, resourceCount, status]
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

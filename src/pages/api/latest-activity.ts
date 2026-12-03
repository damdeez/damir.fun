import { createHash } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getStore } from '@netlify/blobs';
import {
  STRAVA_CLIENT_ID,
  STRAVA_CLIENT_SECRET,
  STRAVA_REFRESH_TOKEN,
} from 'astro:env/server';
import type {
  LatestActivity,
  LatestActivityResponse,
} from '../../types/latestActivity';

export const prerender = false;

const TOKEN_ENDPOINT = 'https://www.strava.com/oauth/token';
// A few recent activities, so private or followers-only ones can be skipped.
const ACTIVITIES_ENDPOINT =
  'https://www.strava.com/api/v3/athlete/activities?per_page=10';
const FETCH_TIMEOUT_MS = 5000;
// Refresh slightly early so a token never expires mid-request.
const EXPIRY_MARGIN_SECONDS = 300;
const TOKEN_STORE = 'strava-auth';
const TOKEN_KEY = 'token';
const SAVE_ATTEMPTS = 3;

// `durable` shares one cached copy across all Netlify regions.
const CDN_CACHE_SUCCESS =
  'public, s-maxage=900, stale-while-revalidate=3600, durable';
const CDN_CACHE_ERROR = 'public, s-maxage=60, durable';

interface TokenState {
  accessToken: string;
  expiresAt: number;
  refreshToken: string;
  // Hash of the env refresh token this state grew from; a new env token
  // (after re-running the auth script) invalidates the stored state.
  seedHash: string;
}

interface StravaActivity {
  id: number;
  name: string;
  sport_type: string;
  distance: number;
  moving_time: number;
  start_date: string;
  private: boolean;
  visibility: string;
}

const json = (body: LatestActivityResponse, status: number, cdnCache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': cdnCache,
    },
  });

const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const tokenStore = () => getStore({ name: TOKEN_STORE, consistency: 'strong' });

// Strava invalidates the old refresh token as soon as it issues a new one, so
// a rotated token must never be dropped. This instance keeps the latest state
// in memory and keeps retrying the Blobs write until it lands.
let memoryState: TokenState | null = null;
let memoryStateUnsaved = false;

// Read failures are logged, not thrown: the env token still works until
// Strava rotates it, which keeps local dev usable without Blobs.
const readTokenState = async (): Promise<TokenState | null> => {
  try {
    return (await tokenStore().get(TOKEN_KEY, { type: 'json' })) ?? null;
  } catch (error: unknown) {
    console.error('Failed to read Strava token from Netlify Blobs', error);
    return null;
  }
};

const saveTokenState = async (state: TokenState) => {
  for (let attempt = 1; attempt <= SAVE_ATTEMPTS; attempt += 1) {
    try {
      await tokenStore().setJSON(TOKEN_KEY, state);
      return true;
    } catch (error: unknown) {
      console.error(
        `Failed to save Strava token to Netlify Blobs (attempt ${attempt}/${SAVE_ATTEMPTS})`,
        error,
      );
    }
  }

  return false;
};

const rememberTokenState = async (state: TokenState) => {
  memoryState = state;
  memoryStateUnsaved = !(await saveTokenState(state));
};

// Each refresh pushes expiresAt later, so the later expiry is the newer state.
// Ties go to the stored copy, since it is already persisted.
const pickLatest = (
  stored: TokenState | null,
  memory: TokenState | null,
  seedHash: string,
) => {
  const fromStore = stored?.seedHash === seedHash ? stored : null;
  const fromMemory = memory?.seedHash === seedHash ? memory : null;

  if (!fromStore || !fromMemory) {
    return fromStore ?? fromMemory;
  }

  return fromMemory.expiresAt > fromStore.expiresAt ? fromMemory : fromStore;
};

const refreshAccessToken = async (
  clientId: string,
  clientSecret: string,
  refreshToken: string,
) => {
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Strava token request failed with ${response.status}`);
  }

  const token: {
    access_token: string;
    expires_at: number;
    refresh_token: string;
  } = await response.json();

  return token;
};

const getAccessToken = async (
  clientId: string,
  clientSecret: string,
  seedRefreshToken: string,
) => {
  const seedHash = hash(seedRefreshToken);
  const stored = await readTokenState();
  const current = pickLatest(stored, memoryState, seedHash);

  if (current && current === memoryState && memoryStateUnsaved) {
    await rememberTokenState(current);
  } else if (current === stored) {
    memoryState = current;
    memoryStateUnsaved = false;
  }

  if (current && current.expiresAt - EXPIRY_MARGIN_SECONDS > Date.now() / 1000) {
    return current.accessToken;
  }

  // Strava can rotate the refresh token on each refresh, so the latest known
  // one is the only valid token once the first refresh has happened.
  const token = await refreshAccessToken(
    clientId,
    clientSecret,
    current?.refreshToken ?? seedRefreshToken,
  );

  await rememberTokenState({
    accessToken: token.access_token,
    expiresAt: token.expires_at,
    refreshToken: token.refresh_token,
    seedHash,
  });

  return token.access_token;
};

const getLatestPublicActivity = async (
  accessToken: string,
): Promise<LatestActivity | null> => {
  const response = await fetch(ACTIVITIES_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Strava activities request failed with ${response.status}`);
  }

  const activities: StravaActivity[] = await response.json();
  const activity = activities.find(
    (item) => !item.private && item.visibility === 'everyone',
  );

  if (!activity) {
    return null;
  }

  return {
    name: activity.name,
    sportType: activity.sport_type,
    distanceMeters: activity.distance,
    movingTimeSeconds: activity.moving_time,
    startDate: activity.start_date,
    url: `https://www.strava.com/activities/${activity.id}`,
  };
};

export const GET: APIRoute = async () => {
  if (!STRAVA_CLIENT_ID || !STRAVA_CLIENT_SECRET || !STRAVA_REFRESH_TOKEN) {
    return json({ activity: null }, 503, CDN_CACHE_ERROR);
  }

  try {
    const accessToken = await getAccessToken(
      STRAVA_CLIENT_ID,
      STRAVA_CLIENT_SECRET,
      STRAVA_REFRESH_TOKEN,
    );
    const activity = await getLatestPublicActivity(accessToken);

    return json({ activity }, 200, CDN_CACHE_SUCCESS);
  } catch (error: unknown) {
    console.error('Failed to load latest activity from Strava', error);
    return json({ activity: null }, 502, CDN_CACHE_ERROR);
  }
};

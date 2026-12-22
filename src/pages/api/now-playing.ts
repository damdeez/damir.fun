import type { APIRoute } from 'astro';
import { getStore } from '@netlify/blobs';
import {
  SPOTIFY_CLIENT_ID,
  SPOTIFY_CLIENT_SECRET,
  SPOTIFY_REFRESH_TOKEN,
} from 'astro:env/server';
import type { NowPlayingResponse, NowPlayingTrack } from '../../types/nowPlaying';

export const prerender = false;

const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';
const CURRENTLY_PLAYING_ENDPOINT =
  'https://api.spotify.com/v1/me/player/currently-playing';
const RECENTLY_PLAYED_ENDPOINT =
  'https://api.spotify.com/v1/me/player/recently-played?limit=1';
const FETCH_TIMEOUT_MS = 5000;
// Cover is shown at 40px; 80px+ keeps it sharp on high-DPI screens.
const MIN_COVER_WIDTH = 80;
const TRACK_STORE = 'spotify';
const LAST_TRACK_KEY = 'last-track';

// `durable` shares one cached copy across all Netlify regions.
const CDN_CACHE_SUCCESS = 'public, s-maxage=30, stale-while-revalidate=60, durable';
const CDN_CACHE_ERROR = 'public, s-maxage=10, durable';

interface SpotifyImage {
  url: string;
  width: number | null;
}

interface SpotifyTrack {
  name: string;
  artists: { name: string }[];
  album: { images: SpotifyImage[] };
}

interface CurrentlyPlaying {
  is_playing: boolean;
  currently_playing_type: string;
  item: SpotifyTrack | null;
}

interface RecentlyPlayed {
  items: { track: SpotifyTrack }[];
}

const json = (body: NowPlayingResponse, status: number, cdnCache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': cdnCache,
    },
  });

const pickCover = (images: SpotifyImage[]) => {
  const smallestFirst = [...images].sort(
    (a, b) => (a.width ?? 0) - (b.width ?? 0),
  );

  return (
    smallestFirst.find((image) => (image.width ?? 0) >= MIN_COVER_WIDTH)?.url ??
    smallestFirst.at(-1)?.url ??
    null
  );
};

const toTrack = (track: SpotifyTrack, nowPlaying: boolean): NowPlayingTrack => ({
  nowPlaying,
  artist: track.artists.map((artist) => artist.name).join(', '),
  name: track.name,
  cover: pickCover(track.album.images),
});

const getAccessToken = async (
  clientId: string,
  clientSecret: string,
  refreshToken: string,
) => {
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Spotify token request failed with ${response.status}`);
  }

  const { access_token: accessToken }: { access_token: string } =
    await response.json();
  return accessToken;
};

const spotifyGet = (url: string, accessToken: string) =>
  fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

const getCurrentTrack = async (accessToken: string) => {
  const response = await spotifyGet(CURRENTLY_PLAYING_ENDPOINT, accessToken);

  // 204 means nothing is playing right now.
  if (response.status === 204) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Spotify currently-playing failed with ${response.status}`);
  }

  const current: CurrentlyPlaying = await response.json();

  // Podcasts and ads come back with a non-track type and no usable item.
  if (current.currently_playing_type !== 'track' || !current.item) {
    return null;
  }

  return toTrack(current.item, current.is_playing);
};

const getLastTrack = async (accessToken: string) => {
  const response = await spotifyGet(RECENTLY_PLAYED_ENDPOINT, accessToken);

  if (!response.ok) {
    throw new Error(`Spotify recently-played failed with ${response.status}`);
  }

  const recent: RecentlyPlayed = await response.json();
  const track = recent.items[0]?.track;
  return track ? toTrack(track, false) : null;
};

const trackStore = () => getStore({ name: TRACK_STORE, consistency: 'strong' });

// Blobs failures are logged, not thrown: a live track should still be shown.
const saveTrack = async (track: NowPlayingTrack) => {
  try {
    await trackStore().setJSON(LAST_TRACK_KEY, track);
  } catch (error: unknown) {
    console.error('Failed to save last track to Netlify Blobs', error);
  }
};

const readSavedTrack = async (): Promise<NowPlayingTrack | null> => {
  try {
    const saved: NowPlayingTrack | null = await trackStore().get(
      LAST_TRACK_KEY,
      { type: 'json' },
    );
    return saved && { ...saved, nowPlaying: false };
  } catch (error: unknown) {
    console.error('Failed to read last track from Netlify Blobs', error);
    return null;
  }
};

export const GET: APIRoute = async () => {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET || !SPOTIFY_REFRESH_TOKEN) {
    return json({ track: null }, 503, CDN_CACHE_ERROR);
  }

  try {
    const accessToken = await getAccessToken(
      SPOTIFY_CLIENT_ID,
      SPOTIFY_CLIENT_SECRET,
      SPOTIFY_REFRESH_TOKEN,
    );
    const track =
      (await getCurrentTrack(accessToken)) ?? (await getLastTrack(accessToken));

    if (track) {
      await saveTrack(track);
      return json({ track }, 200, CDN_CACHE_SUCCESS);
    }

    // Spotify's recently-played list can be empty even after recent plays.
    return json({ track: await readSavedTrack() }, 200, CDN_CACHE_SUCCESS);
  } catch (error: unknown) {
    console.error('Failed to load now playing track from Spotify', error);
    return json({ track: null }, 502, CDN_CACHE_ERROR);
  }
};

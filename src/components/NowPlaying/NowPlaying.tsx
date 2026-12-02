import { useEffect, useState } from "react";
import "./nowplaying.scss";
import type { NowPlayingResponse, NowPlayingTrack } from "../../types/nowPlaying";

const NOW_PLAYING_ENDPOINT = "/api/now-playing";
const FETCH_TIMEOUT_MS = 5000;

function NowPlaying() {
  const [track, setTrack] = useState<NowPlayingTrack | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    const loadTrack = async () => {
      try {
        const response = await fetch(NOW_PLAYING_ENDPOINT, { signal: controller.signal });

        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`);
        }

        const json: NowPlayingResponse = await response.json();
        setTrack(json.track ?? null);
      } catch (error: unknown) {
        if (!(error instanceof DOMException) || error.name !== "AbortError") {
          console.error("Failed to load now playing track", error);
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    loadTrack();

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, []);

  if (!track) {
    return null;
  }

  const { artist, cover, name: songName, nowPlaying } = track;
  const albumAltText = songName && artist
    ? `Album artwork for ${songName} by ${artist}`
    : "Album artwork";

  return (
    <div className="now-playing" role="status" aria-live="polite">
      <>
        <span className="now-listening">
          {nowPlaying ? "🎧 #NowListening:" : "🎵 Last played:"}{" "}
        </span>
        {cover && (
          <span className="album-cover">
            <img alt={albumAltText} src={cover} width={40} height={40} />
          </span>
        )}
        {artist && <span className="artist">{artist}</span>}
        {songName && <span className="song-name"> - {songName}</span>}
      </>
    </div>
  );
};

export default NowPlaying;

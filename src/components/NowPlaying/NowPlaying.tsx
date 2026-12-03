import { useEffect, useState } from "react";
import "./nowplaying.scss";
import Prompt from "../StatusLines/Prompt";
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
    <div className="status-line now-playing" role="status" aria-live="polite">
      <div className="status-command">
        <Prompt />
        <span>{nowPlaying ? "now-playing" : "last-played"}</span>
      </div>
      <div className="status-output">
        {cover && (
          <img className="album-cover" alt={albumAltText} src={cover} width={24} height={24} />
        )}
        <span className="track">
          {artist && <span className="artist">{artist}</span>}
          {songName && <span className="song-name"> - {songName}</span>}
        </span>
      </div>
    </div>
  );
};

export default NowPlaying;

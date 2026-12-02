export interface NowPlayingTrack {
  nowPlaying: boolean;
  artist: string;
  name: string;
  cover: string | null;
}

export interface NowPlayingResponse {
  track: NowPlayingTrack | null;
}

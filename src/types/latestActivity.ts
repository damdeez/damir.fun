export interface LatestActivity {
  name: string;
  sportType: string;
  distanceMeters: number;
  movingTimeSeconds: number;
  startDate: string;
  url: string;
}

export interface LatestActivityResponse {
  activity: LatestActivity | null;
}

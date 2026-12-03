import { useEffect, useState } from "react";
import "./latestactivity.scss";
import type {
  LatestActivity as Activity,
  LatestActivityResponse,
} from "../../types/latestActivity";

const LATEST_ACTIVITY_ENDPOINT = "/api/latest-activity";
const FETCH_TIMEOUT_MS = 5000;
const METERS_PER_MILE = 1609.344;
const METERS_PER_YARD = 0.9144;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;

const FOOT_SPORTS = new Set(["Run", "TrailRun", "VirtualRun", "Walk", "Hike"]);
const SPORT_EMOJI: Record<string, string> = {
  Run: "🏃",
  TrailRun: "🏃",
  VirtualRun: "🏃",
  Walk: "🚶",
  Hike: "🥾",
  Swim: "🏊",
  AlpineSki: "⛷️",
  BackcountrySki: "⛷️",
  NordicSki: "⛷️",
  Snowboard: "🏂",
  WeightTraining: "🏋️",
  Yoga: "🧘",
};

const isRide = (sportType: string) => sportType.includes("Ride");

const sportEmoji = (sportType: string) =>
  SPORT_EMOJI[sportType] ?? (isRide(sportType) ? "🚴" : "💪");

// "TrailRun" -> "trail run"
const sportLabel = (sportType: string) =>
  sportType.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

const formatDuration = (totalSeconds: number) => {
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / 60);
  const seconds = Math.round(totalSeconds % 60);
  const pad = (value: number) => String(value).padStart(2, "0");

  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
};

const formatStats = ({ sportType, distanceMeters, movingTimeSeconds }: Activity) => {
  const stats: string[] = [];
  const miles = distanceMeters / METERS_PER_MILE;

  if (sportType === "Swim" && distanceMeters > 0) {
    stats.push(`${Math.round(distanceMeters / METERS_PER_YARD).toLocaleString("en-US")} yd`);
  } else if (miles >= 0.1) {
    stats.push(`${miles.toFixed(1)} mi`);
  }

  if (movingTimeSeconds > 0) {
    stats.push(formatDuration(movingTimeSeconds));
  }

  if (miles >= 0.1 && movingTimeSeconds > 0) {
    if (FOOT_SPORTS.has(sportType)) {
      stats.push(`${formatDuration(movingTimeSeconds / miles)}/mi`);
    } else if (isRide(sportType)) {
      stats.push(`${(miles / (movingTimeSeconds / SECONDS_PER_HOUR)).toFixed(1)} mph`);
    }
  }

  return stats;
};

const formatWhen = (startDate: string) => {
  const elapsedSeconds = (Date.now() - new Date(startDate).getTime()) / 1000;
  const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

  if (elapsedSeconds < SECONDS_PER_DAY) {
    const hours = Math.max(1, Math.round(elapsedSeconds / SECONDS_PER_HOUR));
    return relative.format(-hours, "hour");
  }

  return relative.format(-Math.round(elapsedSeconds / SECONDS_PER_DAY), "day");
};

function LatestActivity() {
  const [activity, setActivity] = useState<Activity | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    const loadActivity = async () => {
      try {
        const response = await fetch(LATEST_ACTIVITY_ENDPOINT, { signal: controller.signal });

        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`);
        }

        const json: LatestActivityResponse = await response.json();
        setActivity(json.activity ?? null);
      } catch (error: unknown) {
        if (!(error instanceof DOMException) || error.name !== "AbortError") {
          console.error("Failed to load latest activity", error);
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    loadActivity();

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, []);

  if (!activity) {
    return null;
  }

  const details = [...formatStats(activity), formatWhen(activity.startDate)];

  return (
    <div className="latest-activity">
      <span className="latest-activity-label">
        {sportEmoji(activity.sportType)} Latest {sportLabel(activity.sportType)}:{" "}
      </span>
      <span className="activity-name">{activity.name}</span>
      <span className="activity-details">{details.join(" · ")}</span>
      <a
        className="activity-link"
        href={activity.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        View on Strava
      </a>
    </div>
  );
};

export default LatestActivity;

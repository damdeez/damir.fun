import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { PointerEvent } from "react";
import "./flashkardsscreens.scss";

export interface FlashkardsScreen {
  src: string;
  label: string;
  alt: string;
}

interface FlashkardsScreensProps {
  screens: FlashkardsScreen[];
}

// Figma frames exported at 2x
const SCREEN_WIDTH = 780;
const SCREEN_HEIGHT = 1688;
const SCROLL_PAGE_FRACTION = 0.8;

const Chevron = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path
      d={path}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

// Arrow buttons and click-and-drag let the row scroll with a mouse wheel that
// only moves vertically.
const FlashkardsScreens = ({ screens }: FlashkardsScreensProps) => {
  const stripId = useId();
  const stripRef = useRef<HTMLUListElement>(null);
  const dragRef = useRef<{ startX: number; startScroll: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [canScroll, setCanScroll] = useState({ back: false, forward: true });

  const updateButtons = useCallback(() => {
    const strip = stripRef.current;

    if (!strip) {
      return;
    }

    const maxScroll = strip.scrollWidth - strip.clientWidth;

    setCanScroll({
      back: strip.scrollLeft > 1,
      forward: strip.scrollLeft < maxScroll - 1,
    });
  }, []);

  useEffect(() => {
    const strip = stripRef.current;

    if (!strip) {
      return;
    }

    // Also runs once on observe, which sets the initial button state.
    const observer = new ResizeObserver(updateButtons);
    observer.observe(strip);

    return () => observer.disconnect();
  }, [updateButtons]);

  const scrollByPage = (direction: 1 | -1) => {
    const strip = stripRef.current;

    if (!strip) {
      return;
    }

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    strip.scrollBy({
      left: direction * strip.clientWidth * SCROLL_PAGE_FRACTION,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  const handlePointerDown = (event: PointerEvent<HTMLUListElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) {
      return;
    }

    dragRef.current = {
      startX: event.clientX,
      startScroll: event.currentTarget.scrollLeft,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLUListElement>) => {
    const drag = dragRef.current;

    if (drag) {
      event.currentTarget.scrollLeft =
        drag.startScroll - (event.clientX - drag.startX);
    }
  };

  const endDrag = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  return (
    <div className="flashkards-screens">
      {/* role="list" because Safari drops list semantics when list-style is none */}
      <ul
        ref={stripRef}
        id={stripId}
        className={`flashkards-screens-strip${isDragging ? " is-dragging" : ""}`}
        role="list"
        aria-label="Flashkards screens"
        tabIndex={0}
        onScroll={updateButtons}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {screens.map((screen) => (
          <li key={screen.src}>
            <figure>
              <img
                src={screen.src}
                alt={screen.alt}
                width={SCREEN_WIDTH}
                height={SCREEN_HEIGHT}
                loading="lazy"
                draggable={false}
              />
              <figcaption>{screen.label}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <div className="flashkards-screens-controls">
        <button
          type="button"
          className="flashkards-screens-btn"
          aria-label="Previous screens"
          aria-controls={stripId}
          disabled={!canScroll.back}
          onClick={() => scrollByPage(-1)}
        >
          <Chevron path="M15 6l-6 6 6 6" />
        </button>
        <button
          type="button"
          className="flashkards-screens-btn"
          aria-label="Next screens"
          aria-controls={stripId}
          disabled={!canScroll.forward}
          onClick={() => scrollByPage(1)}
        >
          <Chevron path="M9 6l6 6-6 6" />
        </button>
      </div>
    </div>
  );
};

export default FlashkardsScreens;

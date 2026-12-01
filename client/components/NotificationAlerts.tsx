import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

const POLL_INTERVAL_MS = 30_000;
const RINGTONE_URL = "https://cdn.builder.io/o/assets%2Fa5e2e9689c814562acc93f8aba585b79%2Feac2eac2d31641aa8e9097339ba703c7?alt=media&token=0151bab1-1ff6-4691-8dd1-f41d0e3a8f3c&apiKey=a5e2e9689c814562acc93f8aba585b79";

type NotificationAlertsContextValue = { pendingCount: number; ringing: boolean; stopRinging: () => void };

const NotificationAlertsContext = createContext<NotificationAlertsContextValue | null>(null);

async function fetchPendingCount(): Promise<number | null> {
  const userResponse = await fetch("/api/auth/me", { credentials: "same-origin" });
  if (!userResponse.ok) return null;
  const user = await userResponse.json() as { role?: string };
  if (user.role !== "admin") return 0;

  const countResponse = await fetch("/api/inventory/pending-count", { credentials: "same-origin" });
  if (!countResponse.ok) return null;
  const { count } = await countResponse.json() as { count: number };
  return count;
}

export function NotificationAlertsProvider({ children }: { children: ReactNode }) {
  const [pendingCount, setPendingCount] = useState(0);
  const [ringing, setRinging] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const knownCountRef = useRef<number | null>(null);

  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio(RINGTONE_URL);
      audioRef.current.loop = true;
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    let active = true;
    async function poll() {
      const count = await fetchPendingCount().catch(() => null);
      if (!active || count === null) return;
      if (knownCountRef.current !== null && count > knownCountRef.current) setRinging(true);
      knownCountRef.current = count;
      setPendingCount(count);
    }
    void poll();
    const timer = window.setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!ringing) return;
    const audio = getAudio();
    const tryPlay = () => {
      if (audio.paused) void audio.play().catch(() => undefined);
    };
    tryPlay();
    window.addEventListener("pointerdown", tryPlay);
    window.addEventListener("keydown", tryPlay);
    return () => {
      window.removeEventListener("pointerdown", tryPlay);
      window.removeEventListener("keydown", tryPlay);
      audio.pause();
      audio.currentTime = 0;
    };
  }, [ringing, getAudio]);

  const stopRinging = useCallback(() => setRinging(false), []);
  const value = useMemo(() => ({ pendingCount, ringing, stopRinging }), [pendingCount, ringing, stopRinging]);

  return <NotificationAlertsContext.Provider value={value}>{children}</NotificationAlertsContext.Provider>;
}

export function useNotificationAlerts() {
  const context = useContext(NotificationAlertsContext);
  if (!context) throw new Error("useNotificationAlerts must be used within NotificationAlertsProvider");
  return context;
}

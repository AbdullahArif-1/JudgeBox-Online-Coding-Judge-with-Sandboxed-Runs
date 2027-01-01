import { useEffect, useRef } from "react";
import { mountLabBoard } from "./labBoard";
import "./leaderboard.css";

export function Leaderboard({ token, onExpired }: {
  token: string;
  onExpired: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (host.current) return mountLabBoard(host.current, token, onExpired);
  }, [token, onExpired]);
  return <div ref={host} />;
}

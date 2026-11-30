"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import type { ProjectSort } from "@/lib/projectSort";

type ProjectDisplay = { query: string; sort: ProjectSort };
const DEFAULT: ProjectDisplay = { query: "", sort: "recent" };
const DEFAULT_SNAPSHOT = JSON.stringify(DEFAULT);
const CHANGED = "erp:project-display-changed";
export const PROJECT_SEARCH_LIMIT = 120;

function key(viewerId: string) { return `erp:project-display:v1:${viewerId}`; }

export function isProjectSort(value: unknown): value is ProjectSort {
  return value === "recent" || value === "deadline" || value === "name";
}

function parseDisplay(raw: string | null): ProjectDisplay {
  if (!raw) return DEFAULT;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return DEFAULT;
    return {
      query: "query" in value && typeof value.query === "string" ? value.query.slice(0, PROJECT_SEARCH_LIMIT) : "",
      sort: "sort" in value && isProjectSort(value.sort) ? value.sort : "recent",
    };
  } catch { return DEFAULT; }
}

export function readProjectDisplay(storage: Pick<Storage, "getItem">, viewerId: string): ProjectDisplay {
  return parseDisplay(storage.getItem(key(viewerId)));
}

export function writeProjectDisplay(storage: Pick<Storage, "setItem">, viewerId: string, display: ProjectDisplay) {
  storage.setItem(key(viewerId), JSON.stringify({ ...display, query: display.query.slice(0, PROJECT_SEARCH_LIMIT) }));
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

export function useProjectDisplay(viewerId: string) {
  const snapshot = useCallback(() => {
    try { return JSON.stringify(readProjectDisplay(window.sessionStorage, viewerId)); }
    catch { return DEFAULT_SNAPSHOT; }
  }, [viewerId]);
  const saved = useSyncExternalStore(subscribe, snapshot, () => DEFAULT_SNAPSHOT);
  const [temporary, setTemporary] = useState<{ viewerId: string; value: ProjectDisplay } | null>(null);
  const display = temporary?.viewerId === viewerId ? temporary.value : parseDisplay(saved);

  function update(patch: Partial<ProjectDisplay>) {
    const next = { ...display, ...patch };
    try {
      writeProjectDisplay(window.sessionStorage, viewerId, next);
      setTemporary(null);
      window.dispatchEvent(new Event(CHANGED));
    } catch { setTemporary({ viewerId, value: next }); }
  }
  return { ...display, update };
}

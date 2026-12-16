import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

const MAX_CACHE_ENTRIES = 400;
const thumbnailCache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

function loadThumbnail(relativePath: string): Promise<string | null> {
  if (thumbnailCache.has(relativePath)) {
    return Promise.resolve(thumbnailCache.get(relativePath) ?? null);
  }
  const existing = inflight.get(relativePath);
  if (existing) return existing;

  const promise = invoke<string | null>("get_mod_thumbnail", { relativePath })
    .then((uri) => {
      if (thumbnailCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = thumbnailCache.keys().next().value;
        if (oldest !== undefined) thumbnailCache.delete(oldest);
      }
      thumbnailCache.set(relativePath, uri ?? null);
      inflight.delete(relativePath);
      return uri ?? null;
    })
    .catch(() => {
      thumbnailCache.set(relativePath, null);
      inflight.delete(relativePath);
      return null;
    });

  inflight.set(relativePath, promise);
  return promise;
}

type ModThumbnailProps = {
  relativePath?: string | null;
  fallback: string;
  size?: "sm" | "lg";
};

export function ModThumbnail({ relativePath, fallback, size = "sm" }: ModThumbnailProps) {
  const canFetch =
    Boolean(relativePath) &&
    isTauri() &&
    /\.package(\.disabled)?$/i.test(relativePath ?? "");

  const [src, setSrc] = useState<string | null>(() =>
    relativePath && thumbnailCache.has(relativePath)
      ? (thumbnailCache.get(relativePath) ?? null)
      : null
  );

  useEffect(() => {
    if (!canFetch || !relativePath) {
      setSrc(null);
      return;
    }
    let active = true;
    void loadThumbnail(relativePath).then((uri) => {
      if (active) setSrc(uri);
    });
    return () => {
      active = false;
    };
  }, [canFetch, relativePath]);

  const baseClass = size === "lg" ? "detail-monogram smh-thumb--lg" : "library-avatar smh-thumb--sm";

  if (src) {
    return (
      <span className={baseClass + " smh-thumb--loaded"} aria-hidden="true">
        <img src={src} alt="" loading="lazy" decoding="async" />
      </span>
    );
  }

  return (
    <span className={baseClass} aria-hidden="true">
      {fallback}
    </span>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./friends-constellation.css";
import ConstellationStage from "./ConstellationStage.jsx";
import StarTelemetryCard from "./StarTelemetryCard.jsx";
import StarForgeModal from "./StarForgeModal.jsx";

const SPECTRAL_PALETTE = [
  "#f59e0b",
  "#34d399",
  "#7dd3fc",
  "#a78bfa",
  "#fb7185",
  "#2dd4bf",
];

function hashString(input) {
  let hash = 2166136261;
  const text = String(input || "");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalizeUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.replace(/\/+$/, "") || "";
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${pathname}${parsed.search}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}

function computeCoordinates(seed) {
  const hash = hashString(seed);
  const raHours = String(hash % 24).padStart(2, "0");
  const raMins = String((hash >>> 5) % 60).padStart(2, "0");
  const decSign = (hash & 1) === 0 ? "+" : "-";
  const decDeg = String(((hash >>> 11) % 72) + 4).padStart(2, "0");
  const decMin = String((hash >>> 18) % 60).padStart(2, "0");
  return {
    ra: `${raHours}h ${raMins}m`,
    dec: `${decSign}${decDeg}° ${decMin}′`,
  };
}

function enrichFriend(raw, index, overrides = {}) {
  const seed = normalizeUrl(raw.url) || raw.name || `friend-${index}`;
  const coords = computeCoordinates(seed);
  return {
    ...raw,
    id: overrides.id ?? raw.id ?? `star-${hashString(seed).toString(36)}`,
    color:
      overrides.color ??
      raw.color ??
      SPECTRAL_PALETTE[index % SPECTRAL_PALETTE.length],
    ra: raw.ra ?? coords.ra,
    dec: raw.dec ?? coords.dec,
    ...(overrides.isPreview ? { isPreview: true } : {}),
  };
}

export default function FriendsExperience({
  owner,
  initialFriends = [],
  exchangeCard,
  applicationApi,
}) {
  const [friends, setFriends] = useState(() =>
    initialFriends.map((friend, index) => enrichFriend(friend, index)),
  );
  const [selectedId, setSelectedId] = useState(null);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [pulseNonce, setPulseNonce] = useState(0);
  const warpTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (warpTimerRef.current) {
        window.clearTimeout(warpTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!applicationApi) return undefined;
    const controller = new AbortController();

    fetch(applicationApi, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (controller.signal.aborted || !Array.isArray(result?.friends)) {
          return;
        }
        setFriends((current) => {
          const seen = new Set(
            current.map((item) => normalizeUrl(item.url)).filter(Boolean),
          );
          const additions = [];
          for (const incoming of result.friends) {
            const key = normalizeUrl(incoming?.url);
            if (key && seen.has(key)) continue;
            if (key) seen.add(key);
            additions.push(
              enrichFriend(incoming, current.length + additions.length),
            );
          }
          return additions.length > 0 ? [...current, ...additions] : current;
        });
      })
      .catch(() => {});

    return () => controller.abort();
  }, [applicationApi]);

  const selectedFriend = useMemo(
    () => friends.find((item) => item.id === selectedId) ?? null,
    [friends, selectedId],
  );

  const handleSelectFriend = useCallback((friend) => {
    setSelectedId(friend ? friend.id : null);
  }, []);

  const handleOpenForge = useCallback(() => {
    setSelectedId(null);
    setForgeOpen(true);
  }, []);

  const handleNext = useCallback(() => {
    setSelectedId((currentId) => {
      if (friends.length === 0) return null;
      const currentIndex = friends.findIndex((item) => item.id === currentId);
      const nextIndex =
        currentIndex === -1 ? 0 : (currentIndex + 1) % friends.length;
      return friends[nextIndex].id;
    });
  }, [friends]);

  const handleSpawnPreview = useCallback((draft) => {
    const previewId = `preview-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    setFriends((current) => {
      const enriched = enrichFriend(
        {
          name: draft.name,
          description: draft.description,
          url: draft.url,
          avatar: draft.avatar,
        },
        current.length,
        {
          id: previewId,
          color: draft.color,
          isPreview: true,
        },
      );
      return [...current, enriched];
    });
    setSelectedId(previewId);
    setPulseNonce((value) => value + 1);
  }, []);

  const handleWarpVisit = useCallback((friend) => {
    if (!friend?.url) return;
    window.dispatchEvent(
      new CustomEvent("friends:warp", {
        detail: { color: friend.color },
      }),
    );

    const openTarget = () => {
      window.open(friend.url, "_blank", "noopener,noreferrer");
    };

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (warpTimerRef.current) {
      window.clearTimeout(warpTimerRef.current);
      warpTimerRef.current = null;
    }

    if (reducedMotion) {
      openTarget();
    } else {
      warpTimerRef.current = window.setTimeout(() => {
        warpTimerRef.current = null;
        openTarget();
      }, 520);
    }
  }, []);

  return (
    <div className="friends-experience-root">
      <ConstellationStage
        owner={owner}
        friends={friends}
        selectedId={selectedId}
        onSelectFriend={handleSelectFriend}
        onOpenForge={handleOpenForge}
        pulseNonce={pulseNonce}
      />

      <StarTelemetryCard
        friend={selectedFriend}
        onClose={() => setSelectedId(null)}
        onNext={handleNext}
        hasMultiple={friends.length > 1}
        onWarpVisit={handleWarpVisit}
      />

      <StarForgeModal
        open={forgeOpen}
        onClose={() => setForgeOpen(false)}
        exchangeCard={exchangeCard}
        applicationApi={applicationApi}
        onSpawnPreview={handleSpawnPreview}
      />
    </div>
  );
}

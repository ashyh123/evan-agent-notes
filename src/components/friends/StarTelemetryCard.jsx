import { useEffect, useState } from "react";

function formatHost(url) {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function getInitials(name) {
  const cleaned = (name || "").trim();
  if (!cleaned) return "✦";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export default function StarTelemetryCard({
  friend,
  onClose,
  onNext,
  hasMultiple,
  onWarpVisit,
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [friend?.id, friend?.avatar]);

  useEffect(() => {
    if (!friend) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [friend, onClose]);

  if (!friend) return null;

  const starColor = friend.color || "#7dd3fc";
  const host = formatHost(friend.url);
  const showAvatar = Boolean(friend.avatar) && !avatarFailed;

  return (
    <>
      <div
        className="friends-telemetry-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="friends-telemetry-card"
        role="region"
        aria-label={`观测卡：${friend.name}`}
        style={{ "--star-color": starColor }}
      >
        <div className="tw:flex tw:items-start tw:gap-3">
          <div
            className="tw:relative tw:shrink-0 tw:w-11 tw:h-11 tw:rounded-full tw:overflow-hidden tw:grid tw:place-items-center tw:text-[13px] tw:font-medium"
            style={{
              border: `1.5px solid color-mix(in srgb, ${starColor} 65%, transparent)`,
              boxShadow: `0 0 14px color-mix(in srgb, ${starColor} 35%, transparent)`,
              background: showAvatar
                ? "transparent"
                : `color-mix(in srgb, ${starColor} 20%, transparent)`,
            }}
          >
            {showAvatar ? (
              <img
                src={friend.avatar}
                alt={friend.name}
                width={44}
                height={44}
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setAvatarFailed(true)}
                className="tw:block tw:w-full tw:h-full tw:object-cover"
              />
            ) : (
              <span aria-hidden="true">{getInitials(friend.name)}</span>
            )}
          </div>

          <div className="tw:min-w-0 tw:flex-1">
            <div className="tw:flex tw:items-center tw:flex-wrap tw:gap-1.5">
              <h2 className="tw:m-0 tw:text-[15px] tw:font-medium tw:leading-snug tw:truncate">
                {friend.name}
              </h2>
              {friend.isPreview && (
                <span
                  className="tw:inline-flex tw:items-center tw:px-1.5 tw:py-0.5 tw:rounded-full tw:text-[10px] tw:leading-none tw:tracking-wide"
                  style={{
                    border: `1px solid color-mix(in srgb, ${starColor} 50%, transparent)`,
                    background: `color-mix(in srgb, ${starColor} 14%, transparent)`,
                  }}
                >
                  试预览星体
                </span>
              )}
            </div>
            {host && (
              <p className="tw:m-0 tw:mt-0.5 tw:text-[12px] tw:opacity-70 tw:font-mono tw:truncate">
                {host}
              </p>
            )}
          </div>

          <button
            type="button"
            className="friends-telemetry-close tw:shrink-0 tw:w-7 tw:h-7 tw:rounded-full tw:grid tw:place-items-center tw:border-0 tw:bg-transparent tw:text-[18px] tw:leading-none tw:opacity-70 tw:hover:opacity-100 tw:cursor-pointer"
            onClick={onClose}
            aria-label="关闭观测卡"
          >
            ×
          </button>
        </div>

        {friend.description && (
          <blockquote
            className="tw:m-0 tw:mt-3 tw:pl-2.5 tw:text-[13px] tw:leading-relaxed tw:opacity-90"
            style={{
              borderLeft: `2px solid color-mix(in srgb, ${starColor} 55%, transparent)`,
            }}
          >
            {friend.description}
          </blockquote>
        )}

        {(friend.ra || friend.dec) && (
          <div className="tw:mt-3 tw:flex tw:items-center tw:gap-2 tw:text-[11px] tw:font-mono tw:tracking-wider tw:opacity-70">
            <span
              className="tw:inline-block tw:w-2 tw:h-2 tw:rounded-full tw:shrink-0"
              aria-hidden="true"
              style={{
                backgroundColor: starColor,
                boxShadow: `0 0 8px ${starColor}`,
              }}
            />
            <span>
              RA {friend.ra} · DEC {friend.dec}
            </span>
          </div>
        )}

        <div className="tw:mt-4 tw:flex tw:items-center tw:gap-2">
          <button
            type="button"
            className="friends-telemetry-primary tw:flex-1 tw:min-h-[36px] tw:px-3.5 tw:py-1.5 tw:rounded-full tw:text-[13px] tw:font-medium tw:cursor-pointer tw:transition-opacity tw:hover:opacity-90"
            onClick={() => onWarpVisit?.(friend)}
            style={{
              border: `1px solid color-mix(in srgb, ${starColor} 55%, transparent)`,
              background: `color-mix(in srgb, ${starColor} 20%, transparent)`,
              color: "inherit",
            }}
          >
            跃迁访问 ↗
          </button>

          {hasMultiple && (
            <button
              type="button"
              className="friends-telemetry-secondary tw:min-h-[36px] tw:px-3 tw:py-1.5 tw:rounded-full tw:text-[12px] tw:cursor-pointer tw:opacity-85 tw:hover:opacity-100"
              onClick={onNext}
              style={{
                border: "1px solid color-mix(in srgb, currentColor 20%, transparent)",
                background: "transparent",
                color: "inherit",
              }}
            >
              下一颗 →
            </button>
          )}
        </div>
      </aside>
    </>
  );
}

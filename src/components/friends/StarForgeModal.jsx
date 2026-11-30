import { useEffect, useRef, useState } from "react";

const STAR_HUES = [
  { hex: "#7dd3fc", label: "冰蓝星光" },
  { hex: "#f59e0b", label: "琥珀暖星" },
  { hex: "#34d399", label: "翡翠微光" },
  { hex: "#a78bfa", label: "星云淡紫" },
  { hex: "#fb7185", label: "玫瑰星辉" },
];

const INITIAL_FORM = {
  name: "",
  description: "",
  url: "",
  avatar: "",
  backlink: "",
};

function normalizePreviewUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "https://example.com";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function getPreviewInitials(name) {
  const cleaned = (name || "").trim();
  if (!cleaned) return "✦";
  return cleaned.slice(0, 2).toUpperCase();
}

export default function StarForgeModal({
  open,
  onClose,
  exchangeCard,
  applicationApi,
  onSpawnPreview,
}) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [color, setColor] = useState(STAR_HUES[0].hex);
  const [avatarError, setAvatarError] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState("");
  const abortRef = useRef(null);

  useEffect(() => {
    setAvatarError(false);
  }, [form.avatar]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      abortRef.current?.abort();
    };
  }, [open, onClose]);

  if (!open) return null;

  const updateField = (key) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCopy = async () => {
    if (!exchangeCard) return;
    if (!navigator.clipboard) {
      setCopyStatus("请选中上方文字手动复制");
      return;
    }
    try {
      await navigator.clipboard.writeText(exchangeCard);
      setCopyStatus("已复制");
    } catch {
      setCopyStatus("请选中上方文字手动复制");
    }
  };

  const handleSpawnPreview = () => {
    onSpawnPreview?.({
      name: form.name.trim() || "未命名旅人",
      description: form.description.trim() || "一颗刚刚点亮的预览星体",
      url: normalizePreviewUrl(form.url),
      avatar: form.avatar.trim(),
      color,
    });
    onClose?.();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setSubmitStatus("正在检查互链页面…");

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(applicationApi, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          url: form.url,
          avatar: form.avatar,
          backlink: form.backlink,
        }),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok) {
        setForm(INITIAL_FORM);
      }
      setSubmitStatus(
        result.message ??
          result.error ??
          (response.ok
            ? "已提交，审核通过后会出现在星空里。"
            : "暂时提交不了，请稍后再试。"),
      );
    } catch {
      if (!controller.signal.aborted) {
        setSubmitStatus("暂时提交不了，请稍后再试。");
      }
    } finally {
      if (!controller.signal.aborted) {
        setSubmitting(false);
      }
    }
  };

  const showPreviewAvatar = Boolean(form.avatar.trim()) && !avatarError;

  return (
    <div
      className="friends-forge-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        className="friends-forge-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="friends-forge-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="tw:flex tw:items-start tw:justify-between tw:gap-3 tw:mb-4">
          <div>
            <h2
              id="friends-forge-title"
              className="tw:m-0 tw:text-[17px] tw:font-medium tw:leading-snug"
            >
              点亮你的星
            </h2>
            <p className="tw:m-0 tw:mt-1 tw:text-[12px] tw:opacity-75">
              先放进星空实时预览，或提交互链申请，审核通过后常驻星图。
            </p>
          </div>
          <button
            type="button"
            className="friends-forge-close tw:shrink-0 tw:w-8 tw:h-8 tw:rounded-full tw:grid tw:place-items-center tw:border-0 tw:bg-transparent tw:text-[20px] tw:leading-none tw:opacity-70 tw:hover:opacity-100 tw:cursor-pointer"
            onClick={onClose}
            aria-label="关闭点亮星空窗口"
          >
            ×
          </button>
        </div>

        <div className="friends-forge-grid tw:grid tw:grid-cols-2 tw:mobile:grid-cols-1 tw:gap-5 tw:items-start">
          {/* Section 1: Live Star Preview + Site Info Copy */}
          <section className="tw:flex tw:flex-col tw:gap-3.5">
            <div
              className="tw:relative tw:rounded-xl tw:p-4 tw:overflow-hidden tw:flex tw:flex-col tw:items-center tw:text-center"
              style={{
                background:
                  "radial-gradient(circle at 50% 32%, color-mix(in srgb, var(--star-preview, #7dd3fc) 22%, #070d1c), #050914 78%)",
                border: `1px solid color-mix(in srgb, ${color} 35%, transparent)`,
                color: "#edf2fb",
                "--star-preview": color,
              }}
            >
              <div
                className="tw:relative tw:w-12 tw:h-12 tw:rounded-full tw:grid tw:place-items-center tw:overflow-hidden tw:text-[13px] tw:font-medium"
                style={{
                  border: `1.5px solid ${color}`,
                  boxShadow: `0 0 18px ${color}, 0 0 36px color-mix(in srgb, ${color} 40%, transparent)`,
                  background: showPreviewAvatar
                    ? "transparent"
                    : `color-mix(in srgb, ${color} 26%, #0b1324)`,
                }}
              >
                {showPreviewAvatar ? (
                  <img
                    src={form.avatar.trim()}
                    alt=""
                    width={48}
                    height={48}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="tw:block tw:w-full tw:h-full tw:object-cover"
                  />
                ) : (
                  <span aria-hidden="true">
                    {getPreviewInitials(form.name)}
                  </span>
                )}
              </div>

              <div className="tw:mt-2.5 tw:text-[14px] tw:font-medium tw:max-w-full tw:truncate">
                {form.name.trim() || "你的小站"}
              </div>
              <p className="tw:m-0 tw:mt-1 tw:text-[11px] tw:leading-relaxed tw:opacity-75 tw:line-clamp-2">
                {form.description.trim() || "写一句站点简介，看看它在星空里的样子"}
              </p>

              <div
                className="tw:mt-3 tw:flex tw:items-center tw:gap-2"
                role="group"
                aria-label="选择星体光色"
              >
                {STAR_HUES.map((hue) => {
                  const active = color === hue.hex;
                  return (
                    <button
                      key={hue.hex}
                      type="button"
                      aria-label={hue.label}
                      aria-pressed={active}
                      onClick={() => setColor(hue.hex)}
                      className="tw:w-5 tw:h-5 tw:rounded-full tw:border-0 tw:cursor-pointer tw:p-0 tw:transition-transform"
                      style={{
                        backgroundColor: hue.hex,
                        boxShadow: active
                          ? `0 0 0 2px #050914, 0 0 0 3.5px ${hue.hex}, 0 0 12px ${hue.hex}`
                          : `0 0 6px color-mix(in srgb, ${hue.hex} 45%, transparent)`,
                        transform: active ? "scale(1.12)" : "scale(1)",
                      }}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleSpawnPreview}
                className="tw:mt-3.5 tw:w-full tw:min-h-[36px] tw:px-3.5 tw:py-1.5 tw:rounded-full tw:text-[12px] tw:font-medium tw:cursor-pointer tw:transition-opacity tw:hover:opacity-90"
                style={{
                  border: `1px solid color-mix(in srgb, ${color} 65%, transparent)`,
                  background: `color-mix(in srgb, ${color} 22%, transparent)`,
                  color: "#f8fafc",
                }}
              >
                放入星空试预览 ✨
              </button>
            </div>

            <div className="tw:flex tw:flex-col tw:gap-2">
              <h3 className="tw:m-0 tw:text-[13px] tw:font-medium">
                1. 先把本站加到你的友链页
              </h3>
              <pre
                className="tw:m-0 tw:p-2.5 tw:rounded-lg tw:text-[11px] tw:leading-relaxed tw:whitespace-pre-wrap tw:break-all"
                style={{
                  border: "1px solid color-mix(in srgb, currentColor 14%, transparent)",
                  background: "color-mix(in srgb, currentColor 5%, transparent)",
                }}
              >
                {exchangeCard}
              </pre>
              <div className="tw:flex tw:items-center tw:gap-3">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="tw:min-h-[34px] tw:px-3 tw:rounded-full tw:text-[12px] tw:cursor-pointer"
                  style={{
                    border: "1px solid color-mix(in srgb, currentColor 22%, transparent)",
                    background: "transparent",
                    color: "inherit",
                  }}
                >
                  复制本站资料
                </button>
                <span role="status" className="tw:text-[12px] tw:opacity-80">
                  {copyStatus}
                </span>
              </div>
            </div>
          </section>

          {/* Section 2: Real Backlink-Check Application Form */}
          <section className="tw:flex tw:flex-col tw:gap-2.5">
            <h3 className="tw:m-0 tw:text-[13px] tw:font-medium">
              2. 介绍你的小站
            </h3>
            <form
              className="friends-forge-form tw:grid tw:gap-2.5"
              method="post"
              onSubmit={handleSubmit}
            >
              <label className="tw:grid tw:gap-1 tw:text-[12px]">
                <span>站点名称</span>
                <input
                  name="name"
                  maxLength={60}
                  required
                  value={form.name}
                  onChange={updateField("name")}
                  placeholder="例如：Nova Blog"
                />
              </label>

              <label className="tw:grid tw:gap-1 tw:text-[12px]">
                <span>站点简介</span>
                <textarea
                  name="description"
                  rows={2}
                  maxLength={180}
                  required
                  value={form.description}
                  onChange={updateField("description")}
                  placeholder="一句话介绍你的博客"
                />
              </label>

              <label className="tw:grid tw:gap-1 tw:text-[12px]">
                <span>站点网址</span>
                <input
                  name="url"
                  type="url"
                  maxLength={500}
                  placeholder="https://"
                  required
                  value={form.url}
                  onChange={updateField("url")}
                />
              </label>

              <label className="tw:grid tw:gap-1 tw:text-[12px]">
                <span>头像网址</span>
                <input
                  name="avatar"
                  type="url"
                  maxLength={500}
                  placeholder="https://"
                  required
                  value={form.avatar}
                  onChange={updateField("avatar")}
                />
              </label>

              <label className="tw:grid tw:gap-1 tw:text-[12px]">
                <span>已添加本站的页面地址</span>
                <input
                  name="backlink"
                  type="url"
                  maxLength={500}
                  placeholder="https://"
                  required
                  value={form.backlink}
                  onChange={updateField("backlink")}
                />
              </label>

              <div className="tw:flex tw:items-center tw:flex-wrap tw:gap-3 tw:mt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="friends-forge-submit tw:min-h-[38px] tw:px-4 tw:rounded-full tw:text-[13px] tw:font-medium tw:cursor-pointer"
                >
                  检查互链并提交
                </button>
                <span role="status" className="tw:text-[12px] tw:opacity-85">
                  {submitStatus}
                </span>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

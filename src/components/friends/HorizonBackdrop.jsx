import { useEffect, useRef } from "react";
import FriendGalaxy from "./FriendGalaxy.jsx";

function createSeededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getTheme() {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function createGrainPattern(ctx) {
  const off = document.createElement("canvas");
  off.width = 128;
  off.height = 128;
  const octx = off.getContext("2d");
  if (!octx) return null;
  const img = octx.createImageData(128, 128);
  const data = img.data;
  const rand = createSeededRandom(918273);
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.floor(rand() * 255);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return ctx.createPattern(off, "repeat");
}

function generateWarpRays(seed = 20260419) {
  const rand = createSeededRandom(seed);
  const warpRays = [];
  for (let i = 0; i < 96; i++) {
    warpRays.push({
      angle: (i / 96) * Math.PI * 2 + (rand() - 0.5) * 0.08,
      startDist: 0.04 + rand() * 0.28,
      length: 0.14 + rand() * 0.36,
      speed: 0.75 + rand() * 0.75,
      width: 0.7 + rand() * 1.35,
      alpha: 0.35 + rand() * 0.55,
    });
  }
  return warpRays;
}

function parseHexToRgb(hex) {
  if (typeof hex !== "string") return [125, 211, 252];
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 125,
      parseInt(clean[1] + clean[1], 16) || 211,
      parseInt(clean[2] + clean[2], 16) || 252,
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 125,
      parseInt(clean.slice(2, 4), 16) || 211,
      parseInt(clean.slice(4, 6), 16) || 252,
    ];
  }
  return [125, 211, 252];
}

export default function HorizonBackdrop() {
  const baseCanvasRef = useRef(null);
  const fgCanvasRef = useRef(null);

  useEffect(() => {
    const baseCanvas = baseCanvasRef.current;
    const fgCanvas = fgCanvasRef.current;
    if (!baseCanvas || !fgCanvas) return undefined;

    const baseCtx = baseCanvas.getContext("2d", { alpha: false });
    const fgCtx = fgCanvas.getContext("2d", { alpha: true });
    if (!baseCtx || !fgCtx) return undefined;

    const warpRays = generateWarpRays();
    const grainPattern = createGrainPattern(fgCtx);

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let theme = getTheme();

    const reducedMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    let reducedMotion = reducedMotionQuery.matches;

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    // Occasional shooting star state
    const meteor = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      duration: 0.9,
      nextAt: 4.0 + Math.random() * 4.5,
    };

    // 600ms hyperspace warp burst state
    const warp = {
      active: false,
      startTime: 0,
      duration: 600,
      cx: 0,
      cy: 0,
      rgb: [125, 211, 252],
    };

    const drawAstrolabe = (ctx, isLight) => {
      const cx = width * 0.5;
      const cy = height * 0.44;
      const maxR = Math.min(width, height) * 0.56;

      ctx.save();
      const strokeBase = isLight ? [51, 86, 138] : [148, 197, 255];
      const baseAlpha = isLight ? 0.08 : 0.05;

      const radii = [maxR * 0.34, maxR * 0.58, maxR * 0.84, maxR * 1.12];
      radii.forEach((r, idx) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, ${
          idx === 1 ? baseAlpha * 1.25 : baseAlpha * 0.85
        })`;
        ctx.lineWidth = idx === 2 ? 0.75 : 0.6;
        if (idx === 2) ctx.setLineDash([2, 6]);
        else ctx.setLineDash([]);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Subtle polar degree ticks on the second ring
      const tickR = radii[1];
      ctx.strokeStyle = `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, ${baseAlpha * 1.1})`;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      for (let deg = 0; deg < 360; deg += 15) {
        const rad = (deg * Math.PI) / 180;
        const len = deg % 45 === 0 ? 7 : 3.5;
        ctx.moveTo(
          cx + Math.cos(rad) * (tickR - len),
          cy + Math.sin(rad) * (tickR - len),
        );
        ctx.lineTo(
          cx + Math.cos(rad) * (tickR + len * 0.45),
          cy + Math.sin(rad) * (tickR + len * 0.45),
        );
      }
      ctx.stroke();

      // Delicate meridian / ecliptic hairlines fading out toward edges
      const lineGradH = ctx.createLinearGradient(
        cx - maxR * 1.2,
        cy,
        cx + maxR * 1.2,
        cy,
      );
      lineGradH.addColorStop(
        0,
        `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, 0)`,
      );
      lineGradH.addColorStop(
        0.5,
        `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, ${baseAlpha * 0.8})`,
      );
      lineGradH.addColorStop(
        1,
        `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, 0)`,
      );
      ctx.strokeStyle = lineGradH;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(cx - maxR * 1.2, cy);
      ctx.lineTo(cx + maxR * 1.2, cy);
      ctx.stroke();

      const lineGradV = ctx.createLinearGradient(
        cx,
        cy - maxR,
        cx,
        cy + maxR,
      );
      lineGradV.addColorStop(
        0,
        `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, 0)`,
      );
      lineGradV.addColorStop(
        0.5,
        `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, ${baseAlpha * 0.7})`,
      );
      lineGradV.addColorStop(
        1,
        `rgba(${strokeBase[0]}, ${strokeBase[1]}, ${strokeBase[2]}, 0)`,
      );
      ctx.strokeStyle = lineGradV;
      ctx.beginPath();
      ctx.moveTo(cx, cy - maxR);
      ctx.lineTo(cx, cy + maxR);
      ctx.stroke();

      ctx.restore();
    };

    // Layer 0: Base Sky Gradient + Milky Way Nebula Wash + Polar Astrolabe (static per resize/theme)
    const drawBaseLayer = () => {
      const isLight = theme === "light";
      const skyGrad = baseCtx.createLinearGradient(0, 0, 0, height);
      if (isLight) {
        skyGrad.addColorStop(0, "#fbf9f3");
        skyGrad.addColorStop(0.58, "#f3eee4");
        skyGrad.addColorStop(1, "#e9eff7");
      } else {
        skyGrad.addColorStop(0, "#02040a");
        skyGrad.addColorStop(0.56, "#050914");
        skyGrad.addColorStop(1, "#071020");
      }
      baseCtx.fillStyle = skyGrad;
      baseCtx.fillRect(0, 0, width, height);

      if (!isLight) {
        baseCtx.save();
        baseCtx.translate(width * 0.5, height * 0.44);
        baseCtx.rotate((-22 * Math.PI) / 180);
        const bandLen = Math.hypot(width, height) * 0.65;
        const bandThick = Math.min(width, height) * 0.26;
        const mwGrad = baseCtx.createRadialGradient(0, 0, 0, 0, 0, bandLen);
        mwGrad.addColorStop(0, "rgba(30, 58, 138, 0.11)");
        mwGrad.addColorStop(0.45, "rgba(23, 45, 102, 0.06)");
        mwGrad.addColorStop(1, "rgba(2, 4, 10, 0)");
        baseCtx.scale(1, bandThick / bandLen);
        baseCtx.fillStyle = mwGrad;
        baseCtx.beginPath();
        baseCtx.arc(0, 0, bandLen, 0, Math.PI * 2);
        baseCtx.fill();
        baseCtx.restore();
      }

      drawAstrolabe(baseCtx, isLight);
    };

    const drawPlanetaryHorizon = (ctx, isLight) => {
      const planetR = Math.max(width * 1.48, height * 1.85);
      const crestY = height - Math.min(height * 0.085, 74);
      const cx = width * 0.5;
      const cy = crestY + planetR;

      ctx.save();
      if (isLight) {
        const atmoGrad = ctx.createRadialGradient(
          cx,
          cy,
          planetR - 6,
          cx,
          cy,
          planetR + Math.min(height * 0.24, 190),
        );
        atmoGrad.addColorStop(0, "rgba(232, 198, 142, 0.26)");
        atmoGrad.addColorStop(0.22, "rgba(143, 168, 204, 0.16)");
        atmoGrad.addColorStop(0.6, "rgba(173, 194, 224, 0.06)");
        atmoGrad.addColorStop(1, "rgba(233, 239, 247, 0)");
        ctx.fillStyle = atmoGrad;
        ctx.fillRect(0, height * 0.55, width, height * 0.45);

        ctx.beginPath();
        ctx.arc(cx, cy, planetR, Math.PI * 1.15, Math.PI * 1.85);
        ctx.strokeStyle = "rgba(122, 148, 186, 0.24)";
        ctx.lineWidth = 1.1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, planetR, Math.PI * 1.12, Math.PI * 1.88);
        ctx.lineTo(width, height + 4);
        ctx.lineTo(0, height + 4);
        ctx.closePath();
        const limbFill = ctx.createLinearGradient(0, crestY, 0, height);
        limbFill.addColorStop(0, "rgba(236, 231, 221, 0.88)");
        limbFill.addColorStop(1, "rgba(229, 225, 217, 0.98)");
        ctx.fillStyle = limbFill;
        ctx.fill();

        ctx.restore();
        return;
      }

      // Dark mode: Curved Planetary Horizon Atmospheric Rim occluding flowing distant stars
      const atmoHeight = Math.min(height * 0.34, 280);
      const atmoGrad = ctx.createRadialGradient(
        cx,
        cy,
        planetR - 4,
        cx,
        cy,
        planetR + atmoHeight,
      );
      atmoGrad.addColorStop(0, "rgba(186, 230, 253, 0.42)");
      atmoGrad.addColorStop(0.06, "rgba(56, 189, 248, 0.30)");
      atmoGrad.addColorStop(0.24, "rgba(29, 78, 216, 0.22)");
      atmoGrad.addColorStop(0.55, "rgba(15, 36, 92, 0.08)");
      atmoGrad.addColorStop(1, "rgba(2, 4, 10, 0)");

      ctx.fillStyle = atmoGrad;
      ctx.fillRect(
        0,
        Math.max(0, crestY - atmoHeight),
        width,
        height - Math.max(0, crestY - atmoHeight),
      );

      // Opaque dark planetary silhouette limb so flowing galaxy stars pass realistically behind it
      ctx.beginPath();
      ctx.arc(cx, cy, planetR, Math.PI * 1.12, Math.PI * 1.88);
      ctx.lineTo(width + 4, height + 4);
      ctx.lineTo(-4, height + 4);
      ctx.closePath();
      const limbGrad = ctx.createLinearGradient(0, crestY, 0, height);
      limbGrad.addColorStop(0, "#030712");
      limbGrad.addColorStop(0.45, "#02040a");
      limbGrad.addColorStop(1, "#010207");
      ctx.fillStyle = limbGrad;
      ctx.fill();

      // Whisper-bright atmospheric crest hairline along the limb
      const rimGrad = ctx.createLinearGradient(width * 0.08, 0, width * 0.92, 0);
      rimGrad.addColorStop(0, "rgba(29, 78, 216, 0.04)");
      rimGrad.addColorStop(0.22, "rgba(56, 189, 248, 0.26)");
      rimGrad.addColorStop(0.5, "rgba(186, 230, 253, 0.52)");
      rimGrad.addColorStop(0.78, "rgba(56, 189, 248, 0.26)");
      rimGrad.addColorStop(1, "rgba(29, 78, 216, 0.04)");

      ctx.beginPath();
      ctx.arc(cx, cy, planetR + 0.5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, planetR + 3.5, Math.PI * 1.18, Math.PI * 1.82);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.restore();
    };

    const drawWarpBurst = (ctx, now, isLight) => {
      if (!warp.active) return;
      const t = (now - warp.startTime) / warp.duration;
      if (t >= 1) {
        warp.active = false;
        return;
      }
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      const maxDim = Math.hypot(width, height);
      const [r, g, b] = warp.rgb;

      ctx.save();
      ctx.globalCompositeOperation = isLight ? "source-over" : "lighter";

      for (const ray of warpRays) {
        const inner =
          (ray.startDist + easeOut * ray.speed * 0.58) * maxDim * 0.52;
        const outer =
          inner + ray.length * (0.35 + easeOut * 1.25) * maxDim * 0.42;
        const x1 = warp.cx + Math.cos(ray.angle) * inner;
        const y1 = warp.cy + Math.sin(ray.angle) * inner;
        const x2 = warp.cx + Math.cos(ray.angle) * outer;
        const y2 = warp.cy + Math.sin(ray.angle) * outer;

        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        const alpha = ray.alpha * fade * (isLight ? 0.42 : 0.72);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
        grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${alpha})`);
        grad.addColorStop(
          1,
          isLight
            ? `rgba(51, 86, 138, ${alpha * 0.9})`
            : `rgba(240, 249, 255, ${alpha})`,
        );

        ctx.strokeStyle = grad;
        ctx.lineWidth = ray.width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      const coreR = maxDim * (0.1 + easeOut * 0.25);
      const flash = ctx.createRadialGradient(
        warp.cx,
        warp.cy,
        0,
        warp.cx,
        warp.cy,
        coreR,
      );
      flash.addColorStop(
        0,
        `rgba(${r}, ${g}, ${b}, ${fade * (isLight ? 0.16 : 0.24)})`,
      );
      flash.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = flash;
      ctx.fillRect(0, 0, width, height);

      ctx.restore();
    };

    // Layer 2: Transparent foreground canvas (Horizon Limb + Meteor + Grain + Warp Burst)
    const drawFgFrame = (now) => {
      const isLight = theme === "light";
      fgCtx.clearRect(0, 0, width, height);

      if (!isLight && !reducedMotion && meteor.active) {
        const p = meteor.age / meteor.duration;
        const headX = meteor.x + meteor.vx * meteor.age;
        const headY = meteor.y + meteor.vy * meteor.age;
        const tailLen = 95;
        const speed = Math.hypot(meteor.vx, meteor.vy) || 1;
        const tailX = headX - (meteor.vx / speed) * tailLen;
        const tailY = headY - (meteor.vy / speed) * tailLen;
        const alpha = Math.sin(Math.min(1, p) * Math.PI) * 0.72;

        const mGrad = fgCtx.createLinearGradient(tailX, tailY, headX, headY);
        mGrad.addColorStop(0, "rgba(186, 230, 253, 0)");
        mGrad.addColorStop(1, `rgba(224, 242, 254, ${alpha})`);
        fgCtx.strokeStyle = mGrad;
        fgCtx.lineWidth = 1.15;
        fgCtx.lineCap = "round";
        fgCtx.beginPath();
        fgCtx.moveTo(tailX, tailY);
        fgCtx.lineTo(headX, headY);
        fgCtx.stroke();
      }

      drawPlanetaryHorizon(fgCtx, isLight);

      if (grainPattern) {
        fgCtx.save();
        fgCtx.globalAlpha = isLight ? 0.014 : 0.025;
        fgCtx.fillStyle = grainPattern;
        fgCtx.fillRect(0, 0, width, height);
        fgCtx.restore();
      }

      drawWarpBurst(fgCtx, now, isLight);
    };

    const resize = () => {
      const rect = baseCanvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width || window.innerWidth));
      height = Math.max(1, Math.round(rect.height || window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      baseCanvas.width = Math.round(width * dpr);
      baseCanvas.height = Math.round(height * dpr);
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      fgCanvas.width = Math.round(width * dpr);
      fgCanvas.height = Math.round(height * dpr);
      fgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      drawBaseLayer();
      drawFgFrame(performance.now());
    };

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      if (!reducedMotion && theme !== "light") {
        if (meteor.active) {
          meteor.age += dt;
          if (meteor.age >= meteor.duration) {
            meteor.active = false;
            meteor.nextAt = elapsed + 5.5 + Math.random() * 6.5;
          }
        } else if (elapsed >= meteor.nextAt) {
          meteor.active = true;
          meteor.age = 0;
          meteor.duration = 0.75 + Math.random() * 0.45;
          meteor.x = width * (0.15 + Math.random() * 0.65);
          meteor.y = height * (0.06 + Math.random() * 0.24);
          const dir = Math.random() > 0.3 ? 1 : -1;
          meteor.vx = dir * (280 + Math.random() * 140);
          meteor.vy = 115 + Math.random() * 75;
        }
      }

      drawFgFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      window.cancelAnimationFrame(rafId);
      if (reducedMotion) {
        drawFgFrame(performance.now());
      } else {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleThemeChange = () => {
      const next = getTheme();
      if (next !== theme) {
        theme = next;
        drawBaseLayer();
        drawFgFrame(performance.now());
      }
    };

    const handleMotionChange = (event) => {
      reducedMotion = event.matches;
      startLoop();
    };

    const handleWarp = (event) => {
      if (reducedMotion) return;
      const detail = event?.detail || {};
      warp.active = true;
      warp.startTime = performance.now();
      warp.cx = typeof detail.x === "number" ? detail.x : width * 0.5;
      warp.cy = typeof detail.y === "number" ? detail.y : height * 0.46;
      warp.rgb = parseHexToRgb(detail.color);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(baseCanvas);
    resize();

    const themeObserver = new MutationObserver(handleThemeChange);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    reducedMotionQuery.addEventListener("change", handleMotionChange);
    window.addEventListener("friends:warp", handleWarp);

    startLoop();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      window.removeEventListener("friends:warp", handleWarp);
    };
  }, []);

  return (
    <div className="friends-horizon-backdrop" aria-hidden="true">
      <canvas
        ref={baseCanvasRef}
        className="friends-horizon-canvas friends-horizon-base"
      />
      <div className="friends-galaxy-layer">
        <FriendGalaxy />
      </div>
      <canvas
        ref={fgCanvasRef}
        className="friends-horizon-canvas friends-horizon-fg"
      />
    </div>
  );
}

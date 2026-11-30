import { useEffect, useRef } from "react";

const RING_TILT = -0.21;
const GYRO_TILT = 0.28;
const ELLIPSE_Y_RATIO = 0.36;
const GYRO_Y_RATIO = 0.42;

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 1.85;

function getTheme() {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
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

function ellipsePoint(rx, ry, theta, tilt) {
  const lx = rx * Math.cos(theta);
  const ly = ry * Math.sin(theta);
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  return {
    x: lx * cosT - ly * sinT,
    y: lx * sinT + ly * cosT,
  };
}

function createSeededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createRingDust() {
  const rand = createSeededRandom(440912);
  const dust = [];
  for (let i = 0; i < 126; i++) {
    const ringIndex = i % 3;
    // Bias dust slightly toward front lit quadrants (0..PI) for airy shimmer
    const frontBiased = rand() < 0.72;
    const theta = frontBiased ? rand() * Math.PI : Math.PI + rand() * Math.PI;
    dust.push({
      ringIndex,
      theta,
      radialJitter: (rand() - 0.5) * 6.5,
      size: 0.42 + rand() * 0.42,
      speed: (0.022 + rand() * 0.036) * (ringIndex === 1 ? -1 : 1),
      phase: rand() * Math.PI * 2,
      twinkleRate: 0.9 + rand() * 1.4,
      alpha: 0.24 + rand() * 0.44,
    });
  }
  return dust;
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getRingRadii(width, height) {
  const narrow = width < 640;
  const baseR = narrow
    ? Math.min(width * 0.43, height * 0.36)
    : Math.min(width * 0.41, height * 0.56, 330);
  const r1 = Math.max(76, baseR * 0.49);
  const r2 = Math.max(118, baseR * 0.75);
  const r3 = Math.max(158, baseR * 1.0);
  const gyroR = Math.max(42, baseR * 0.24);
  return {
    baseR,
    rings: [r1, r2, r3],
    gyroR,
    narrow,
  };
}

function computeFriendSlots(friends, width, height) {
  const { rings, narrow } = getRingRadii(width, height);
  const count = friends.length;

  // Curated balanced orbital placements for <= 3 friends so the sky feels composed
  const curated = [
    { ringIndex: 1, theta: -0.58 }, // upper-right middle ring
    { ringIndex: 2, theta: 2.72 },  // lower-left outer ring
    { ringIndex: 0, theta: 0.62 },  // front-right inner ring
  ];

  const slots = friends.map((friend, i) => {
    let ringIndex;
    let theta;
    if (count <= 3) {
      ringIndex = curated[i].ringIndex;
      theta = curated[i].theta;
    } else {
      ringIndex = i % 3;
      const golden = i * 2.399963229728653;
      const jitter = ((hashString(friend.id || friend.name || String(i)) % 100) / 100 - 0.5) * 0.18;
      theta = golden + jitter;
    }

    const rx = rings[ringIndex];
    const ry = rx * ELLIPSE_Y_RATIO;
    const pt = ellipsePoint(rx, ry, theta, RING_TILT);

    return {
      id: friend.id || `${friend.name}-${i}`,
      friend,
      ringIndex,
      theta,
      homeX: pt.x,
      homeY: pt.y,
      radius: narrow ? 19 : 22,
    };
  });

  // For larger friend sets, apply gentle repulsion so stars never overlap
  if (count > 3) {
    const minDist = narrow ? 54 : 68;
    for (let iter = 0; iter < 14; iter++) {
      for (let a = 0; a < slots.length; a++) {
        for (let b = a + 1; b < slots.length; b++) {
          const dx = slots[b].homeX - slots[a].homeX;
          const dy = slots[b].homeY - slots[a].homeY;
          const dist = Math.hypot(dx, dy) || 0.001;
          if (dist < minDist) {
            const push = (minDist - dist) * 0.35;
            const nx = dx / dist;
            const ny = dy / dist;
            slots[a].homeX -= nx * push;
            slots[a].homeY -= ny * push;
            slots[b].homeX += nx * push;
            slots[b].homeY += ny * push;
          }
        }
        // Also keep clear of owner center
        const cd = Math.hypot(slots[a].homeX, slots[a].homeY) || 0.001;
        const ownerClear = narrow ? 62 : 76;
        if (cd < ownerClear) {
          slots[a].homeX = (slots[a].homeX / cd) * ownerClear;
          slots[a].homeY = (slots[a].homeY / cd) * ownerClear;
        }
      }
    }
  }

  return slots;
}

export default function ConstellationStage({
  owner,
  friends = [],
  selectedId = null,
  onSelectFriend,
  onOpenForge,
  pulseNonce = 0,
}) {
  const canvasRef = useRef(null);

  // Sync latest props into refs so RAF never needs to restart on state changes
  const propsRef = useRef({ owner, friends, selectedId, onSelectFriend, onOpenForge });
  propsRef.current = { owner, friends, selectedId, onSelectFriend, onOpenForge };

  const triggerPulseRef = useRef(null);
  const syncNodesRef = useRef(null);
  const focusSelectedRef = useRef(null);
  const requestRenderRef = useRef(null);

  useEffect(() => {
    if (pulseNonce > 0 && triggerPulseRef.current) {
      triggerPulseRef.current();
    }
  }, [pulseNonce]);

  useEffect(() => {
    if (syncNodesRef.current) {
      syncNodesRef.current(friends, owner);
    }
  }, [friends, owner]);

  useEffect(() => {
    if (focusSelectedRef.current) {
      focusSelectedRef.current(selectedId);
    }
    if (requestRenderRef.current) {
      requestRenderRef.current();
    }
  }, [selectedId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    let width = canvas.clientWidth || 960;
    let height = canvas.clientHeight || 540;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let theme = getTheme();

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = reducedMotionQuery.matches;

    // Camera in world space (origin = owner center)
    const camera = {
      x: 0,
      y: 0,
      zoom: 1,
      targetX: 0,
      targetY: 0,
      targetZoom: 1,
    };

    // Avatar image cache keyed by src
    const imageCache = new Map();
    const preloadAvatar = (src) => {
      if (!src || imageCache.has(src)) return;
      const entry = { img: null, status: "loading" };
      imageCache.set(src, entry);
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.onload = () => {
        entry.img = img;
        entry.status = "loaded";
        requestRender();
      };
      img.onerror = () => {
        entry.status = "error";
        requestRender();
      };
      img.src = src;
    };

    // Per-ring animation state
    const ringState = [
      { awaken: 0, flare: 0, glintTheta: 0.4, glintSpeed: 0.22 },
      { awaken: 0, flare: 0, glintTheta: 2.1, glintSpeed: -0.17 },
      { awaken: 0, flare: 0, glintTheta: 4.5, glintSpeed: 0.14 },
    ];
    const dustParticles = createRingDust();

    // Uncharted orbital micro-markers (shown when friends.length <= 3)
    const unchartedMarkers = [
      { ringIndex: 0, theta: -2.18, phase: 0.6 },
      { ringIndex: 1, theta: 1.48, phase: 2.1 },
      { ringIndex: 2, theta: -1.32, phase: 3.8 },
      { ringIndex: 2, theta: 0.34, phase: 5.0 },
    ];

    // Node physics state keyed by friend.id
    let nodes = [];
    const nodePhysics = new Map();

    const syncNodes = (nextFriends = [], nextOwner) => {
      if (nextOwner?.avatar) preloadAvatar(nextOwner.avatar);
      for (const f of nextFriends) {
        if (f?.avatar) preloadAvatar(f.avatar);
      }

      const slots = computeFriendSlots(nextFriends, width, height);
      const activeIds = new Set();

      nodes = slots.map((slot) => {
        activeIds.add(slot.id);
        let phys = nodePhysics.get(slot.id);
        if (!phys) {
          phys = {
            x: slot.homeX,
            y: slot.homeY,
            vx: 0,
            vy: 0,
            flare: 0,
            hover: 0,
          };
          nodePhysics.set(slot.id, phys);
        }
        return { ...slot, phys };
      });

      for (const key of nodePhysics.keys()) {
        if (!activeIds.has(key)) nodePhysics.delete(key);
      }
      requestRender();
    };
    syncNodesRef.current = syncNodes;

    // Expanding gravitational pulse waves & Bezier photon sparks
    const pulses = [];
    const sparks = [];

    const triggerPulse = () => {
      const { rings } = getRingRadii(width, height);
      pulses.push({
        radius: 16,
        maxRadius: rings[2] * 1.42,
        speed: 310,
        alpha: 0.85,
        hitRings: new Set(),
        hitNodes: new Set(),
      });

      // Fire glowing photon sparks along quadratic Bezier tethers from owner to each friend
      for (const node of nodes) {
        sparks.push({
          targetId: node.id,
          t: 0,
          speed: 0.95 + Math.random() * 0.35,
          color: node.friend.color || "#7dd3fc",
        });
      }
      requestRender();
    };
    triggerPulseRef.current = triggerPulse;

    const getBeaconWorldPos = () => {
      const { rings, narrow } = getRingRadii(width, height);
      const y = narrow
        ? Math.min(height * 0.36, rings[2] * ELLIPSE_Y_RATIO + 98)
        : Math.min(height * 0.38, rings[2] * ELLIPSE_Y_RATIO + 94);
      return { x: 0, y, radius: narrow ? 20 : 21 };
    };

    const getStageCenter = () => ({
      cx: width * 0.5,
      cy: height * 0.44,
    });

    const worldToScreen = (wx, wy) => {
      const { cx, cy } = getStageCenter();
      return {
        x: cx + (wx - camera.x) * camera.zoom,
        y: cy + (wy - camera.y) * camera.zoom,
      };
    };

    const screenToWorld = (sx, sy) => {
      const { cx, cy } = getStageCenter();
      return {
        x: (sx - cx) / camera.zoom + camera.x,
        y: (sy - cy) / camera.zoom + camera.y,
      };
    };

    const focusSelected = (id) => {
      if (!id) return;
      const target = nodes.find((n) => n.id === id);
      if (!target) return;
      // Bias slightly away from telemetry card (right on desktop, bottom on mobile)
      const isMobile = width <= 700;
      const offsetX = isMobile ? 0 : 90 / camera.targetZoom;
      const offsetY = isMobile ? 55 / camera.targetZoom : 0;
      camera.targetX = clamp(target.homeX * 0.48 + offsetX, -width * 0.32, width * 0.32);
      camera.targetY = clamp(target.homeY * 0.48 + offsetY, -height * 0.28, height * 0.28);
      if (reducedMotion) {
        camera.x = camera.targetX;
        camera.y = camera.targetY;
      }
    };
    focusSelectedRef.current = focusSelected;

    // Pointer interaction state
    const pointer = {
      active: false,
      id: null,
      mode: "none", // "none" | "pan" | "drag-node" | "owner" | "beacon"
      downX: 0,
      downY: 0,
      lastX: 0,
      lastY: 0,
      moved: false,
      dragNodeId: null,
      hoverType: "none", // "none" | "owner" | "friend" | "beacon"
      hoverId: null,
      isTouch: false,
    };

    const hitTest = (sx, sy, isTouch) => {
      const world = screenToWorld(sx, sy);
      const pad = isTouch ? 15 : 10;

      // 1. Check friend nodes (top-most first: selected first, then reverse order)
      const ordered = [...nodes].sort((a, b) => {
        const aSel = a.id === propsRef.current.selectedId ? 1 : 0;
        const bSel = b.id === propsRef.current.selectedId ? 1 : 0;
        return bSel - aSel;
      });
      for (const node of ordered) {
        const hitR = Math.max(node.radius + pad, isTouch ? 32 : 28) / camera.zoom;
        if (Math.hypot(world.x - node.phys.x, world.y - node.phys.y) <= hitR) {
          return { type: "friend", node };
        }
      }

      // 2. Check owner star
      const ownerR = (width < 640 ? 23 : 26) + pad;
      if (Math.hypot(world.x, world.y) <= ownerR / camera.zoom) {
        return { type: "owner" };
      }

      // 3. Check "+ 点亮你的星" sky beacon
      const beacon = getBeaconWorldPos();
      const beaconHitR = Math.max(beacon.radius + pad + 4, isTouch ? 34 : 30) / camera.zoom;
      if (Math.hypot(world.x - beacon.x, world.y - beacon.y) <= beaconHitR) {
        return { type: "beacon" };
      }

      return { type: "none" };
    };

    // Drawing helpers
    const drawCircleAvatar = (x, y, radius, avatarSrc, name, accentHex, isLight, isOwner, emphasis) => {
      const [r, g, b] = parseHexToRgb(accentHex || (isOwner ? "#93c5fd" : "#7dd3fc"));

      ctx.save();
      // Soft celestial aura
      const auraR = radius * (isOwner ? 2.4 : 2.0 + emphasis * 0.45);
      const aura = ctx.createRadialGradient(x, y, radius * 0.5, x, y, auraR);
      if (isLight) {
        aura.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.22 + emphasis * 0.14})`);
        aura.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${0.08 + emphasis * 0.06})`);
        aura.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      } else {
        aura.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.32 + emphasis * 0.22})`);
        aura.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${0.11 + emphasis * 0.08})`);
        aura.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      }
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(x, y, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Clipped circular avatar or fallback monogram
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const cached = avatarSrc ? imageCache.get(avatarSrc) : null;
      if (cached && cached.status === "loaded" && cached.img && cached.img.naturalWidth > 0) {
        const img = cached.img;
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        const side = Math.min(iw, ih);
        const sx = (iw - side) * 0.5;
        const sy = (ih - side) * 0.5;
        ctx.drawImage(img, sx, sy, side, side, x - radius, y - radius, radius * 2, radius * 2);
      } else {
        const bgGrad = ctx.createRadialGradient(
          x - radius * 0.25,
          y - radius * 0.25,
          0,
          x,
          y,
          radius * 1.1,
        );
        if (isLight) {
          bgGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.34)`);
          bgGrad.addColorStop(1, "rgba(241, 245, 252, 0.96)");
        } else {
          bgGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.42)`);
          bgGrad.addColorStop(1, "rgba(11, 18, 34, 0.96)");
        }
        ctx.fillStyle = bgGrad;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

        const initial = (name || "★").trim().slice(0, 1).toUpperCase();
        ctx.fillStyle = isLight ? "#1e3a5f" : "#f0f9ff";
        ctx.font = `600 ${Math.round(radius * 0.88)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(initial, x, y + 1);
      }
      ctx.restore();

      // Crisp orbital rim around portrait
      ctx.beginPath();
      ctx.arc(x, y, radius + 0.6, 0, Math.PI * 2);
      ctx.strokeStyle = isLight
        ? `rgba(${r}, ${g}, ${b}, ${0.52 + emphasis * 0.35})`
        : `rgba(${Math.min(255, r + 50)}, ${Math.min(255, g + 50)}, ${Math.min(255, b + 40)}, ${
            0.48 + emphasis * 0.42
          })`;
      ctx.lineWidth = isOwner ? 1.5 : 1.15 + emphasis * 0.55;
      ctx.stroke();

      ctx.restore();
    };

    const drawStarLabel = (x, y, name, isLight, emphasis, isPreview) => {
      if (!name) return;
      ctx.save();
      ctx.font = `${emphasis > 0.35 ? 600 : 500} 12px -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const label = isPreview ? `✦ ${name}` : name;

      if (isLight) {
        ctx.shadowColor = "rgba(251, 249, 243, 0.92)";
        ctx.shadowBlur = 6;
        ctx.fillStyle = emphasis > 0.3 ? "#142640" : "rgba(35, 58, 87, 0.84)";
      } else {
        ctx.shadowColor = "rgba(2, 6, 16, 0.92)";
        ctx.shadowBlur = 8;
        ctx.fillStyle = emphasis > 0.3 ? "#f0f9ff" : "rgba(216, 229, 248, 0.82)";
      }
      ctx.fillText(label, x, y);
      ctx.restore();
    };

    // Draw one half of a whisper-fine backlit 3D-tilted ring
    // half: "back" (PI..2PI) or "front" (0..PI)
    const drawTiltedRingHalf = (rx, ry, tilt, half, state, isLight, isGyro = false) => {
      const startAngle = half === "back" ? Math.PI : 0;
      const endAngle = half === "back" ? Math.PI * 2 : Math.PI;
      const awaken = state ? state.awaken : 0;
      const flare = state ? state.flare : 0;

      ctx.save();
      ctx.rotate(tilt);

      // Directional backlit gradient from dark back side (-ry) to lit front crest (+ry)
      const grad = ctx.createLinearGradient(-rx * 0.22, -ry, rx * 0.18, ry);

      const backAlpha = clamp((isGyro ? 0.045 : 0.058) + awaken * 0.1 + flare * 0.18, 0, 0.85);
      const midAlpha = clamp((isGyro ? 0.1 : 0.15) + awaken * 0.18 + flare * 0.26, 0, 0.9);
      const crestAlpha = clamp((isGyro ? 0.24 : 0.33) + awaken * 0.3 + flare * 0.35, 0, 0.95);

      if (isLight) {
        grad.addColorStop(0, `rgba(51, 86, 138, ${backAlpha})`);
        grad.addColorStop(0.48, `rgba(51, 86, 138, ${midAlpha})`);
        grad.addColorStop(0.86, `rgba(42, 74, 124, ${crestAlpha})`);
        grad.addColorStop(1, `rgba(30, 58, 109, ${crestAlpha * 1.05})`);
      } else {
        grad.addColorStop(0, `rgba(147, 197, 253, ${backAlpha})`);
        grad.addColorStop(0.48, `rgba(147, 197, 253, ${midAlpha})`);
        grad.addColorStop(0.86, `rgba(186, 230, 253, ${crestAlpha})`);
        grad.addColorStop(1, `rgba(224, 242, 254, ${crestAlpha * 1.06})`);
      }

      // 1. Narrow airy scattering halo (2.4px at low alpha, never heavy neon)
      const haloGrad = ctx.createLinearGradient(0, -ry, 0, ry);
      const haloPeak = clamp(0.06 + awaken * 0.08 + flare * 0.12, 0, 0.32);
      if (isLight) {
        haloGrad.addColorStop(0, "rgba(51, 86, 138, 0)");
        haloGrad.addColorStop(0.65, `rgba(51, 86, 138, ${haloPeak * 0.45})`);
        haloGrad.addColorStop(1, `rgba(51, 86, 138, ${haloPeak})`);
      } else {
        haloGrad.addColorStop(0, "rgba(147, 197, 253, 0)");
        haloGrad.addColorStop(0.6, `rgba(147, 197, 253, ${haloPeak * 0.5})`);
        haloGrad.addColorStop(1, `rgba(186, 230, 253, ${haloPeak})`);
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, startAngle, endAngle);
      ctx.strokeStyle = haloGrad;
      ctx.lineWidth = (isGyro ? 2.0 : 2.4) / camera.zoom;
      ctx.stroke();

      // 2. Crisp hairline core (0.8px - 1.05px)
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, startAngle, endAngle);
      ctx.strokeStyle = grad;
      ctx.lineWidth = (isGyro ? 0.8 : 0.96 + awaken * 0.16) / camera.zoom;
      ctx.stroke();

      // 3. Slow, understated traveling light-glint sweep along the ring
      if (state && !reducedMotion) {
        const theta = ((state.glintTheta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const inThisHalf = half === "front" ? theta >= 0 && theta <= Math.PI : theta > Math.PI;
        if (inThisHalf) {
          const span = 0.28 + awaken * 0.14;
          const a0 = Math.max(startAngle, theta - span);
          const a1 = Math.min(endAngle, theta + span);
          if (a1 > a0) {
            const p0 = { x: rx * Math.cos(a0), y: ry * Math.sin(a0) };
            const p1 = { x: rx * Math.cos(a1), y: ry * Math.sin(a1) };
            const gGrad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
            const glintAlpha = clamp(
              (half === "front" ? 0.28 : 0.12) + awaken * 0.26 + flare * 0.25,
              0,
              0.78,
            );
            const rgb = isLight ? "42, 74, 124" : "224, 242, 254";
            gGrad.addColorStop(0, `rgba(${rgb}, 0)`);
            gGrad.addColorStop(0.5, `rgba(${rgb}, ${glintAlpha})`);
            gGrad.addColorStop(1, `rgba(${rgb}, 0)`);

            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, a0, a1);
            ctx.strokeStyle = gGrad;
            ctx.lineWidth = (1.35 + awaken * 0.45) / camera.zoom;
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }
      }

      ctx.restore();
    };

    const drawRingDustHalf = (rings, half, t, isLight) => {
      ctx.save();
      ctx.rotate(RING_TILT);

      for (const p of dustParticles) {
        const theta = (((p.theta + (reducedMotion ? 0 : t * p.speed)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const isFront = theta <= Math.PI;
        if ((half === "front") !== isFront) continue;

        const rx = rings[p.ringIndex] + p.radialJitter;
        const ry = rx * ELLIPSE_Y_RATIO;
        const x = rx * Math.cos(theta);
        const y = ry * Math.sin(theta);

        // Concentrate luminosity on the lit front quadrants
        const sinVal = Math.sin(theta);
        const lightWeight = isFront ? 0.35 + 0.65 * Math.sin(theta) : 0.14 + 0.12 * (1 + sinVal);
        const twinkle = reducedMotion ? 0.8 : 0.52 + 0.48 * Math.sin(t * p.twinkleRate + p.phase);
        const awaken = ringState[p.ringIndex].awaken;
        const alpha = p.alpha * lightWeight * twinkle * (1 + awaken * 0.85) * (isLight ? 0.68 : 1);

        ctx.fillStyle = isLight
          ? `rgba(51, 86, 138, ${clamp(alpha, 0, 0.72)})`
          : `rgba(219, 238, 255, ${clamp(alpha, 0, 0.85)})`;
        ctx.beginPath();
        ctx.arc(x, y, p.size / Math.sqrt(camera.zoom), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawUnchartedMarkers = (rings, t, isLight) => {
      if (nodes.length > 3) return;
      ctx.save();
      for (const m of unchartedMarkers) {
        const rx = rings[m.ringIndex];
        const ry = rx * ELLIPSE_Y_RATIO;
        const pt = ellipsePoint(rx, ry, m.theta, RING_TILT);
        const pulse = reducedMotion ? 0.75 : 0.55 + 0.45 * Math.sin(t * 1.1 + m.phase);
        const alpha = (isLight ? 0.24 : 0.28) * pulse;

        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.strokeStyle = isLight
          ? `rgba(51, 86, 138, ${alpha})`
          : `rgba(186, 230, 253, ${alpha})`;
        ctx.lineWidth = 0.8 / camera.zoom;

        // Tiny orbital diamond marker
        const s = 2.6 / camera.zoom;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s, 0);
        ctx.closePath();
        ctx.stroke();

        ctx.restore();
      }
      ctx.restore();
    };

    const drawTether = (node, isLight, isActive, isDragged) => {
      const [r, g, b] = parseHexToRgb(node.friend.color || "#7dd3fc");
      const sx = 0;
      const sy = 0;
      const ex = node.phys.x;
      const ey = node.phys.y;

      // Quadratic Bezier control point slightly bowed perpendicular to chord
      const mx = (sx + ex) * 0.5;
      const my = (sy + ey) * 0.5;
      const dx = ex - sx;
      const dy = ey - sy;
      const bend = isDragged ? 0.14 : 0.1;
      const cx = mx - dy * bend;
      const cy = my + dx * bend;

      const grad = ctx.createLinearGradient(sx, sy, ex, ey);
      const baseAlpha = isDragged ? 0.55 : isActive ? 0.36 : 0.12;
      if (isLight) {
        grad.addColorStop(0, `rgba(51, 86, 138, ${baseAlpha * 0.45})`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${baseAlpha})`);
      } else {
        grad.addColorStop(0, `rgba(147, 197, 253, ${baseAlpha * 0.4})`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${baseAlpha})`);
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.strokeStyle = grad;
      ctx.lineWidth = (isDragged ? 1.35 : isActive ? 1.05 : 0.75) / camera.zoom;
      if (node.friend.isPreview) ctx.setLineDash([4 / camera.zoom, 4 / camera.zoom]);
      ctx.stroke();
      ctx.setLineDash([]);

      // If dragged away from orbital home, draw faint elastic return filament to home slot
      if (isDragged) {
        ctx.beginPath();
        ctx.moveTo(node.homeX, node.homeY);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = isLight
          ? `rgba(${r}, ${g}, ${b}, 0.25)`
          : `rgba(${r}, ${g}, ${b}, 0.28)`;
        ctx.lineWidth = 0.7 / camera.zoom;
        ctx.setLineDash([3 / camera.zoom, 4 / camera.zoom]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
      return { sx, sy, cx, cy, ex, ey };
    };

    const drawBeaconNode = (t, isLight) => {
      const beacon = getBeaconWorldPos();
      const hovered = pointer.hoverType === "beacon";
      const breathe = reducedMotion ? 0.75 : 0.68 + 0.32 * Math.sin(t * 2.1);
      const r = beacon.radius;

      ctx.save();
      ctx.translate(beacon.x, beacon.y);

      // Soft organic pulse aura
      const auraR = r * (hovered ? 2.2 : 1.75 + breathe * 0.2);
      const aura = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, auraR);
      if (isLight) {
        aura.addColorStop(0, `rgba(51, 86, 138, ${hovered ? 0.16 : 0.08 * breathe})`);
        aura.addColorStop(1, "rgba(51, 86, 138, 0)");
      } else {
        aura.addColorStop(0, `rgba(125, 211, 252, ${hovered ? 0.24 : 0.13 * breathe})`);
        aura.addColorStop(1, "rgba(125, 211, 252, 0)");
      }
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dark/paper core disk so dashed ring reads crisply
      ctx.fillStyle = isLight
        ? hovered
          ? "rgba(255, 252, 247, 0.88)"
          : "rgba(255, 252, 247, 0.65)"
        : hovered
          ? "rgba(15, 28, 52, 0.82)"
          : "rgba(7, 13, 26, 0.62)";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Organic slowly rotating dashed ring
      ctx.save();
      if (!reducedMotion) ctx.rotate(t * 0.18);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.setLineDash([4.5, 4.5]);
      ctx.strokeStyle = isLight
        ? `rgba(42, 74, 124, ${hovered ? 0.85 : 0.48 + breathe * 0.15})`
        : `rgba(147, 197, 253, ${hovered ? 0.92 : 0.5 + breathe * 0.22})`;
      ctx.lineWidth = (hovered ? 1.35 : 1.05) / camera.zoom;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Crisp "+" glyph
      const plus = 6.5;
      ctx.strokeStyle = isLight
        ? hovered
          ? "#173157"
          : "rgba(35, 58, 87, 0.85)"
        : hovered
          ? "#f0f9ff"
          : "rgba(186, 230, 253, 0.9)";
      ctx.lineWidth = 1.4 / camera.zoom;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-plus, 0);
      ctx.lineTo(plus, 0);
      ctx.moveTo(0, -plus);
      ctx.lineTo(0, plus);
      ctx.stroke();

      // Label underneath
      ctx.font = `${hovered ? 600 : 500} 12px -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = isLight
        ? hovered
          ? "#142640"
          : "rgba(42, 70, 108, 0.84)"
        : hovered
          ? "#f0f9ff"
          : "rgba(191, 219, 254, 0.84)";
      ctx.fillText("点亮你的星", 0, r + 9);

      ctx.restore();
    };

    const drawFriendNode = (node, isLight) => {
      const { selectedId: selId } = propsRef.current;
      const isSelected = node.id === selId;
      const isHovered = pointer.hoverType === "friend" && pointer.hoverId === node.id;
      const isDragged = pointer.mode === "drag-node" && pointer.dragNodeId === node.id;
      const emphasis = clamp(
        node.phys.hover * 0.6 + (isSelected ? 0.8 : 0) + (isDragged ? 0.7 : 0) + node.phys.flare * 0.9,
        0,
        1.2,
      );
      const scale = 1 + (isHovered || isSelected || isDragged ? 0.08 : 0) + node.phys.flare * 0.1;
      const r = node.radius * scale;

      // Preview star outer dashed halo
      if (node.friend.isPreview) {
        const [cr, cg, cb] = parseHexToRgb(node.friend.color || "#7dd3fc");
        ctx.save();
        ctx.beginPath();
        ctx.arc(node.phys.x, node.phys.y, r + 6.5, 0, Math.PI * 2);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, 0.72)`;
        ctx.lineWidth = 1 / camera.zoom;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Selected crisp outer targeting ring
      if (isSelected) {
        const [cr, cg, cb] = parseHexToRgb(node.friend.color || "#7dd3fc");
        ctx.save();
        ctx.beginPath();
        ctx.arc(node.phys.x, node.phys.y, r + 5.5, 0, Math.PI * 2);
        ctx.strokeStyle = isLight
          ? `rgba(${cr}, ${cg}, ${cb}, 0.78)`
          : `rgba(${Math.min(255, cr + 45)}, ${Math.min(255, cg + 45)}, ${Math.min(255, cb + 45)}, 0.82)`;
        ctx.lineWidth = 1.15 / camera.zoom;
        ctx.stroke();
        ctx.restore();
      }

      drawCircleAvatar(
        node.phys.x,
        node.phys.y,
        r,
        node.friend.avatar,
        node.friend.name,
        node.friend.color || "#7dd3fc",
        isLight,
        false,
        emphasis,
      );

      drawStarLabel(node.phys.x, node.phys.y + r + 8, node.friend.name, isLight, emphasis, node.friend.isPreview);
    };

    const drawFrame = (t) => {
      const isLight = theme === "light";
      const { owner: currentOwner, selectedId: selId } = propsRef.current;
      const { rings, gyroR, narrow } = getRingRadii(width, height);
      const { cx, cy } = getStageCenter();

      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);

      // 1. BACK HALVES (PI..2PI) of 3D-tilted rings + gyro ring + back dust
      for (let i = rings.length - 1; i >= 0; i--) {
        const rx = rings[i];
        const ry = rx * ELLIPSE_Y_RATIO;
        drawTiltedRingHalf(rx, ry, RING_TILT, "back", ringState[i], isLight, false);
      }
      drawTiltedRingHalf(gyroR, gyroR * GYRO_Y_RATIO, GYRO_TILT, "back", null, isLight, true);
      drawRingDustHalf(rings, "back", t, isLight);

      // 2. Uncharted orbital micro-markers (when <= 3 friends)
      drawUnchartedMarkers(rings, t, isLight);

      // 3. Expanding gravitational pulse rings from owner
      for (const pulse of pulses) {
        ctx.save();
        ctx.rotate(RING_TILT);
        ctx.beginPath();
        ctx.ellipse(0, 0, pulse.radius, pulse.radius * ELLIPSE_Y_RATIO, 0, 0, Math.PI * 2);
        ctx.strokeStyle = isLight
          ? `rgba(51, 86, 138, ${pulse.alpha * 0.42})`
          : `rgba(186, 230, 253, ${pulse.alpha * 0.56})`;
        ctx.lineWidth = 1.4 / camera.zoom;
        ctx.stroke();
        ctx.restore();
      }

      // 4. Quadratic Bezier tethers from owner to friends
      const tetherGeometry = new Map();
      for (const node of nodes) {
        const isActive =
          node.id === selId ||
          (pointer.hoverType === "friend" && pointer.hoverId === node.id);
        const isDragged = pointer.mode === "drag-node" && pointer.dragNodeId === node.id;
        tetherGeometry.set(node.id, drawTether(node, isLight, isActive, isDragged));
      }

      // 5. Glowing photon sparks traveling along Bezier tethers
      for (const spark of sparks) {
        const geom = tetherGeometry.get(spark.targetId);
        if (!geom) continue;
        const u = clamp(spark.t, 0, 1);
        const inv = 1 - u;
        const px = inv * inv * geom.sx + 2 * inv * u * geom.cx + u * u * geom.ex;
        const py = inv * inv * geom.sy + 2 * inv * u * geom.cy + u * u * geom.ey;
        const [sr, sg, sb] = parseHexToRgb(spark.color);

        const glow = ctx.createRadialGradient(px, py, 0, px, py, 9 / camera.zoom);
        glow.addColorStop(0, isLight ? `rgba(${sr}, ${sg}, ${sb}, 0.95)` : "rgba(240, 249, 255, 0.95)");
        glow.addColorStop(0.45, `rgba(${sr}, ${sg}, ${sb}, 0.55)`);
        glow.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, 9 / camera.zoom, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Back-side non-elevated friend stars (drawn behind owner if y < 0)
      const elevatedIds = new Set();
      if (selId) elevatedIds.add(selId);
      if (pointer.dragNodeId) elevatedIds.add(pointer.dragNodeId);

      for (const node of nodes) {
        if (!elevatedIds.has(node.id) && node.phys.y < 0) {
          drawFriendNode(node, isLight);
        }
      }

      // 7. OWNER STAR (center of the planetary ring system)
      const ownerR = narrow ? 23 : 26;
      const ownerEmphasis = pointer.hoverType === "owner" ? 0.65 : 0.15;
      drawCircleAvatar(
        0,
        0,
        ownerR * (pointer.hoverType === "owner" ? 1.05 : 1),
        currentOwner?.avatar,
        currentOwner?.name || "Evan",
        isLight ? "#33568a" : "#93c5fd",
        isLight,
        true,
        ownerEmphasis,
      );

      // 8. FRONT HALVES (0..PI) of 3D-tilted rings + gyro ring + front dust (TRUE 2.5D wrap!)
      drawTiltedRingHalf(gyroR, gyroR * GYRO_Y_RATIO, GYRO_TILT, "front", null, isLight, true);
      for (let i = 0; i < rings.length; i++) {
        const rx = rings[i];
        const ry = rx * ELLIPSE_Y_RATIO;
        drawTiltedRingHalf(rx, ry, RING_TILT, "front", ringState[i], isLight, false);
      }
      drawRingDustHalf(rings, "front", t, isLight);

      // Owner label sits cleanly just below owner's portrait
      drawStarLabel(0, ownerR + 9, currentOwner?.name || "Evan", isLight, ownerEmphasis, false);

      // 9. Front-side friend stars & elevated (selected/dragged) friend stars
      for (const node of nodes) {
        if (!elevatedIds.has(node.id) && node.phys.y >= 0) {
          drawFriendNode(node, isLight);
        }
      }
      for (const node of nodes) {
        if (elevatedIds.has(node.id)) {
          drawFriendNode(node, isLight);
        }
      }

      // 10. "+ 点亮你的星" sky beacon node below center
      drawBeaconNode(t, isLight);

      ctx.restore();
    };

    // Physics & animation step
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let needsRender = true;

    function requestRender() {
      needsRender = true;
      if (reducedMotion && !rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          step(0.016);
          drawFrame(elapsed);
        });
      }
    }
    requestRenderRef.current = requestRender;

    const step = (dt) => {
      const { selectedId: selId } = propsRef.current;
      const { rings } = getRingRadii(width, height);

      // Smooth camera interpolation
      const camLerp = reducedMotion ? 1 : 1 - Math.exp(-9 * dt);
      camera.x += (camera.targetX - camera.x) * camLerp;
      camera.y += (camera.targetY - camera.y) * camLerp;
      camera.zoom += (camera.targetZoom - camera.zoom) * camLerp;

      // Determine which single orbital ring should awaken (hovered or selected friend)
      let awakenedRing = -1;
      if (pointer.hoverType === "friend" && pointer.hoverId) {
        const hoveredNode = nodes.find((n) => n.id === pointer.hoverId);
        if (hoveredNode) awakenedRing = hoveredNode.ringIndex;
      } else if (selId) {
        const selectedNode = nodes.find((n) => n.id === selId);
        if (selectedNode) awakenedRing = selectedNode.ringIndex;
      }

      const ringLerp = reducedMotion ? 1 : 1 - Math.exp(-7 * dt);
      for (let i = 0; i < ringState.length; i++) {
        const st = ringState[i];
        const targetAwaken = i === awakenedRing ? 1 : 0;
        st.awaken += (targetAwaken - st.awaken) * ringLerp;
        st.flare = Math.max(0, st.flare - dt * 1.65);
        if (!reducedMotion) {
          const speedBoost = 1 + st.awaken * 1.35;
          st.glintTheta += st.glintSpeed * speedBoost * dt;
        }
      }

      // Update expanding gravitational pulses
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.radius += p.speed * dt;
        p.alpha = clamp(1 - p.radius / p.maxRadius, 0, 1) * 0.85;

        // Sequentially flare rings as wavefront crosses
        for (let rIdx = 0; rIdx < rings.length; rIdx++) {
          if (!p.hitRings.has(rIdx) && p.radius >= rings[rIdx]) {
            p.hitRings.add(rIdx);
            ringState[rIdx].flare = 1;
          }
        }
        // Flare friend nodes as wavefront crosses
        for (const node of nodes) {
          if (!p.hitNodes.has(node.id)) {
            const dist = Math.hypot(node.phys.x, node.phys.y);
            if (p.radius >= dist) {
              p.hitNodes.add(node.id);
              node.phys.flare = 1;
            }
          }
        }

        if (p.radius >= p.maxRadius) {
          pulses.splice(i, 1);
        }
      }

      // Update Bezier photon sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        sparks[i].t += sparks[i].speed * dt;
        if (sparks[i].t >= 1) {
          const target = nodes.find((n) => n.id === sparks[i].targetId);
          if (target) target.phys.flare = Math.max(target.phys.flare, 0.85);
          sparks.splice(i, 1);
        }
      }

      // Node damped spring return & hover easing
      const stiffness = 135;
      const damping = 14;
      for (const node of nodes) {
        const isDragged = pointer.mode === "drag-node" && pointer.dragNodeId === node.id;
        const isHovered = pointer.hoverType === "friend" && pointer.hoverId === node.id;
        node.phys.hover += ((isHovered ? 1 : 0) - node.phys.hover) * ringLerp;
        node.phys.flare = Math.max(0, node.phys.flare - dt * 1.8);

        if (!isDragged) {
          const ax = (node.homeX - node.phys.x) * stiffness - node.phys.vx * damping;
          const ay = (node.homeY - node.phys.y) * stiffness - node.phys.vy * damping;
          node.phys.vx += ax * dt;
          node.phys.vy += ay * dt;
          node.phys.x += node.phys.vx * dt;
          node.phys.y += node.phys.vy * dt;
        }
      }
    };

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      step(dt);
      drawFrame(elapsed);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
      if (reducedMotion) {
        step(0.016);
        drawFrame(elapsed);
      } else {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width || 960));
      height = Math.max(1, Math.round(rect.height || 540));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Recompute orbital slots for new dimensions and snap resting nodes
      const prevSlots = new Map(nodes.map((n) => [n.id, n]));
      syncNodes(propsRef.current.friends, propsRef.current.owner);
      for (const node of nodes) {
        if (!prevSlots.has(node.id) || pointer.dragNodeId !== node.id) {
          node.phys.x = node.homeX;
          node.phys.y = node.homeY;
          node.phys.vx = 0;
          node.phys.vy = 0;
        }
      }
      if (reducedMotion) drawFrame(elapsed);
    };

    // Pointer & Wheel Handlers
    const getCanvasXY = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    };

    const updateCursor = () => {
      if (pointer.mode === "pan" || pointer.mode === "drag-node") {
        canvas.style.cursor = "grabbing";
      } else if (pointer.hoverType !== "none") {
        canvas.style.cursor = "pointer";
      } else {
        canvas.style.cursor = "grab";
      }
    };

    const onPointerDown = (event) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const { x, y } = getCanvasXY(event);
      const isTouch = event.pointerType !== "mouse";
      const hit = hitTest(x, y, isTouch);

      pointer.active = true;
      pointer.id = event.pointerId;
      pointer.downX = x;
      pointer.downY = y;
      pointer.lastX = x;
      pointer.lastY = y;
      pointer.moved = false;
      pointer.isTouch = isTouch;

      if (hit.type === "friend") {
        pointer.mode = "drag-node";
        pointer.dragNodeId = hit.node.id;
        pointer.hoverType = "friend";
        pointer.hoverId = hit.node.id;
      } else if (hit.type === "owner") {
        pointer.mode = "owner";
        pointer.dragNodeId = null;
      } else if (hit.type === "beacon") {
        pointer.mode = "beacon";
        pointer.dragNodeId = null;
      } else {
        pointer.mode = "pan";
        pointer.dragNodeId = null;
      }

      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
      updateCursor();
      requestRender();
    };

    const onPointerMove = (event) => {
      const { x, y } = getCanvasXY(event);
      const isTouch = event.pointerType !== "mouse";

      if (!pointer.active) {
        const hit = hitTest(x, y, isTouch);
        pointer.hoverType = hit.type;
        pointer.hoverId = hit.type === "friend" ? hit.node.id : null;
        updateCursor();
        if (reducedMotion) requestRender();
        return;
      }

      if (event.pointerId !== pointer.id) return;
      const dx = x - pointer.lastX;
      const dy = y - pointer.lastY;
      pointer.lastX = x;
      pointer.lastY = y;

      if (Math.hypot(x - pointer.downX, y - pointer.downY) > 6) {
        pointer.moved = true;
      }

      if (pointer.mode === "drag-node" && pointer.moved) {
        const node = nodes.find((n) => n.id === pointer.dragNodeId);
        if (node) {
          const w = screenToWorld(x, y);
          node.phys.x = w.x;
          node.phys.y = w.y;
          node.phys.vx = 0;
          node.phys.vy = 0;
        }
      } else if (pointer.mode === "pan" && pointer.moved) {
        camera.targetX = clamp(camera.targetX - dx / camera.zoom, -width * 0.55, width * 0.55);
        camera.targetY = clamp(camera.targetY - dy / camera.zoom, -height * 0.5, height * 0.5);
        if (reducedMotion) {
          camera.x = camera.targetX;
          camera.y = camera.targetY;
        }
      }
      requestRender();
    };

    const onPointerUp = (event) => {
      if (!pointer.active || event.pointerId !== pointer.id) return;
      const mode = pointer.mode;
      const moved = pointer.moved;
      const dragId = pointer.dragNodeId;

      pointer.active = false;
      pointer.id = null;
      pointer.mode = "none";
      pointer.dragNodeId = null;

      try {
        if (canvas.hasPointerCapture(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore
      }

      if (!moved) {
        if (mode === "drag-node" && dragId) {
          const node = nodes.find((n) => n.id === dragId);
          if (node) {
            propsRef.current.onSelectFriend?.(node.friend);
            focusSelected(node.id);
          }
        } else if (mode === "owner") {
          triggerPulse();
        } else if (mode === "beacon") {
          propsRef.current.onOpenForge?.();
        } else if (mode === "pan" && propsRef.current.selectedId) {
          propsRef.current.onSelectFriend?.(null);
        }
      }

      updateCursor();
      requestRender();
    };

    const onPointerLeave = () => {
      if (!pointer.active) {
        pointer.hoverType = "none";
        pointer.hoverId = null;
        updateCursor();
        if (reducedMotion) requestRender();
      }
    };

    const onDoubleClick = (event) => {
      const { x, y } = getCanvasXY(event);
      const hit = hitTest(x, y, false);
      if (hit.type !== "none") {
        event.stopPropagation();
        return;
      }
      if (hit.type === "none") {
        camera.targetX = 0;
        camera.targetY = 0;
        camera.targetZoom = 1;
        if (reducedMotion) {
          camera.x = 0;
          camera.y = 0;
          camera.zoom = 1;
        }
        requestRender();
      }
    };

    const onWheel = (event) => {
      event.preventDefault();
      const { x, y } = getCanvasXY(event);
      const before = screenToWorld(x, y);
      const factor = Math.exp(-event.deltaY * 0.0014);
      const nextZoom = clamp(camera.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);

      const { cx, cy } = getStageCenter();
      // Keep world point under cursor anchored as zoom changes
      camera.targetZoom = nextZoom;
      camera.targetX = clamp(before.x - (x - cx) / nextZoom, -width * 0.55, width * 0.55);
      camera.targetY = clamp(before.y - (y - cy) / nextZoom, -height * 0.5, height * 0.5);

      if (reducedMotion) {
        camera.zoom = camera.targetZoom;
        camera.x = camera.targetX;
        camera.y = camera.targetY;
      }
      requestRender();
    };

    const handleThemeChange = () => {
      const next = getTheme();
      if (next !== theme) {
        theme = next;
        requestRender();
      }
    };

    const handleMotionChange = (event) => {
      reducedMotion = event.matches;
      startLoop();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    resize();

    const themeObserver = new MutationObserver(handleThemeChange);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    reducedMotionQuery.addEventListener("change", handleMotionChange);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("dblclick", onDoubleClick);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    updateCursor();
    startLoop();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("dblclick", onDoubleClick);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <div className="friends-constellation-stage">
      <canvas
        ref={canvasRef}
        className="friends-constellation-canvas"
        aria-label="友链星空星图"
      />
    </div>
  );
}

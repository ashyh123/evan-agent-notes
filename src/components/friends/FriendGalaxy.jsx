import { useSyncExternalStore } from "react";
import Galaxy from "./Galaxy.jsx";

const nightStars = ["#edf3ff", "#aec7ff", "#bae6fd", "#ffecd8"];
const daylightStars = ["#6b88b8", "#8ca6cf", "#5b79a8", "#c8b38d"];

function subscribeToTheme(onChange) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function isLightTheme() {
  return document.documentElement.dataset.theme === "light";
}

function getServerTheme() {
  return false;
}

export default function FriendGalaxy() {
  const lightMode = useSyncExternalStore(
    subscribeToTheme,
    isLightTheme,
    getServerTheme,
  );

  return (
    <Galaxy
      className="friend-galaxy"
      aria-hidden="true"
      density={0.98}
      glowIntensity={0.29}
      flareIntensity={0.58}
      starSize={0.98}
      starSpeed={0.35}
      speed={0.6}
      rotationSpeed={0.035}
      repulsionStrength={1.2}
      clickWarp={true}
      lightMode={lightMode}
      starColors={lightMode ? daylightStars : nightStars}
      opacity={lightMode ? 0.48 : 0.72}
      intro={false}
    />
  );
}

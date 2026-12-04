const PIECES = ["🎁", "⭐", "❄️", "🎄", "✨", "🔔", "🍪", "🦌"];

/** Fires a little emoji firework from the given element. */
export function burstFrom(el: HTMLElement | null, count = 22) {
  if (typeof window === "undefined" || !el) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < count; i++) {
    const span = document.createElement("span");
    span.className = "burst-piece";
    span.textContent = PIECES[Math.floor(Math.random() * PIECES.length)];
    const angle = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 160;
    span.style.left = `${cx - 13}px`;
    span.style.top = `${cy - 13}px`;
    span.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    span.style.setProperty("--dy", `${Math.sin(angle) * dist - 60}px`);
    span.style.setProperty("--rot", `${Math.random() * 720 - 360}deg`);
    document.body.appendChild(span);
    setTimeout(() => span.remove(), 1400);
  }
}

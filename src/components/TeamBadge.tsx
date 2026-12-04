/* eslint-disable @next/next/no-img-element */
const SIZES = { sm: "h-6 w-6 text-[10px]", md: "h-9 w-9 text-xs", lg: "h-16 w-16 text-lg", xl: "h-20 w-20 text-xl" };

export function TeamBadge({
  name,
  logo,
  size = "md",
}: {
  name: string;
  logo?: string | null;
  size?: keyof typeof SIZES;
}) {
  const cls = `${SIZES[size]} shrink-0 rounded-full`;
  if (logo) return <img src={logo} alt="" loading="lazy" decoding="async" className={`${cls} object-contain bg-white`} />;
  const initials = name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  // A stable colour per team name, tinted so it works on light and dark backgrounds.
  const hue = [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  const tone = `hsl(${hue} 65% 45%)`;
  return (
    <span
      aria-hidden
      className={`${cls} inline-flex items-center justify-center font-display font-semibold`}
      style={{
        background: `color-mix(in oklab, ${tone} 16%, var(--surface))`,
        color: `color-mix(in oklab, ${tone} 65%, var(--ink))`,
        boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${tone} 35%, var(--surface))`,
      }}
    >
      {initials || "?"}
    </span>
  );
}

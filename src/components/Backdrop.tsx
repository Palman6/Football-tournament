/**
 * The faint picture behind every page: public/bg-soccers.jpg, unless the edition has its own
 * background image uploaded (admin > Editions > Background image).
 * How it is laid out and how strongly it shows is set by `.backdrop` in app/globals.css.
 */
export function Backdrop({ image }: { image?: string | null }) {
  // Only web links are used, and the value is written as a quoted CSS string, so a stored value can't add other CSS.
  const custom = image && /^https?:\/\//i.test(image)
    ? ({ "--backdrop-image": `url(${JSON.stringify(image)})` } as React.CSSProperties)
    : undefined;
  return <div aria-hidden className="backdrop" style={custom} />;
}

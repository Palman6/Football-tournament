/** Shown at once when an admin opens another screen, while that screen is fetched. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse space-y-4">
      <div className="h-9 w-48 rounded-md bg-line" />
      <div className="h-10 w-full max-w-md rounded-full bg-line/70" />
      <div className="h-64 rounded-xl border border-line bg-surface" />
    </div>
  );
}

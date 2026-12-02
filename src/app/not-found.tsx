import Link from "next/link";
import { Backdrop } from "@/components/Backdrop";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-4 py-24 text-center">
      <Backdrop />
      <h1 className="font-display text-5xl font-bold">Page not found</h1>
      <p className="mt-3 text-muted">The link may be old, or the item was removed.</p>
      <Link href="/" className="btn btn-primary mt-6">Go to the home page</Link>
    </main>
  );
}

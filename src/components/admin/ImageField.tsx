"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Storage is limited on the free plan, so uploads are capped. Keep in sync with the bucket limit in supabase/schema.sql.
const MAX_UPLOAD_BYTES = 500 * 1024; // 500 KB, checked after shrinking
const MAX_SOURCE_BYTES = 15 * 1024 * 1024; // refuse to even process anything larger
const mb = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

const PUBLIC_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

/**
 * Deletes uploaded files from storage to free space. Pass the image URLs that are no longer used;
 * empty values and images hosted elsewhere are ignored. Failures are not fatal: the file just stays.
 */
export async function removeMedia(urls: unknown[]) {
  const paths = [...new Set(urls)]
    .filter((u): u is string => typeof u === "string" && u.startsWith(PUBLIC_PREFIX))
    .map((u) => decodeURIComponent(u.slice(PUBLIC_PREFIX.length).split("?")[0]!));
  if (!paths.length) return;
  const { error } = await createClient().storage.from("media").remove(paths);
  if (error) console.warn("Could not delete old image(s) from storage:", error.message);
}

/** Shrinks large photos in the browser before upload, to save storage (1 GB on the free plan). */
async function shrink(file: File, maxSize: number, format?: "jpeg"): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml" || file.type === "image/gif") return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= MAX_UPLOAD_BYTES) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  // PNGs stay PNG to keep a logo's transparency, unless the field asks for a JPEG (photos), which is far smaller.
  const type = file.type === "image/png" && format !== "jpeg" ? "image/png" : "image/jpeg";
  const ctx = canvas.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff"; // JPEG has no transparency; see-through areas would otherwise turn black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const encode = (quality: number) => new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b ?? file), type, quality));
  // JPEGs that are still too big are saved at lower quality until they fit. (PNG ignores quality.)
  let blob = await encode(0.85);
  for (const quality of [0.7, 0.55, 0.4]) {
    if (blob.size <= MAX_UPLOAD_BYTES || type !== "image/jpeg") break;
    blob = await encode(quality);
  }
  return blob;
}

export function ImageField({
  value,
  onChange,
  folder,
  maxSize = 1600,
  format,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  folder: string;
  maxSize?: number;
  /** "jpeg" always saves a JPEG (right for photos). By default PNGs stay PNG. */
  format?: "jpeg";
}) {
  const input = useRef<HTMLInputElement>(null);
  // Files uploaded while this form is open. They were never saved, so replacing one can delete it at once.
  // The image that was already saved is only deleted by the form itself, after a successful save.
  const unsaved = useRef(new Set<string>());
  const change = (url: string | null) => {
    if (value && unsaved.current.delete(value)) removeMedia([value]);
    if (url) unsaved.current.add(url);
    onChange(url);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      if (!file.type.startsWith("image/")) throw new Error("That file is not an image. Choose a JPG or PNG.");
      if (file.size > MAX_SOURCE_BYTES) throw new Error(`That image is ${mb(file.size)}. Choose one under ${mb(MAX_SOURCE_BYTES)}.`);
      const blob = await shrink(file, maxSize, format);
      if (blob.size > MAX_UPLOAD_BYTES) {
        throw new Error(`That image is still ${mb(blob.size)} after shrinking; the limit is ${mb(MAX_UPLOAD_BYTES)}. Try a JPG or a smaller image.`);
      }
      const ext = blob.type === "image/png" ? "png" : blob.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() ?? "img");
      const path = `${folder}/${crypto.randomUUID()}.${ext}`;
      const supabase = createClient();
      // Each upload gets a new name and is never changed, so browsers may keep it for a year.
      const { error } = await supabase.storage.from("media").upload(path, blob, { contentType: blob.type, upsert: false, cacheControl: "31536000" });
      if (error) throw error;
      change(supabase.storage.from("media").getPublicUrl(path).data.publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-3">
      {value ? (
        <img src={value} alt="" className="h-16 w-16 rounded-lg border border-line object-cover" />
      ) : (
        <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-line text-xs text-muted">None</div>
      )}
      <div className="space-y-1">
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Uploading…" : value ? "Replace" : "Upload"}
          </button>
          {value && (
            <button type="button" className="btn btn-ghost" onClick={() => change(null)}>Remove</button>
          )}
        </div>
        {error ? <p role="alert" className="text-sm text-card-red">{error}</p> : <p className="text-xs text-muted">JPG or PNG, up to 500 KB. Large photos are shrunk automatically.</p>}
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden"
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </div>
  );
}

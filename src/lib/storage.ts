import type { SupabaseClient } from "@supabase/supabase-js";

export const VIDWAN_BUCKET = "vidwan";
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function sanitizeFileName(name: string) {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "file";
}

export function validateFile(file: File, allowed?: string[]) {
  if (file.size > MAX_FILE_BYTES) {
    return "Files must be 25 MB or smaller.";
  }
  if (allowed && allowed.length > 0) {
    const type = file.type || "";
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const ok = allowed.some((rule) => {
      if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
      return type === rule || ext === rule;
    });
    if (!ok) return "This file type is not supported here.";
  }
  return null;
}

export async function uploadFile(supabase: SupabaseClient, path: string, file: File) {
  const { error } = await supabase.storage.from(VIDWAN_BUCKET).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type || "application/octet-stream",
  });
  if (error) throw new Error(error.message || "The file could not be uploaded.");
  return path;
}

export async function removeFile(supabase: SupabaseClient, path: string | null | undefined) {
  if (!path) return;
  await supabase.storage.from(VIDWAN_BUCKET).remove([path]);
}

export async function getSignedUrl(supabase: SupabaseClient, path: string, expiresIn = 3600) {
  const { data, error } = await supabase.storage.from(VIDWAN_BUCKET).createSignedUrl(path, expiresIn);
  if (error || !data?.signedUrl) throw new Error(error?.message || "The file link could not be created.");
  return data.signedUrl;
}

export async function downloadFile(supabase: SupabaseClient, path: string, fileName?: string) {
  const { data, error } = await supabase.storage.from(VIDWAN_BUCKET).download(path);
  if (error || !data) throw new Error(error?.message || "The file could not be downloaded.");
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName || path.split("/").pop() || "file";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Keep the object URL alive briefly so Safari and Firefox finish the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

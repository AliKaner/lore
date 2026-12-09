// What may be uploaded as a picture. SVG and HTML are left out on purpose:
// they can carry script. Shared by the server check (uploads.ts) and the
// file pickers, which refuse the same files before uploading.
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"] as const;

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function isImageType(type: string): boolean {
  return (IMAGE_TYPES as readonly string[]).includes(type);
}

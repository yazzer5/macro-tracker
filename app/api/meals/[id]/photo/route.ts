import { AppError } from "@/lib/errors";
import { route } from "@/lib/server";

/** GET /api/meals/:id/photo serves a photo in local mode. Supabase uses signed links instead. */
export const GET = route<{ id: string }>(async (_req, { store }, { id }) => {
  const photo = await store.photo(id);
  if (!photo) throw new AppError("This meal has no photo.", 404);
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": photo.mimeType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
});

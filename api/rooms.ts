import {
  createSupabaseBookingsRepository,
  type ApiRequestLike,
  type ApiResponseLike,
  type BookingsRepository,
} from "../lib/supabase-server.ts";

export function createRoomsHandler(deps: { repo: BookingsRepository }) {
  return async function handleRooms(req: ApiRequestLike, res: ApiResponseLike) {
    if (req.method !== "GET") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }
    try {
      const rooms = await deps.repo.listRooms();
      res.status(200).json(rooms);
    } catch {
      res.status(500).json({ error: "Không thể tải danh sách phòng." });
    }
  };
}

export default createRoomsHandler({
  repo: createSupabaseBookingsRepository(),
});

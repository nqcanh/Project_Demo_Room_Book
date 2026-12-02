import type { MyBookingDto } from "../../lib/booking-rules.ts";
import {
  authenticateBearer,
  createSupabaseBookingsRepository,
  firstString,
  type ApiRequestLike,
  type ApiResponseLike,
  type AuthenticatedUser,
  type BookingsRepository,
} from "../../lib/supabase-server.ts";

export function createMyBookingsHandler(deps: {
  repo: BookingsRepository;
  authenticateBearer: (authHeader?: string) => Promise<AuthenticatedUser | null>;
}) {
  return async function handleMyBookings(
    req: ApiRequestLike,
    res: ApiResponseLike,
  ) {
    if (req.method !== "GET") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }
    try {
      const user = await deps.authenticateBearer(
        firstString(req.headers.authorization),
      );
      if (!user) {
        res.status(401).json({ error: "Vui lòng đăng nhập để xem lịch của bạn." });
        return;
      }

      const rows = await deps.repo.listBookingsByUser(user.id);
      const result: MyBookingDto[] = rows.map((row) => ({
        id: row.id,
        roomId: row.room_id,
        roomName: row.room_name,
        title: row.title,
        startAt: row.start_at,
        endAt: row.end_at,
        status: row.status,
        createdAt: row.created_at,
        cancelledAt: row.cancelled_at,
      }));
      res.status(200).json(result);
    } catch {
      res.status(500).json({ error: "Không thể tải danh sách lịch của bạn." });
    }
  };
}

export default createMyBookingsHandler({
  repo: createSupabaseBookingsRepository(),
  authenticateBearer,
});

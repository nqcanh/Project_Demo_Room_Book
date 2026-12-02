import type { MyBookingDto } from "../../../lib/booking-rules.ts";
import {
  authenticateBearer,
  createSupabaseBookingsRepository,
  firstString,
  type ApiRequestLike,
  type ApiResponseLike,
  type AuthenticatedUser,
  type BookingsRepository,
} from "../../../lib/supabase-server.ts";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createCancelHandler(deps: {
  repo: BookingsRepository;
  authenticateBearer: (authHeader?: string) => Promise<AuthenticatedUser | null>;
  now?: () => Date;
}) {
  const getNow = deps.now ?? (() => new Date());

  return async function handleCancel(
    req: ApiRequestLike,
    res: ApiResponseLike,
  ) {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    try {
      const user = await deps.authenticateBearer(
        firstString(req.headers.authorization),
      );
      if (!user) {
        res.status(401).json({ error: "Vui lòng đăng nhập để hủy lịch." });
        return;
      }

      const id = firstString(req.query.id);
      if (!id) {
        res.status(400).json({ error: "Thiếu mã lịch cần hủy." });
        return;
      }
      if (!UUID_PATTERN.test(id)) {
        res.status(400).json({ error: "Mã lịch không hợp lệ." });
        return;
      }

      const existing = await deps.repo.findBookingById(id);
      if (!existing) {
        res.status(404).json({ error: "Không tìm thấy lịch đặt phòng." });
        return;
      }

      // Enforce ownership BEFORE checking cancellation state or end time
      if (existing.user_id !== user.id) {
        res
          .status(403)
          .json({ error: "Bạn không có quyền hủy lịch của người khác." });
        return;
      }

      if (existing.status === "cancelled") {
        res.status(409).json({ error: "Lịch này đã được hủy trước đó." });
        return;
      }

      const now = getNow();
      if (new Date(existing.end_at).getTime() <= now.getTime()) {
        res.status(409).json({ error: "Không thể hủy lịch đã kết thúc." });
        return;
      }

      const updated = await deps.repo.cancelBooking(id, now.toISOString());
      if (!updated) {
        res.status(409).json({ error: "Lịch này đã thay đổi trạng thái." });
        return;
      }

      const room = await deps.repo.findRoomById(updated.room_id);
      const dto: MyBookingDto = {
        id: updated.id,
        roomId: updated.room_id,
        roomName: room?.name ?? updated.room_id,
        title: updated.title,
        startAt: updated.start_at,
        endAt: updated.end_at,
        status: updated.status,
        createdAt: updated.created_at,
        cancelledAt: updated.cancelled_at,
      };
      res.status(200).json(dto);
    } catch {
      res.status(500).json({ error: "Không thể hủy lịch đặt phòng." });
    }
  };
}

export default createCancelHandler({
  repo: createSupabaseBookingsRepository(),
  authenticateBearer,
});

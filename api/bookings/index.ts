import {
  getDayRangeUtc,
  getTodayHoChiMinh,
  intervalsOverlap,
  validateBookingInput,
  type BookingInput,
  type MyBookingDto,
  type PublicBookingDto,
} from "../../lib/booking-rules.ts";
import {
  authenticateBearer,
  createSupabaseBookingsRepository,
  firstString,
  type ApiRequestLike,
  type ApiResponseLike,
  type AuthenticatedUser,
  type BookingsRepository,
} from "../../lib/supabase-server.ts";

function isPgExclusionViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "23P01"
  );
}

export function createBookingsHandler(deps: {
  repo?: BookingsRepository;
  getRepo?: (authHeader?: string) => BookingsRepository;
  authenticateBearer: (authHeader?: string) => Promise<AuthenticatedUser | null>;
  now?: () => Date;
}) {
  const getNow = deps.now ?? (() => new Date());
  const resolveRepo = (authHeader?: string): BookingsRepository => {
    if (deps.getRepo) return deps.getRepo(authHeader);
    if (deps.repo) return deps.repo;
    return createSupabaseBookingsRepository(authHeader);
  };

  return async function handleBookings(
    req: ApiRequestLike,
    res: ApiResponseLike,
  ) {
    const authHeader = firstString(req.headers.authorization);
    const repo = resolveRepo(authHeader);

    if (req.method === "GET") {
      try {
        const now = getNow();
        const dateParam = firstString(req.query.date) ?? getTodayHoChiMinh(now);
        const range = getDayRangeUtc(dateParam);
        if (!range) {
          res.status(400).json({ error: "Ngày lọc không hợp lệ (YYYY-MM-DD)." });
          return;
        }

        const roomIdParam = firstString(req.query.roomId);
        const roomFilter =
          roomIdParam && roomIdParam !== "all" ? roomIdParam : undefined;

        if (repo.listPublicSchedule) {
          const result = await repo.listPublicSchedule(
            range.dayStartIso,
            range.dayEndIso,
            roomFilter,
          );
          res.status(200).json(result);
          return;
        }

        const user = await deps.authenticateBearer(authHeader);
        const rows = await repo.listActiveBookingsInWindow(
          range.dayStartIso,
          range.dayEndIso,
          roomFilter,
        );

        const result: PublicBookingDto[] = rows.map((row) => ({
          id: row.id,
          roomId: row.room_id,
          title: row.title,
          startAt: row.start_at,
          endAt: row.end_at,
          isMine: Boolean(user && row.user_id === user.id),
        }));

        res.status(200).json(result);
      } catch {
        res.status(500).json({ error: "Không thể tải lịch phòng." });
      }
      return;
    }

    if (req.method === "POST") {
      try {
        const user = await deps.authenticateBearer(authHeader);
        if (!user) {
          res.status(401).json({ error: "Vui lòng đăng nhập để đặt phòng." });
          return;
        }

        const raw =
          typeof req.body === "object" && req.body !== null
            ? (req.body as Partial<BookingInput>)
            : {};

        const validation = validateBookingInput(
          {
            roomId: raw.roomId ?? "",
            date: raw.date ?? "",
            startTime: raw.startTime ?? "",
            endTime: raw.endTime ?? "",
            title: raw.title ?? "",
          },
          getNow(),
        );

        if (!validation.ok) {
          res.status(400).json({ error: validation.error });
          return;
        }

        const room = await repo.findRoomById(validation.value.roomId);
        if (!room) {
          res.status(400).json({ error: "Phòng học không tồn tại." });
          return;
        }

        const existing = await repo.listActiveBookingsInWindow(
          validation.value.startAtIso,
          validation.value.endAtIso,
          room.id,
        );
        const hasOverlap = existing.some((b) =>
          intervalsOverlap(
            b.start_at,
            b.end_at,
            validation.value.startAtIso,
            validation.value.endAtIso,
          ),
        );
        if (hasOverlap) {
          res
            .status(409)
            .json({ error: "Khung giờ này đã có lịch đặt trùng trên phòng đã chọn." });
          return;
        }

        const inserted = await repo.insertBooking({
          roomId: room.id,
          userId: user.id,
          title: validation.value.title,
          startAtIso: validation.value.startAtIso,
          endAtIso: validation.value.endAtIso,
        });

        const dto: MyBookingDto = {
          id: inserted.id,
          roomId: inserted.room_id,
          roomName: room.name,
          title: inserted.title,
          startAt: inserted.start_at,
          endAt: inserted.end_at,
          status: inserted.status,
          createdAt: inserted.created_at,
          cancelledAt: inserted.cancelled_at,
        };

        res.status(201).json(dto);
      } catch (err) {
        if (isPgExclusionViolation(err)) {
          res
            .status(409)
            .json({ error: "Khung giờ này vừa được đặt bởi người khác." });
          return;
        }
        res.status(500).json({ error: "Không thể tạo lịch đặt phòng." });
      }
      return;
    }

    res.status(405).json({ error: "Method not allowed" });
  };
}

export default createBookingsHandler({
  getRepo: (authHeader) => createSupabaseBookingsRepository(authHeader),
  authenticateBearer,
});

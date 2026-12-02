import { describe, expect, it } from "vitest";
import { createRoomsHandler } from "../api/rooms";
import { createBookingsHandler } from "../api/bookings/index";
import { createMyBookingsHandler } from "../api/bookings/mine";
import { createCancelHandler } from "../api/bookings/[id]/cancel";
import type { BookingsRepository, StoredBooking } from "../lib/supabase-server";
import type { Room } from "../lib/booking-rules";
import { intervalsOverlap } from "../lib/booking-rules";

function createInMemoryRepo(options?: { simulateRace23P01OnInsert?: number }) {
  const rooms: Room[] = [
    { id: "a", name: "Phòng A", capacity: 6, location: "Tầng 2" },
    { id: "b", name: "Phòng B", capacity: 10, location: "Tầng 2" },
    { id: "c", name: "Phòng C", capacity: 4, location: "Tầng 3" },
  ];
  const bookings: StoredBooking[] = [];
  let insertCount = 0;

  const repo: BookingsRepository = {
    async listRooms() {
      return [...rooms];
    },
    async findRoomById(roomId: string) {
      return rooms.find((r) => r.id === roomId) ?? null;
    },
    async listActiveBookingsInWindow(dayStartIso: string, dayEndIso: string, roomId?: string) {
      return bookings.filter(
        (b) =>
          b.status === "active" &&
          (!roomId || b.room_id === roomId) &&
          intervalsOverlap(b.start_at, b.end_at, dayStartIso, dayEndIso),
      );
    },
    async listBookingsByUser(userId: string) {
      return bookings
        .filter((b) => b.user_id === userId)
        .map((b) => ({
          ...b,
          room_name: rooms.find((r) => r.id === b.room_id)?.name ?? b.room_id,
        }));
    },
    async findBookingById(id: string) {
      return bookings.find((b) => b.id === id) ?? null;
    },
    async insertBooking(input) {
      insertCount += 1;
      if (
        options?.simulateRace23P01OnInsert &&
        insertCount === options.simulateRace23P01OnInsert
      ) {
        const err = new Error("conflicting key value violates exclusion constraint") as Error & {
          code?: string;
        };
        err.code = "23P01";
        throw err;
      }
      const conflict = bookings.some(
        (b) =>
          b.status === "active" &&
          b.room_id === input.roomId &&
          intervalsOverlap(b.start_at, b.end_at, input.startAtIso, input.endAtIso),
      );
      if (conflict) {
        const err = new Error("conflicting key value violates exclusion constraint") as Error & {
          code?: string;
        };
        err.code = "23P01";
        throw err;
      }
      const created: StoredBooking = {
        id: `00000000-0000-4000-8000-${String(bookings.length + 1).padStart(12, "0")}`,
        room_id: input.roomId,
        user_id: input.userId,
        title: input.title,
        start_at: input.startAtIso,
        end_at: input.endAtIso,
        status: "active",
        created_at: "2026-12-02T01:00:00.000Z",
        cancelled_at: null,
      };
      bookings.push(created);
      return created;
    },
    async cancelBooking(id: string, cancelledAtIso: string) {
      const target = bookings.find((b) => b.id === id);
      if (!target) return null;
      target.status = "cancelled";
      target.cancelled_at = cancelledAtIso;
      return { ...target };
    },
  };

  return { repo, bookings };
}

interface MockReq {
  method: string;
  headers: Record<string, string | undefined>;
  query: Record<string, string | undefined>;
  body: unknown;
}

function invokeHandler(
  handler: (req: MockReq, res: { status: (c: number) => { json: (d: unknown) => void } }) => Promise<void>,
  req: Partial<MockReq>,
) {
  let statusCode = 0;
  let payload: unknown = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return {
        json(data: unknown) {
          payload = data;
        },
      };
    },
  };
  return handler(
    {
      method: req.method ?? "GET",
      headers: req.headers ?? {},
      query: req.query ?? {},
      body: req.body ?? {},
    },
    res,
  ).then(() => ({ status: statusCode, data: payload as Record<string, unknown> }));
}

describe("RoomBook Vercel API handlers", () => {
  const fixedNow = () => new Date("2026-12-02T01:00:00.000Z"); // 08:00 +07:00
  const tokens: Record<string, { id: string; email: string }> = {
    "Bearer token-a": { id: "user-a", email: "a@fpt.edu.vn" },
    "Bearer token-b": { id: "user-b", email: "b@fpt.edu.vn" },
  };
  const authenticateBearer = async (authHeader?: string) =>
    authHeader ? (tokens[authHeader] ?? null) : null;

  it("GET /api/rooms returns seeded rooms", async () => {
    const { repo } = createInMemoryRepo();
    const handler = createRoomsHandler({ repo });
    const res = await invokeHandler(handler, { method: "GET" });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.data)).toBe(true);
    expect((res.data as unknown[]).length).toBe(3);
  });

  it("enforces auth, validates inputs, ignores spoofed userId, rejects overlap & 23P01 race, allows adjacent & other room", async () => {
    const { repo, bookings } = createInMemoryRepo();
    const bookingsHandler = createBookingsHandler({ repo, authenticateBearer, now: fixedNow });

    // 1. Missing JWT -> 401
    const unauth = await invokeHandler(bookingsHandler, {
      method: "POST",
      body: { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "No auth" },
    });
    expect(unauth.status).toBe(401);

    // 2. Invalid time -> 400
    const badInput = await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-a" },
      body: { roomId: "a", date: "2026-12-02", startTime: "10:00", endTime: "09:00", title: "Bad" },
    });
    expect(badInput.status).toBe(400);

    // 3. Valid booking with spoofed userId -> 201 bound to user-a
    const created = await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-a" },
      body: {
        roomId: "a",
        date: "2026-12-02",
        startTime: "09:00",
        endTime: "10:00",
        title: "Học nhóm React",
        userId: "user-b",
      },
    });
    expect(created.status).toBe(201);
    expect(bookings[0].user_id).toBe("user-a");

    // 4. Partial overlap 09:30-10:30 -> 409, DB count unchanged
    const overlap = await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-b" },
      body: { roomId: "a", date: "2026-12-02", startTime: "09:30", endTime: "10:30", title: "Trùng" },
    });
    expect(overlap.status).toBe(409);
    expect(bookings.length).toBe(1);

    // 5. Adjacent 10:00-11:00 same room -> 201
    const adjacent = await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-b" },
      body: { roomId: "a", date: "2026-12-02", startTime: "10:00", endTime: "11:00", title: "Liền kề" },
    });
    expect(adjacent.status).toBe(201);

    // 6. Same time different room -> 201
    const diffRoom = await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-a" },
      body: { roomId: "b", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "Phòng B" },
    });
    expect(diffRoom.status).toBe(201);

    // 7. GET /api/bookings hides userId/email and sets isMine accurately
    const listAsB = await invokeHandler(bookingsHandler, {
      method: "GET",
      headers: { authorization: "Bearer token-b" },
      query: { date: "2026-12-02", roomId: "a" },
    });
    expect(listAsB.status).toBe(200);
    const items = listAsB.data as unknown as Array<Record<string, unknown>>;
    expect(items.length).toBe(2);
    expect(items[0].isMine).toBe(false);
    expect(items[1].isMine).toBe(true);
    expect(items[0].userId).toBeUndefined();
    expect(items[0].user_id).toBeUndefined();
    expect(items[0].email).toBeUndefined();

    // 8. Invalid date on GET -> 400
    const badDate = await invokeHandler(bookingsHandler, {
      method: "GET",
      query: { date: "bad" },
    });
    expect(badDate.status).toBe(400);
  });

  it("maps concurrent DB exclusion constraint (23P01) to 409", async () => {
    const { repo } = createInMemoryRepo({ simulateRace23P01OnInsert: 1 });
    const bookingsHandler = createBookingsHandler({ repo, authenticateBearer, now: fixedNow });
    const res = await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-a" },
      body: { roomId: "a", date: "2026-12-02", startTime: "13:00", endTime: "14:00", title: "Race" },
    });
    expect(res.status).toBe(409);
  });

  it("enforces ownership (403 before 409), soft-cancel, rebook, and GET /api/bookings/mine", async () => {
    const { repo, bookings } = createInMemoryRepo();
    const bookingsHandler = createBookingsHandler({ repo, authenticateBearer, now: fixedNow });
    const mineHandler = createMyBookingsHandler({ repo, authenticateBearer });
    const cancelHandler = createCancelHandler({ repo, authenticateBearer, now: fixedNow });

    await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-a" },
      body: { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "Của A" },
    });

    const bk1Id = "00000000-0000-4000-8000-000000000001";
    const bk2Id = "00000000-0000-4000-8000-000000000002";

    // Unauthenticated mine -> 401
    expect((await invokeHandler(mineHandler, { method: "GET" })).status).toBe(401);

    // Non-owner cancel -> 403 and DB untouched
    const forbidden = await invokeHandler(cancelHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-b" },
      query: { id: bk1Id },
    });
    expect(forbidden.status).toBe(403);
    expect(bookings[0].status).toBe("active");

    // Malformed non-UUID id -> 400 (avoids Postgres 22P02 500)
    expect(
      (
        await invokeHandler(cancelHandler, {
          method: "POST",
          headers: { authorization: "Bearer token-a" },
          query: { id: "unknown-id" },
        })
      ).status,
    ).toBe(400);

    // Unknown valid UUID -> 404
    expect(
      (
        await invokeHandler(cancelHandler, {
          method: "POST",
          headers: { authorization: "Bearer token-a" },
          query: { id: "00000000-0000-4000-8000-000000000099" },
        })
      ).status,
    ).toBe(404);

    // Owner cancel -> 200 (soft-cancel)
    const okCancel = await invokeHandler(cancelHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-a" },
      query: { id: bk1Id },
    });
    expect(okCancel.status).toBe(200);
    expect(bookings[0].status).toBe("cancelled");

    // Non-owner on already cancelled -> still 403 (403 before 409)
    const forbiddenCancelled = await invokeHandler(cancelHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-b" },
      query: { id: bk1Id },
    });
    expect(forbiddenCancelled.status).toBe(403);

    // Owner re-cancelling -> 409
    const doubleCancel = await invokeHandler(cancelHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-a" },
      query: { id: bk1Id },
    });
    expect(doubleCancel.status).toBe(409);

    // Rebook cancelled slot -> 201
    const rebook = await invokeHandler(bookingsHandler, {
      method: "POST",
      headers: { authorization: "Bearer token-b" },
      body: { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "Đặt lại" },
    });
    expect(rebook.status).toBe(201);

    // GET /mine as A shows cancelled booking
    const mineA = await invokeHandler(mineHandler, {
      method: "GET",
      headers: { authorization: "Bearer token-a" },
    });
    expect(mineA.status).toBe(200);
    const listA = mineA.data as unknown as Array<Record<string, unknown>>;
    expect(listA.length).toBe(1);
    expect(listA[0].status).toBe("cancelled");

    // Ended booking: non-owner gets 403, owner gets 409
    const pastNow = () => new Date("2026-12-03T01:00:00.000Z");
    const lateCancelHandler = createCancelHandler({ repo, authenticateBearer, now: pastNow });
    expect(
      (
        await invokeHandler(lateCancelHandler, {
          method: "POST",
          headers: { authorization: "Bearer token-a" },
          query: { id: bk2Id },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await invokeHandler(lateCancelHandler, {
          method: "POST",
          headers: { authorization: "Bearer token-b" },
          query: { id: bk2Id },
        })
      ).status,
    ).toBe(409);
  });
});

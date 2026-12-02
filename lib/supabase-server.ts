import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PublicBookingDto, Room } from "./booking-rules.ts";

export interface StoredBooking {
  id: string;
  room_id: string;
  user_id: string;
  title: string;
  start_at: string;
  end_at: string;
  status: "active" | "cancelled";
  created_at: string;
  cancelled_at: string | null;
}

export interface StoredBookingWithRoom extends StoredBooking {
  room_name: string;
}

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

export type CancelRpcOutcome =
  | "unauthorized"
  | "not_found"
  | "forbidden"
  | "already_cancelled"
  | "already_ended"
  | "cancelled";

export interface BookingsRepository {
  listRooms(): Promise<Room[]>;
  findRoomById(roomId: string): Promise<Room | null>;
  listActiveBookingsInWindow(
    dayStartIso: string,
    dayEndIso: string,
    roomId?: string,
  ): Promise<StoredBooking[]>;
  listPublicSchedule?(
    dayStartIso: string,
    dayEndIso: string,
    roomId?: string,
  ): Promise<PublicBookingDto[]>;
  listBookingsByUser(userId: string): Promise<StoredBookingWithRoom[]>;
  findBookingById(id: string): Promise<StoredBooking | null>;
  insertBooking(input: {
    roomId: string;
    userId: string;
    title: string;
    startAtIso: string;
    endAtIso: string;
  }): Promise<StoredBooking>;
  cancelBooking(id: string, cancelledAtIso: string): Promise<StoredBooking | null>;
  cancelBookingRpc?(
    id: string,
    nowIso: string,
  ): Promise<{ outcome: CancelRpcOutcome; booking?: StoredBooking; roomName?: string }>;
}

export interface ApiRequestLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponseLike {
  status(code: number): { json(body: unknown): void };
}

function getSupabaseEnv(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    process.env.VITE_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_ANON_KEY");
  }
  return { url, key };
}

function createSupabaseClientForHeader(authHeader?: string): SupabaseClient {
  const { url, key } = getSupabaseEnv();
  const headers: Record<string, string> = {};
  if (authHeader && authHeader.startsWith("Bearer ")) {
    headers.Authorization = authHeader;
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: Object.keys(headers).length > 0 ? { headers } : undefined,
  });
}

/** Extract single string value from header or query param. */
export function firstString(
  val: string | string[] | undefined,
): string | undefined {
  if (typeof val === "string") return val;
  if (Array.isArray(val)) return val[0];
  return undefined;
}

/** Verify Bearer JWT against Supabase Auth on the server. */
export async function authenticateBearer(
  authHeader?: string,
): Promise<AuthenticatedUser | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;

  const supabase = createSupabaseClientForHeader();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }
  return {
    id: data.user.id,
    email: data.user.email ?? undefined,
  };
}

/** Create PostgreSQL-backed BookingsRepository scoped to caller JWT. */
export function createSupabaseBookingsRepository(
  authHeader?: string,
): BookingsRepository {
  const getClient = () => createSupabaseClientForHeader(authHeader);

  return {
    async listRooms() {
      const { data, error } = await getClient()
        .from("rooms")
        .select("id, name, capacity, location")
        .order("id", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Room[];
    },

    async findRoomById(roomId: string) {
      const { data, error } = await getClient()
        .from("rooms")
        .select("id, name, capacity, location")
        .eq("id", roomId)
        .maybeSingle();
      if (error) throw error;
      return (data as Room | null) ?? null;
    },

    async listPublicSchedule(dayStartIso, dayEndIso, roomId) {
      const { data, error } = await getClient().rpc("get_public_schedule", {
        p_day_start: dayStartIso,
        p_day_end: dayEndIso,
        p_room_id: roomId && roomId !== "all" ? roomId : null,
      });
      if (error) throw error;
      return (
        (data ?? []) as Array<{
          id: string;
          room_id: string;
          title: string;
          start_at: string;
          end_at: string;
          is_mine: boolean;
        }>
      ).map((row) => ({
        id: row.id,
        roomId: row.room_id,
        title: row.title,
        startAt: row.start_at,
        endAt: row.end_at,
        isMine: Boolean(row.is_mine),
      }));
    },

    async listActiveBookingsInWindow(dayStartIso, dayEndIso, roomId) {
      const items = await this.listPublicSchedule!(dayStartIso, dayEndIso, roomId);
      return items.map((item) => ({
        id: item.id,
        room_id: item.roomId,
        user_id: "",
        title: item.title,
        start_at: item.startAt,
        end_at: item.endAt,
        status: "active" as const,
        created_at: item.startAt,
        cancelled_at: null,
      }));
    },

    async listBookingsByUser(userId: string) {
      const supabase = getClient();
      const [bookingsRes, roomsRes] = await Promise.all([
        supabase
          .from("bookings")
          .select(
            "id, room_id, user_id, title, start_at, end_at, status, created_at, cancelled_at",
          )
          .eq("user_id", userId)
          .order("start_at", { ascending: false }),
        supabase.from("rooms").select("id, name"),
      ]);
      if (bookingsRes.error) throw bookingsRes.error;
      if (roomsRes.error) throw roomsRes.error;

      const roomMap = new Map(
        ((roomsRes.data ?? []) as Array<{ id: string; name: string }>).map(
          (r) => [r.id, r.name],
        ),
      );
      return ((bookingsRes.data ?? []) as StoredBooking[]).map((b) => ({
        ...b,
        room_name: roomMap.get(b.room_id) ?? b.room_id,
      }));
    },

    async findBookingById(id: string) {
      const { data, error } = await getClient()
        .from("bookings")
        .select(
          "id, room_id, user_id, title, start_at, end_at, status, created_at, cancelled_at",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return (data as StoredBooking | null) ?? null;
    },

    async insertBooking(input) {
      const { data, error } = await getClient()
        .from("bookings")
        .insert({
          room_id: input.roomId,
          user_id: input.userId,
          title: input.title,
          start_at: input.startAtIso,
          end_at: input.endAtIso,
          status: "active",
        })
        .select(
          "id, room_id, user_id, title, start_at, end_at, status, created_at, cancelled_at",
        )
        .single();
      if (error) throw error;
      return data as StoredBooking;
    },

    async cancelBooking(id: string, cancelledAtIso: string) {
      const { data, error } = await getClient()
        .from("bookings")
        .update({
          status: "cancelled",
          cancelled_at: cancelledAtIso,
        })
        .eq("id", id)
        .eq("status", "active")
        .select(
          "id, room_id, user_id, title, start_at, end_at, status, created_at, cancelled_at",
        )
        .maybeSingle();
      if (error) throw error;
      return (data as StoredBooking | null) ?? null;
    },

    async cancelBookingRpc(id: string, nowIso: string) {
      const supabase = getClient();
      const { data, error } = await supabase.rpc("cancel_booking_for_user", {
        p_booking_id: id,
        p_now: nowIso,
      });
      if (error) throw error;
      const row = (
        data as Array<{
          outcome: CancelRpcOutcome;
          id: string | null;
          room_id: string | null;
          user_id: string | null;
          title: string | null;
          start_at: string | null;
          end_at: string | null;
          status: "active" | "cancelled" | null;
          created_at: string | null;
          cancelled_at: string | null;
        }> | null
      )?.[0];

      if (!row) {
        return { outcome: "not_found" as const };
      }
      if (row.outcome !== "cancelled" || !row.id || !row.room_id) {
        return { outcome: row.outcome };
      }
      const room = await this.findRoomById(row.room_id);
      return {
        outcome: "cancelled" as const,
        roomName: room?.name ?? row.room_id,
        booking: {
          id: row.id,
          room_id: row.room_id,
          user_id: row.user_id ?? "",
          title: row.title ?? "",
          start_at: row.start_at ?? "",
          end_at: row.end_at ?? "",
          status: row.status ?? "cancelled",
          created_at: row.created_at ?? "",
          cancelled_at: row.cancelled_at,
        },
      };
    },
  };
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Room } from "./booking-rules.ts";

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

export interface BookingsRepository {
  listRooms(): Promise<Room[]>;
  findRoomById(roomId: string): Promise<Room | null>;
  listActiveBookingsInWindow(
    dayStartIso: string,
    dayEndIso: string,
    roomId?: string,
  ): Promise<StoredBooking[]>;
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

let cachedAdmin: SupabaseClient | null = null;

/** Create or reuse the server-only Supabase admin client. */
export function getSupabaseAdmin(): SupabaseClient {
  if (cachedAdmin) return cachedAdmin;
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  cachedAdmin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdmin;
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

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }
  return {
    id: data.user.id,
    email: data.user.email ?? undefined,
  };
}

/** Create PostgreSQL-backed BookingsRepository using Supabase admin client. */
export function createSupabaseBookingsRepository(): BookingsRepository {
  return {
    async listRooms() {
      const { data, error } = await getSupabaseAdmin()
        .from("rooms")
        .select("id, name, capacity, location")
        .order("id", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Room[];
    },

    async findRoomById(roomId: string) {
      const { data, error } = await getSupabaseAdmin()
        .from("rooms")
        .select("id, name, capacity, location")
        .eq("id", roomId)
        .maybeSingle();
      if (error) throw error;
      return (data as Room | null) ?? null;
    },

    async listActiveBookingsInWindow(dayStartIso, dayEndIso, roomId) {
      let query = getSupabaseAdmin()
        .from("bookings")
        .select(
          "id, room_id, user_id, title, start_at, end_at, status, created_at, cancelled_at",
        )
        .eq("status", "active")
        .lt("start_at", dayEndIso)
        .gt("end_at", dayStartIso)
        .order("start_at", { ascending: true });

      if (roomId && roomId !== "all") {
        query = query.eq("room_id", roomId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as StoredBooking[];
    },

    async listBookingsByUser(userId: string) {
      const supabase = getSupabaseAdmin();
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
      const { data, error } = await getSupabaseAdmin()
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
      const { data, error } = await getSupabaseAdmin()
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
      const { data, error } = await getSupabaseAdmin()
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
  };
}

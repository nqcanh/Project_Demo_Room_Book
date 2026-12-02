import type {
  BookingInput,
  MyBookingDto,
  PublicBookingDto,
  Room,
} from "../../lib/booking-rules";
import { isSupabaseConfigured, supabase } from "./supabase";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, { ...options, headers });
  const rawText = await response.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const msg =
      typeof parsed === "object" &&
      parsed !== null &&
      "error" in parsed &&
      typeof (parsed as { error?: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `Yêu cầu thất bại (${response.status}).`;
    throw new ApiError(response.status, msg);
  }

  return parsed as T;
}

export function fetchRooms(): Promise<Room[]> {
  return requestJson<Room[]>("/api/rooms");
}

export function fetchBookings(
  date: string,
  roomId?: string,
): Promise<PublicBookingDto[]> {
  const params = new URLSearchParams({ date });
  if (roomId && roomId !== "all") {
    params.set("roomId", roomId);
  }
  return requestJson<PublicBookingDto[]>(`/api/bookings?${params.toString()}`);
}

export function fetchMyBookings(): Promise<MyBookingDto[]> {
  return requestJson<MyBookingDto[]>("/api/bookings/mine");
}

export function createBooking(input: BookingInput): Promise<MyBookingDto> {
  return requestJson<MyBookingDto>("/api/bookings", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function cancelBooking(id: string): Promise<MyBookingDto> {
  return requestJson<MyBookingDto>(`/api/bookings/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
  });
}

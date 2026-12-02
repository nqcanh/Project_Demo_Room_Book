// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthModal } from "../src/components/AuthModal";
import { BookingModal } from "../src/components/BookingModal";
import { ScheduleView } from "../src/components/ScheduleView";
import App from "../src/App";
import { ApiError } from "../src/lib/api";
import { getDayRangeUtc, getTodayHoChiMinh } from "../lib/booking-rules";

const authMocks = vi.hoisted(() => {
  if (typeof window !== "undefined" && !window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
  }
  return {
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signInWithOAuth: vi.fn(),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    onAuthStateChange: vi.fn().mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    }),
  };
});

const apiMocks = vi.hoisted(() => ({
  fetchRooms: vi.fn(),
  fetchBookings: vi.fn(),
  fetchMyBookings: vi.fn(),
  createBooking: vi.fn(),
  cancelBooking: vi.fn(),
}));

vi.mock("../src/lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: authMocks,
  },
}));

vi.mock("../src/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/api")>();
  return {
    ...actual,
    fetchRooms: apiMocks.fetchRooms,
    fetchBookings: apiMocks.fetchBookings,
    fetchMyBookings: apiMocks.fetchMyBookings,
    createBooking: apiMocks.createBooking,
    cancelBooking: apiMocks.cancelBooking,
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const sampleRooms = [
  { id: "a", name: "Phòng A", capacity: 6, location: "Tầng 2" },
  { id: "b", name: "Phòng B", capacity: 10, location: "Tầng 2" },
  { id: "c", name: "Phòng C", capacity: 4, location: "Tầng 3" },
];

describe("AuthModal", () => {
  it("toggles Sign-In / Sign-Up, submits Email+Password, shows error on failure, and triggers GitHub OAuth", async () => {
    authMocks.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "Invalid login credentials" },
    });
    authMocks.signUp.mockResolvedValueOnce({
      data: { session: { access_token: "tok" }, user: { id: "u1", email: "a@fpt.edu.vn" } },
      error: null,
    });
    authMocks.signInWithOAuth.mockResolvedValueOnce({ data: {}, error: null });

    const onAuthenticated = vi.fn();
    const onClose = vi.fn();

    render(
      <AuthModal
        open={true}
        initialMode="signin"
        onClose={onClose}
        onAuthenticated={onAuthenticated}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: "a@fpt.edu.vn" },
    });
    fireEvent.change(screen.getByLabelText(/Mật khẩu/i), {
      target: { value: "secret123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Đăng nhập$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Invalid login credentials/i);
    });

    fireEvent.click(screen.getByRole("tab", { name: /Đăng ký/i }));
    fireEvent.click(screen.getByRole("button", { name: /Tạo tài khoản/i }));

    await waitFor(() => {
      expect(authMocks.signUp).toHaveBeenCalledWith({
        email: "a@fpt.edu.vn",
        password: "secret123",
      });
      expect(onAuthenticated).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    await waitFor(() => {
      expect(authMocks.signInWithOAuth).toHaveBeenCalledWith({
        provider: "github",
        options: { redirectTo: window.location.origin },
      });
    });
  });
});

describe("BookingModal", () => {
  it("preserves inputs and displays inline 409 conflict error, then creates booking on 201", async () => {
    apiMocks.createBooking
      .mockRejectedValueOnce(new ApiError(409, "Khung giờ này đã có lịch đặt trùng."))
      .mockResolvedValueOnce({
        id: "bk-new",
        roomId: "a",
        roomName: "Phòng A",
        title: "Học nhóm React",
        startAt: "2099-12-02T02:30:00.000Z",
        endAt: "2099-12-02T03:30:00.000Z",
        status: "active",
        createdAt: "2099-12-02T01:00:00.000Z",
        cancelledAt: null,
      });

    const onCreated = vi.fn();
    const onClose = vi.fn();

    render(
      <BookingModal
        open={true}
        rooms={sampleRooms}
        defaultRoomId="a"
        defaultDate="2099-12-02"
        defaultStartTime="09:30"
        onClose={onClose}
        onCreated={onCreated}
        onUnauthorized={vi.fn()}
      />,
    );

    const titleInput = screen.getByLabelText(/Mục đích/i) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "Học nhóm React" } });
    fireEvent.change(screen.getByLabelText(/Đến giờ/i), { target: { value: "10:30" } });

    fireEvent.click(screen.getByRole("button", { name: /Xác nhận đặt phòng/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/đã có lịch đặt trùng/i);
    });
    expect(titleInput.value).toBe("Học nhóm React");
    expect(onCreated).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Xác nhận đặt phòng/i }));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});

describe("ScheduleView", () => {
  it("renders half-hour bookings with Của tôi badge, requires auth for booking when logged out, and supports My Bookings cancel", async () => {
    const todayStr = getTodayHoChiMinh();
    const todayStartMs = new Date(getDayRangeUtc(todayStr)!.dayStartIso).getTime();
    const atToday = (hours: number, mins = 0) =>
      new Date(todayStartMs + (hours * 60 + mins) * 60 * 1000).toISOString();

    apiMocks.fetchRooms.mockResolvedValue(sampleRooms);
    apiMocks.fetchBookings.mockResolvedValue([
      {
        id: "bk-1",
        roomId: "a",
        title: "Ôn tập React",
        startAt: atToday(9, 30),
        endAt: atToday(10, 30),
        isMine: true,
      },
      {
        id: "bk-2",
        roomId: "b",
        title: "Nhóm khác",
        startAt: atToday(10, 0),
        endAt: atToday(11, 0),
        isMine: false,
      },
    ]);
    apiMocks.fetchMyBookings.mockResolvedValue([
      {
        id: "bk-1",
        roomId: "a",
        roomName: "Phòng A",
        title: "Ôn tập React",
        startAt: "2099-12-02T02:30:00.000Z",
        endAt: "2099-12-02T03:30:00.000Z",
        status: "active",
        createdAt: "2099-12-02T01:00:00.000Z",
        cancelledAt: null,
      },
    ]);
    apiMocks.cancelBooking.mockResolvedValue({
      id: "bk-1",
      roomId: "a",
      roomName: "Phòng A",
      title: "Ôn tập React",
      startAt: "2099-12-02T02:30:00.000Z",
      endAt: "2099-12-02T03:30:00.000Z",
      status: "cancelled",
      createdAt: "2099-12-02T01:00:00.000Z",
      cancelledAt: "2099-12-02T01:30:00.000Z",
    });

    const onRequireAuth = vi.fn();
    const { rerender } = render(
      <ScheduleView
        selectedRoom="all"
        onSelectRoom={vi.fn()}
        currentUserEmail={null}
        onRequireAuth={onRequireAuth}
        initialTab="schedule"
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/09:30–10:30/).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText("Của tôi").length).toBeGreaterThan(0);

    // Clicking book button while logged out triggers auth prompt
    fireEvent.click(screen.getByRole("button", { name: /\+ Đặt phòng/i }));
    expect(onRequireAuth).toHaveBeenCalledTimes(1);

    // Re-render as authenticated user and open My Bookings
    rerender(
      <ScheduleView
        selectedRoom="all"
        onSelectRoom={vi.fn()}
        currentUserEmail="a@fpt.edu.vn"
        onRequireAuth={onRequireAuth}
        initialTab="schedule"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Lịch của tôi/i }));

    await waitFor(() => {
      expect(apiMocks.fetchMyBookings).toHaveBeenCalled();
      expect(screen.getByRole("button", { name: /Hủy lịch/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Hủy lịch/i }));
    fireEvent.click(screen.getByRole("button", { name: /Xác nhận hủy/i }));

    await waitFor(() => {
      expect(apiMocks.cancelBooking).toHaveBeenCalledWith("bk-1");
    });
  });

  it("handles 401 on My Bookings by prompting auth", async () => {
    apiMocks.fetchRooms.mockResolvedValue(sampleRooms);
    apiMocks.fetchBookings.mockResolvedValue([]);
    apiMocks.fetchMyBookings.mockRejectedValueOnce(new ApiError(401, "Phiên hết hạn"));

    const onRequireAuth = vi.fn();
    render(
      <ScheduleView
        selectedRoom="all"
        onSelectRoom={vi.fn()}
        currentUserEmail="a@fpt.edu.vn"
        onRequireAuth={onRequireAuth}
        initialTab="mine"
      />,
    );

    await waitFor(() => {
      expect(onRequireAuth).toHaveBeenCalled();
    });
  });
});

describe("App integration regressions", () => {
  it("does not reopen AuthModal on dismiss after 401 on My Bookings, and does not double-fetch My Bookings", async () => {
    window.scrollTo = vi.fn();
    authMocks.getSession.mockResolvedValue({
      data: { session: { access_token: "tok", user: { email: "a@fpt.edu.vn" } } },
    });
    apiMocks.fetchRooms.mockResolvedValue(sampleRooms);
    apiMocks.fetchBookings.mockResolvedValue([]);
    apiMocks.fetchMyBookings.mockRejectedValueOnce(new ApiError(401, "Phiên hết hạn"));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Menu tài khoản/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Menu tài khoản/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Lịch của tôi/i }));

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: /Đăng nhập sinh viên/i })).toBeInTheDocument();
    });

    // Closing AuthModal must NOT immediately reopen it
    fireEvent.click(screen.getByRole("button", { name: /Đóng hộp thoại đăng nhập/i }));
    expect(screen.queryByRole("dialog", { name: /Đăng nhập sinh viên/i })).not.toBeInTheDocument();
    expect(apiMocks.fetchMyBookings).toHaveBeenCalledTimes(1);
  });

  it("does not reopen BookingModal when navigating to My Bookings after closing it", async () => {
    window.scrollTo = vi.fn();
    authMocks.getSession.mockResolvedValue({
      data: { session: { access_token: "tok", user: { email: "a@fpt.edu.vn" } } },
    });
    apiMocks.fetchRooms.mockResolvedValue(sampleRooms);
    apiMocks.fetchBookings.mockResolvedValue([]);
    apiMocks.fetchMyBookings.mockResolvedValue([]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Menu tài khoản/i })).toBeInTheDocument();
    });

    // Click Header "Đặt phòng ngay"
    fireEvent.click(screen.getAllByRole("button", { name: /Đặt phòng ngay/i })[0]);
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: /Tạo lịch đặt phòng/i })).toBeInTheDocument();
    });

    // Close BookingModal
    fireEvent.click(screen.getByRole("button", { name: /Đóng hộp thoại đặt phòng/i }));
    expect(screen.queryByRole("dialog", { name: /Tạo lịch đặt phòng/i })).not.toBeInTheDocument();

    // Navigate to My Bookings via avatar menu -> BookingModal must stay closed
    fireEvent.click(screen.getByRole("button", { name: /Menu tài khoản/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Lịch của tôi/i }));
    await waitFor(() => {
      expect(apiMocks.fetchMyBookings).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole("dialog", { name: /Tạo lịch đặt phòng/i })).not.toBeInTheDocument();
  });
});

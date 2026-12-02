import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  formatDateHoChiMinh,
  formatTimeHoChiMinh,
  getDayRangeUtc,
  getTodayHoChiMinh,
  intervalsOverlap,
  type MyBookingDto,
  type PublicBookingDto,
  type Room,
} from "../../lib/booking-rules";
import {
  ApiError,
  cancelBooking,
  fetchBookings,
  fetchMyBookings,
  fetchRooms,
} from "../lib/api";
import { BookingModal } from "./BookingModal";

interface ScheduleViewProps {
  selectedRoom: string;
  onSelectRoom: (id: string) => void;
  currentUserEmail: string | null;
  onRequireAuth: () => void;
  tab?: "schedule" | "mine";
  onTabChange?: (tab: "schedule" | "mine") => void;
  initialTab?: "schedule" | "mine";
  externalBookingOpen?: boolean;
  onExternalBookingClose?: () => void;
}

const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const COLOR_BY_ROOM: Record<string, string> = {
  a: "mint",
  b: "blue",
  c: "sand",
};

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function ScheduleView({
  selectedRoom,
  onSelectRoom,
  currentUserEmail,
  onRequireAuth,
  tab: controlledTab,
  onTabChange,
  initialTab = "schedule",
  externalBookingOpen = false,
  onExternalBookingClose,
}: ScheduleViewProps) {
  const [localTab, setLocalTab] = useState<"schedule" | "mine">(initialTab);
  const tab = controlledTab ?? localTab;
  const setTab = useCallback(
    (next: "schedule" | "mine") => {
      if (onTabChange) {
        onTabChange(next);
      } else {
        setLocalTab(next);
      }
    },
    [onTabChange],
  );

  const [selectedDate, setSelectedDate] = useState(() => getTodayHoChiMinh());
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<PublicBookingDto[]>([]);
  const [myBookings, setMyBookings] = useState<MyBookingDto[]>([]);
  const [snapshotNowMs, setSnapshotNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [localModalOpen, setLocalModalOpen] = useState(false);
  const [modalPrefill, setModalPrefill] = useState<{
    roomId: string;
    startTime: string;
  }>({ roomId: "a", startTime: "09:00" });
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const onRequireAuthRef = useRef(onRequireAuth);
  useEffect(() => {
    onRequireAuthRef.current = onRequireAuth;
  }, [onRequireAuth]);

  const roomsRef = useRef<Room[]>([]);
  useEffect(() => {
    roomsRef.current = rooms;
  }, [rooms]);

  const activeRequestIdRef = useRef(0);

  const loadScheduleData = useCallback(async () => {
    const reqId = ++activeRequestIdRef.current;
    setLoading(true);
    setError("");
    try {
      const [roomRows, bookingRows] = await Promise.all([
        roomsRef.current.length > 0
          ? Promise.resolve(roomsRef.current)
          : fetchRooms(),
        fetchBookings(selectedDate, selectedRoom),
      ]);
      if (activeRequestIdRef.current !== reqId) return;
      if (roomsRef.current.length === 0) setRooms(roomRows);
      setBookings(bookingRows);
      setSnapshotNowMs(Date.now());
    } catch (err) {
      if (activeRequestIdRef.current !== reqId) return;
      setError(
        err instanceof Error ? err.message : "Không thể tải dữ liệu lịch phòng.",
      );
    } finally {
      if (activeRequestIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [selectedDate, selectedRoom]);

  const loadMyBookingsData = useCallback(async () => {
    const reqId = ++activeRequestIdRef.current;
    if (!currentUserEmail) {
      setMyBookings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [roomRows, mine] = await Promise.all([
        roomsRef.current.length > 0
          ? Promise.resolve(roomsRef.current)
          : fetchRooms(),
        fetchMyBookings(),
      ]);
      if (activeRequestIdRef.current !== reqId) return;
      if (roomsRef.current.length === 0) setRooms(roomRows);
      setMyBookings(mine);
      setSnapshotNowMs(Date.now());
    } catch (err) {
      if (activeRequestIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        setError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
        onRequireAuthRef.current();
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách lịch của bạn.",
        );
      }
    } finally {
      if (activeRequestIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [currentUserEmail]);

  useEffect(() => {
    if (tab === "schedule") {
      void loadScheduleData();
    } else {
      void loadMyBookingsData();
    }
    return () => {
      activeRequestIdRef.current += 1;
    };
  }, [tab, loadScheduleData, loadMyBookingsData]);

  const bookingModalOpen =
    localModalOpen || (Boolean(currentUserEmail) && externalBookingOpen);

  function handleOpenBooking(roomId: string, startTime = "09:00") {
    if (!currentUserEmail) {
      onRequireAuthRef.current();
      return;
    }
    setModalPrefill({ roomId, startTime });
    setLocalModalOpen(true);
  }

  function handleCloseBookingModal() {
    setLocalModalOpen(false);
    if (externalBookingOpen && onExternalBookingClose) {
      onExternalBookingClose();
    }
  }

  function handleSwitchToMine() {
    if (!currentUserEmail) {
      onRequireAuthRef.current();
      return;
    }
    setTab("mine");
  }

  async function handleConfirmCancel(id: string) {
    setCancellingId(id);
    setError("");
    try {
      await cancelBooking(id);
      setConfirmCancelId(null);
      setNotice("Đã hủy lịch đặt phòng và giải phóng khung giờ.");
      await Promise.all([loadMyBookingsData(), loadScheduleData()]);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
        onRequireAuthRef.current();
      } else {
        setError(
          err instanceof Error ? err.message : "Không thể hủy lịch đặt phòng.",
        );
      }
    } finally {
      setCancellingId(null);
    }
  }

  const dayStartMs = useMemo(() => {
    const range = getDayRangeUtc(selectedDate);
    return range ? new Date(range.dayStartIso).getTime() : 0;
  }, [selectedDate]);

  const visibleRooms = useMemo(
    () => rooms.filter((r) => selectedRoom === "all" || r.id === selectedRoom),
    [rooms, selectedRoom],
  );

  return (
    <div className="js-reveal">
      <div className="rb-subpage-head">
        <div className="rb-eyebrow">
          <span className="rb-eyebrow-line" />
          <span>Dữ liệu thời gian thực · GMT+7</span>
        </div>
        <h1>{tab === "schedule" ? "Lịch phòng học" : "Lịch của tôi"}</h1>
        <p>
          {tab === "schedule"
            ? "Chọn ngày và phòng học để kiểm tra khung giờ trống (07:00–21:00). Hai lịch liền kề được phép, lịch trùng bị chặn ở máy chủ."
            : "Quản lý toàn bộ các lịch bạn đã tạo. Chỉ chủ lịch mới có quyền hủy lịch đang hoạt động."}
        </p>
      </div>

      <div className="rb-toolbar">
        <div className="rb-filter-group" role="group" aria-label="Lọc theo phòng">
          <button
            type="button"
            className={`rb-chip ${tab === "schedule" && selectedRoom === "all" ? "active" : ""}`}
            onClick={() => {
              setTab("schedule");
              onSelectRoom("all");
            }}
          >
            Tất cả phòng
          </button>
          {rooms.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rb-chip ${tab === "schedule" && selectedRoom === item.id ? "active" : ""}`}
              onClick={() => {
                setTab("schedule");
                onSelectRoom(item.id);
              }}
            >
              {item.name}
            </button>
          ))}
          <button
            type="button"
            className={`rb-chip ${tab === "mine" ? "active" : ""}`}
            onClick={handleSwitchToMine}
          >
            Lịch của tôi
          </button>
        </div>

        <div className="rb-filter-group">
          {tab === "schedule" && (
            <div className="rb-date-nav">
              <button
                type="button"
                className="rb-date-step"
                aria-label="Ngày trước"
                onClick={() => setSelectedDate((d) => shiftDate(d, -1))}
              >
                ‹
              </button>
              <input
                type="date"
                className="rb-date-input"
                aria-label="Chọn ngày xem lịch"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
              />
              <button
                type="button"
                className="rb-date-step"
                aria-label="Ngày sau"
                onClick={() => setSelectedDate((d) => shiftDate(d, 1))}
              >
                ›
              </button>
            </div>
          )}

          <button
            type="button"
            className="rb-btn rb-btn-navy"
            onClick={() =>
              handleOpenBooking(
                selectedRoom !== "all" ? selectedRoom : (rooms[0]?.id ?? "a"),
              )
            }
          >
            + Đặt phòng
          </button>
        </div>
      </div>

      {notice && (
        <div className="rb-notice" role="status">
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="rb-error-banner" role="alert">
          {error}
        </div>
      )}

      {loading && (
        <div className="rb-state-box" role="status">
          Đang tải dữ liệu từ máy chủ...
        </div>
      )}

      {!loading && tab === "schedule" && (
        <>
          {visibleRooms.length === 0 ? (
            <div className="rb-state-box">
              Chưa có danh sách phòng để hiển thị.
            </div>
          ) : (
            <div className="rb-table-card">
              <table className="rb-table">
                <caption>
                  Ngày {selectedDate} (Asia/Ho_Chi_Minh) · Bấm vào ô trống “—” để
                  đặt nhanh khung giờ tương ứng
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Phòng / giờ</th>
                    {HOURS.map((hour) => (
                      <th scope="col" key={hour}>
                        {String(hour).padStart(2, "0")}:00
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleRooms.map((item) => (
                    <tr key={item.id}>
                      <th scope="row">
                        <strong>{item.name}</strong>
                        <small>
                          {item.capacity} chỗ · {item.location}
                        </small>
                      </th>
                      {HOURS.map((hour) => {
                        const cellStartIso = new Date(
                          dayStartMs + hour * 60 * 60 * 1000,
                        ).toISOString();
                        const cellEndIso = new Date(
                          dayStartMs + (hour + 1) * 60 * 60 * 1000,
                        ).toISOString();
                        const cellBookings = bookings.filter(
                          (b) =>
                            b.roomId === item.id &&
                            intervalsOverlap(
                              b.startAt,
                              b.endAt,
                              cellStartIso,
                              cellEndIso,
                            ),
                        );

                        return (
                          <td key={hour}>
                            {cellBookings.length > 0 ? (
                              <div className="rb-slot-stack">
                                {cellBookings.map((booking) => (
                                  <div
                                    key={booking.id}
                                    className={`rb-slot ${
                                      booking.isMine
                                        ? "violet"
                                        : (COLOR_BY_ROOM[item.id] ?? "mint")
                                    }`}
                                  >
                                    <strong>
                                      {booking.title}
                                      {booking.isMine && (
                                        <span className="rb-slot-mine-badge">
                                          Của tôi
                                        </span>
                                      )}
                                    </strong>
                                    <small>
                                      {formatTimeHoChiMinh(booking.startAt)}–
                                      {formatTimeHoChiMinh(booking.endAt)}
                                    </small>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="rb-empty-slot-btn"
                                aria-label={`Đặt ${item.name} lúc ${String(hour).padStart(2, "0")}:00`}
                                onClick={() =>
                                  handleOpenBooking(
                                    item.id,
                                    `${String(hour).padStart(2, "0")}:00`,
                                  )
                                }
                              >
                                —
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!loading && tab === "mine" && (
        <>
          {myBookings.length === 0 ? (
            <div className="rb-state-box">
              Bạn chưa có lịch đặt phòng nào. Hãy bấm “+ Đặt phòng” để tạo lịch
              đầu tiên.
            </div>
          ) : (
            <div className="rb-my-bookings-list">
              {myBookings.map((b) => {
                const isEnded = new Date(b.endAt).getTime() <= snapshotNowMs;
                const canCancel = b.status === "active" && !isEnded;
                return (
                  <article key={b.id} className="rb-my-booking-card">
                    <div className="rb-my-booking-top">
                      <span className="rb-tag">{b.roomName}</span>
                      <span className={`rb-status-pill ${b.status}`}>
                        {b.status === "active" ? "Đang hoạt động" : "Đã hủy"}
                      </span>
                    </div>
                    <h3>{b.title}</h3>
                    <p style={{ fontSize: 14, color: "var(--slate)" }}>
                      {formatDateHoChiMinh(b.startAt)} ·{" "}
                      {formatTimeHoChiMinh(b.startAt)}–
                      {formatTimeHoChiMinh(b.endAt)} (GMT+7)
                    </p>
                    {canCancel && (
                      <div className="rb-filter-group" style={{ marginTop: 6 }}>
                        {confirmCancelId === b.id ? (
                          <>
                            <button
                              type="button"
                              className="rb-btn-danger-soft"
                              disabled={cancellingId === b.id}
                              onClick={() => handleConfirmCancel(b.id)}
                            >
                              {cancellingId === b.id
                                ? "Đang hủy..."
                                : "Xác nhận hủy"}
                            </button>
                            <button
                              type="button"
                              className="rb-chip"
                              disabled={cancellingId === b.id}
                              onClick={() => setConfirmCancelId(null)}
                            >
                              Giữ lại
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="rb-btn-danger-soft"
                            onClick={() => setConfirmCancelId(b.id)}
                          >
                            Hủy lịch
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <div className="rb-panel-grid">
        <article className="rb-panel">
          <h3>Luồng hoạt động</h3>
          <p>
            Đăng nhập → Chọn ngày &amp; phòng → Xác nhận → Lưu Postgres → Reload
            vẫn còn → Quản lý &amp; Hủy lịch của mình.
          </p>
        </article>
        <article className="rb-panel">
          <h3>Quy tắc áp dụng</h3>
          <p>
            Khung 07:00–21:00 (GMT+7), bước 30 phút, tối đa 3 giờ/lượt. Hai
            lịch liền kề được phép; chỉ chủ lịch mới có quyền hủy.
          </p>
        </article>
      </div>

      <BookingModal
        open={bookingModalOpen}
        rooms={rooms}
        defaultRoomId={
          modalPrefill.roomId ||
          (selectedRoom !== "all" ? selectedRoom : (rooms[0]?.id ?? "a"))
        }
        defaultDate={selectedDate}
        defaultStartTime={modalPrefill.startTime}
        onClose={handleCloseBookingModal}
        onCreated={(created) => {
          setNotice(
            `Đã đặt ${created.roomName} (${formatTimeHoChiMinh(created.startAt)}–${formatTimeHoChiMinh(created.endAt)}) thành công.`,
          );
          void loadScheduleData();
          if (tab === "mine") void loadMyBookingsData();
        }}
        onUnauthorized={onRequireAuth}
      />
    </div>
  );
}

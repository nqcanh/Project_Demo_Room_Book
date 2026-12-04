import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  getTodayHoChiMinh,
  validateBookingInput,
  type MyBookingDto,
  type Room,
} from "../../lib/booking-rules";
import { ApiError, createBooking } from "../lib/api";

interface BookingModalProps {
  open: boolean;
  rooms: Room[];
  defaultRoomId: string;
  defaultDate: string;
  defaultStartTime?: string;
  onClose: () => void;
  onCreated: (booking: MyBookingDto) => void;
  onUnauthorized: () => void;
}

function buildTimeOptions(
  startHour: number,
  startMin: number,
  endHour: number,
  endMin: number,
): string[] {
  const options: string[] = [];
  let cur = startHour * 60 + startMin;
  const max = endHour * 60 + endMin;
  while (cur <= max) {
    const h = String(Math.floor(cur / 60)).padStart(2, "0");
    const m = String(cur % 60).padStart(2, "0");
    options.push(`${h}:${m}`);
    cur += 30;
  }
  return options;
}

const START_TIMES = buildTimeOptions(7, 0, 20, 30);
const END_TIMES = buildTimeOptions(7, 30, 21, 0);

function addOneHour(timeStr: string): string {
  const [h, m] = timeStr.split(":").map(Number);
  const next = Math.min(h * 60 + m + 60, 21 * 60);
  return `${String(Math.floor(next / 60)).padStart(2, "0")}:${String(next % 60).padStart(2, "0")}`;
}

function BookingModalContent({
  rooms,
  defaultRoomId,
  defaultDate,
  defaultStartTime = "09:00",
  onClose,
  onCreated,
  onUnauthorized,
}: Omit<BookingModalProps, "open">) {
  const initialRoom =
    defaultRoomId && defaultRoomId !== "all"
      ? defaultRoomId
      : (rooms[0]?.id ?? "a");
  const initialStart = START_TIMES.includes(defaultStartTime)
    ? defaultStartTime
    : "09:00";

  const [roomId, setRoomId] = useState(initialRoom);
  const [date, setDate] = useState(defaultDate || getTodayHoChiMinh());
  const [startTime, setStartTime] = useState(initialStart);
  const [endTime, setEndTime] = useState(addOneHour(initialStart));
  const [title, setTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const minDate = useMemo(() => getTodayHoChiMinh(), []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    const check = validateBookingInput({ roomId, date, startTime, endTime, title });
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createBooking({
        roomId,
        date,
        startTime,
        endTime,
        title: check.value.title,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
        onUnauthorized();
      } else {
        setError(
          err instanceof Error ? err.message : "Không thể tạo lịch đặt phòng.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="rb-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="rb-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-modal-title"
      >
        <div className="rb-modal-head">
          <div>
            <span className="rb-tag">Đặt phòng học nhóm</span>
            <h2 id="booking-modal-title">Tạo lịch đặt phòng</h2>
          </div>
          <button
            type="button"
            className="rb-modal-close"
            aria-label="Đóng hộp thoại đặt phòng"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {error && (
          <div className="rb-error-banner" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="rb-form">
          <div className="rb-field">
            <label htmlFor="booking-room">Phòng học</label>
            <select
              id="booking-room"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              disabled={submitting}
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.capacity} chỗ · {r.location}
                </option>
              ))}
            </select>
          </div>

          <div className="rb-field">
            <label htmlFor="booking-date">Ngày đặt (GMT+7)</label>
            <input
              id="booking-date"
              type="date"
              min={minDate}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="rb-form-row">
            <div className="rb-field">
              <label htmlFor="booking-start">Từ giờ</label>
              <select
                id="booking-start"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                disabled={submitting}
              >
                {START_TIMES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="rb-field">
              <label htmlFor="booking-end">Đến giờ</label>
              <select
                id="booking-end"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                disabled={submitting}
              >
                {END_TIMES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rb-field">
            <label htmlFor="booking-title">Mục đích buổi học / họp</label>
            <input
              id="booking-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Học nhóm React, Review Sprint 1..."
              disabled={submitting}
              required
            />
          </div>

          <button
            type="submit"
            className="rb-btn rb-btn-navy rb-btn-full"
            disabled={submitting}
          >
            {submitting ? "Đang lưu lịch..." : "Xác nhận đặt phòng"}
          </button>
        </form>
      </div>
    </div>
  );
}

export function BookingModal({ open, ...rest }: BookingModalProps) {
  if (!open) return null;
  return (
    <BookingModalContent
      key={`${rest.defaultRoomId}-${rest.defaultDate}-${rest.defaultStartTime ?? "09:00"}`}
      {...rest}
    />
  );
}

# RoomBook MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây dựng RoomBook MVP chạy thật từ React + Vite starter hiện tại, dùng Supabase Cloud (Auth + PostgreSQL) cho backend/persistence và Vercel (SPA + Serverless Functions `/api/*`) cho hosting, đạt đầy đủ kiểm chứng theo từng AC và triển khai live.

**Architecture:** Giữ nguyên giao diện editorial (`.rb-*`, palette, header, trang `Tổng quan` và `Lộ trình`) trong `src/App.tsx` và `src/App.css`. Tầng dữ liệu chuyển hoàn toàn khỏi hằng số `src/data.ts` và tuyệt đối không dùng `localStorage` làm kho lưu lịch giả lập: mọi thao tác xác thực đi qua Supabase Auth (Email/Password auto-confirm + GitHub OAuth), mọi thao tác đọc/đặt/hủy lịch đi qua Vercel Serverless Functions (`/api/rooms`, `/api/bookings`, `/api/bookings/mine`, `/api/bookings/:id/cancel`) xác thực JWT ở server và ghi xuống Supabase PostgreSQL có ràng buộc `EXCLUDE USING gist` chống trùng đồng thời.

**Tech Stack:** React 19, TypeScript, Vite 8, GSAP, `@supabase/supabase-js`, `@vercel/node`, Supabase Cloud (Auth + PostgreSQL `btree_gist`), Vercel Hosting + Serverless Functions, Vitest + React Testing Library + `oxlint`.

**Spec:** [docs/superpowers/specs/2026-12-02-roombook-mvp-design.md](../specs/2026-12-02-roombook-mvp-design.md) · **Checklist đối chiếu:** [docs/05-verification-checklist.md](../../05-verification-checklist.md)

---

## Global Constraints

- Tái sử dụng tối đa React/Vite UI hiện tại (`src/App.tsx`, `src/App.css`), giữ nguyên 5 mục nav, thanh tìm kiếm và phong cách `.rb-table` / `.rb-btn-navy` / `.rb-panel` / `.rb-notice`.
- **Cấm giả lập persistence:** Không dùng dữ liệu mẫu trong `src/data.ts` hay `localStorage`/`sessionStorage` để thay thế lưu trữ database thật trên Supabase PostgreSQL.
- **Múi giờ & khung giờ:** `Asia/Ho_Chi_Minh` (`UTC+07:00`), hoạt động `07:00 – 21:00`, bội số 30 phút (`:00` / `:30`), thời lượng `30–180` phút, chặn thời gian quá khứ (`startAt < now`).
- **Khoảng nửa mở `[start_at, end_at)`:** Hai lịch liền kề (`09:00–10:00` và `10:00–11:00`) hợp lệ; trùng hoặc bao chứa cùng phòng trả `409`; khác phòng cùng giờ hợp lệ.
- **Bảo mật & quyền sở hữu:** `user_id` chỉ lấy từ JWT đã xác minh bằng `supabase.auth.getUser(token)` ở server; bỏ qua mọi `userId` client tự gửi; người khác hủy lịch trả `403` và dữ liệu không đổi; `SUPABASE_SERVICE_ROLE_KEY` chỉ nằm ở server env (không dùng prefix `VITE_`).
- **Hủy mềm:** Hủy lịch chỉ cập nhật `status = 'cancelled'` và `cancelled_at = now()`, giải phóng khung giờ để đặt lại.

## Review Focus

1. **Ranh giới múi giờ `UTC+07:00` khi chạy trên Vercel (`TZ=UTC`):** Truy vấn `GET /api/bookings?date=2026-12-02` và `POST /api/bookings` lúc `00:30` hoặc `20:30 +07:00` phải quy đổi chính xác sang UTC (`2026-12-01T17:00:00Z`–`2026-12-02T17:00:00Z`), không dùng timezone hệ điều hành (Task 1, Task 3).
2. **Đặt lịch trong quá khứ ngay trong ngày hôm nay:** `date === today` nhưng `startTime < giờ hiện tại +07:00` vẫn phải bị từ chối `400` (Task 1, Task 3).
3. **Thứ tự kiểm tra hủy lịch (`403` trước `409`) & chống giả mạo `userId`:** Request hủy từ người không phải chủ lịch luôn trả `403` trước khi xét trạng thái `cancelled`/đã qua; request tạo lịch luôn ghi `auth.uid()` bất kể body có trường `userId` (Task 3).
4. **Hiển thị ca nửa giờ (`09:30–10:30`) trong bảng `.rb-table` theo giờ & mobile `375px`:** Thẻ lịch phải hiển thị đúng khung `09:30–10:30`, gắn nhãn `Của tôi` khi `isMine = true`, không lộ email người khác và không vỡ layout ở `375px` (Task 5).
5. **JWT thiếu/hết hạn (`401`) khi đặt hoặc hủy:** API trả `401` (không `500`), UI giữ nguyên form/lịch hiện có, báo lỗi rõ ràng và mở `AuthModal` (Task 3, Task 4, Task 5).

---

## Bảng ánh xạ Acceptance Criteria (AC ID)

| AC ID | Yêu cầu nghiệm thu (từ Spec & Checklist Slot 4) | Task sở hữu |
|---|---|---|
| **AC-01** | Đăng ký/đăng nhập Email + Mật khẩu (auto-confirm) và GitHub OAuth qua Supabase Auth; giữ phiên qua reload | Task 4, Task 6 |
| **AC-02** | Tạo lịch hợp lệ (`Phòng`, `Ngày`, `Từ giờ`, `Đến giờ`, `Mục đích`) lưu xuống Supabase Postgres (`201`) | Task 1, Task 2, Task 3, Task 5 |
| **AC-03** | Tải lại trang (reload) vẫn đọc lại lịch thật từ `GET /api/bookings` và `GET /api/bookings/mine` (không dùng mẫu/localStorage) | Task 3, Task 5, Task 6 |
| **AC-04** | Lọc lịch theo phòng và theo ngày (`+07:00`) trả đúng danh sách, không lẫn lịch phòng/ngày khác | Task 1, Task 3, Task 5 |
| **AC-05** | Đặt trùng một phần (`09:00–10:00` vs `09:30–10:30`) cùng phòng bị từ chối `409`, DB không đổi | Task 1, Task 2, Task 3, Task 5 |
| **AC-06** | Hai lịch liền kề cùng phòng (`09:00–10:00` và `10:00–11:00`) được phép lưu cả hai | Task 1, Task 2, Task 3 |
| **AC-07** | Trùng hoàn toàn hoặc bao chứa trên cùng phòng bị từ chối `409`, DB không đổi | Task 1, Task 2, Task 3 |
| **AC-08** | Hai phòng khác nhau cùng khung giờ được phép lưu | Task 2, Task 3 |
| **AC-09** | Dữ liệu sai (`start >= end`, không bội 30p, ngoài `07:00–21:00`, `<30p` hoặc `>180p`, quá khứ, thiếu `title`) bị server từ chối `400` và UI giải thích rõ | Task 1, Task 3, Task 5 |
| **AC-10** | Chủ lịch hủy lịch `active` chưa kết thúc trong `Lịch của tôi` chuyển `status = 'cancelled'`, reload vẫn đúng | Task 2, Task 3, Task 5 |
| **AC-11** | Tài khoản khác gọi trực tiếp `POST /api/bookings/:id/cancel` bị từ chối `403`, DB không đổi | Task 3, Task 6 |
| **AC-12** | Hai request gửi đồng thời cùng phòng/giờ chồng lấn: tối đa 1 thành công (`201`), request còn lại `409`, DB không có 2 lịch `active` trùng nhau | Task 2, Task 3, Task 6 |
| **AC-13** | Đặt lại khung giờ của lịch đã `cancelled` thành công (`201`) | Task 2, Task 3, Task 6 |
| **AC-14** | Giao diện đạt đủ trạng thái `loading / empty / error / success` và không vỡ ở chiều rộng `375px` | Task 4, Task 5, Task 6 |
| **AC-15** | Deploy live thành công trên Vercel + Supabase Cloud, chạy lại toàn bộ smoke test qua URL public | Task 6 |

---

## Quyền dịch vụ ngoài cần chuẩn bị & những quyết định còn thiếu

### Phần cần quyền dịch vụ ngoài (chỉ thực hiện khi bắt đầu triển khai Task 2 / Task 6)
1. **Supabase Cloud:** Quyền tạo/truy cập project trên Supabase Organization; quyền chạy SQL migration (tạo extension `btree_gist`, bảng `rooms`, `bookings`, RLS); quyền lấy `Project URL`, `anon key`, `service_role key`; quyền chỉnh **Auth → Providers** (tắt `Confirm email`, bật `GitHub`) và **Auth → URL Configuration** (`Site URL` + `Redirect URLs`).
2. **GitHub Developer Settings:** Quyền tạo **GitHub OAuth App** để lấy `Client ID` và `Client Secret` gắn vào Supabase Auth (`https://<project-ref>.supabase.co/auth/v1/callback`).
3. **Vercel:** Quyền kết nối GitHub repo của nhóm vào project Vercel, quyền cấu hình Environment Variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) và quyền deploy production.

### Những quyết định nhỏ còn thiếu (cần xác nhận hoặc chốt trước khi vào code)
1. **Hiển thị nhiều ca lệch nửa giờ trong cùng cột giờ trên `.rb-table`:** Khi Phòng A có ca `09:30–10:30` (giao cả cột `09:00` và `10:00`), chọn **Phương án 1 (Khung lưới 14 cột giờ `07:00–20:00`, mỗi ô giờ liệt kê thẻ ca giao với giờ đó kèm nhãn `09:30–10:30`)** hay **Phương án 2 (Lưới 28 cột 30 phút dùng `colSpan`)**? *(Đề xuất builder: Phương án 1 để giữ bảng gọn, dễ đọc ở mobile `375px` mà vẫn giữ nguyên cấu trúc `.rb-table`).*
2. **Tài liệu `src/data.ts` sau khi nối DB:** Giữ lại `features` và `prompts` trong `src/data.ts` (vì trang `Tổng quan` và `Lộ trình` vẫn dùng), còn mảng hằng số `bookings` (và `FEATURED_CARDS` hardcode giờ mẫu) thì **xóa hoặc thay bằng dữ liệu phòng/lịch từ API** để đảm bảo không nhầm dữ liệu mẫu với dữ liệu thật? *(Đề xuất: xóa hẳn `bookings` mẫu trong `src/data.ts`; các thẻ phòng nổi bật trên Overview giữ thông tin tĩnh của 3 phòng hoặc đọc từ `/api/rooms`).*
3. **Chủ sở hữu project Supabase & Vercel khi triển khai:** Ai (giảng viên hay nhóm trưởng) sẽ đứng tên project Supabase Cloud, GitHub OAuth App và Vercel team để cấu hình biến môi trường ở Task 6?
4. **Danh sách phòng MVP:** Có cố định đúng 3 phòng (`Phòng A · 6 chỗ · Tầng 2`, `Phòng B · 10 chỗ · Tầng 2`, `Phòng C · 4 chỗ · Tầng 3`) hay cần thêm phòng/thiết bị mô tả? *(Hiện kế hoạch bám đúng 3 phòng này theo spec).*

---

## File Structure Map

| File | Trách nhiệm |
|---|---|
| `supabase/migrations/202612020001_roombook_init.sql` | Bật `btree_gist`, tạo bảng `rooms` (seed A, B, C) & `bookings` kèm `EXCLUDE` constraint + RLS |
| `lib/booking-rules.ts` | Logic thuần xử lý múi giờ `+07:00`, kiểm tra bước 30p, `07:00–21:00`, `30–180p`, khoảng `[start, end)` |
| `lib/supabase-server.ts` | Client Supabase phía server (`SERVICE_ROLE_KEY`) + `authenticateBearer()` xác minh JWT |
| `api/rooms.ts` | Endpoint `GET /api/rooms` |
| `api/bookings/index.ts` | Endpoint `GET /api/bookings` và `POST /api/bookings` |
| `api/bookings/mine.ts` | Endpoint `GET /api/bookings/mine` |
| `api/bookings/[id]/cancel.ts` | Endpoint `POST /api/bookings/:id/cancel` |
| `src/lib/supabase.ts` | Browser Supabase Auth client (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) |
| `src/lib/api.ts` | Fetch wrapper tự gắn Bearer JWT và chuẩn hóa lỗi HTTP |
| `src/components/AuthModal.tsx` | Modal Đăng nhập / Đăng ký Email + nút GitHub OAuth |
| `src/components/BookingModal.tsx` | Modal tạo lịch đặt phòng |
| `src/components/ScheduleView.tsx` | Giao diện `Lịch phòng` (date picker, lọc phòng, `Lịch của tôi`, `.rb-table`, hủy lịch) |
| `src/App.tsx` | Gắn phiên Auth vào header, mở `AuthModal` / `BookingModal`, giữ nguyên `overview` & `learning` |
| `src/App.css` | Bổ sung style modal, popover, date picker, thẻ `Lịch của tôi` và responsive `375px` theo token `.rb-*` |
| `vercel.json` | Cấu hình SPA rewrite giữ nguyên `/api/*` |
| `.env.example` | Mẫu biến môi trường public & server-only |
| `tests/booking-rules.test.ts` | Unit test cho `lib/booking-rules.ts` |
| `tests/bookings-api.test.ts` | Integration/handler test cho 4 endpoint `/api/*` và 12 ca checklist |
| `tests/schedule-ui.test.tsx` | UI test cho `AuthModal`, `BookingModal`, `ScheduleView` |

---

### Task 1: Thiết lập bộ kiểm thử & domain kiểm tra khung giờ `+07:00` (`lib/booking-rules.ts`)

- **Mục tiêu:** Chuẩn bị Vitest + `@supabase/supabase-js` + `@vercel/node` và xây dựng module thuần `lib/booking-rules.ts` dùng chung giữa API và Frontend để chuẩn hóa múi giờ `Asia/Ho_Chi_Minh`, kiểm tra bước 30 phút, khung `07:00–21:00`, thời lượng `30–180` phút, chặn quá khứ và kiểm tra chồng lấn nửa mở `[start, end)`.
- **AC ID:** `AC-02`, `AC-04`, `AC-05`, `AC-06`, `AC-07`, `AC-09`.
- **Input / Output:**
  - *Input:* `{ roomId, date: "YYYY-MM-DD", startTime: "HH:mm", endTime: "HH:mm", title }`, `now?: Date`.
  - *Output:* `{ ok: true, value: { roomId, title, startAtIso, endAtIso, durationMinutes } }` hoặc `{ ok: false, error: string }`; cùng `getDayRangeUtc("YYYY-MM-DD")` trả về `{ dayStartIso, dayEndIso }`.
- **File dự kiến:** Modify `package.json`, `tsconfig.app.json`; Create `lib/booking-rules.ts`, `tests/booking-rules.test.ts`, `.env.example`.
- **Phụ thuộc:** Không (chặng nền tảng đầu tiên).

**Interfaces:**
- `validateBookingInput(input: BookingInput, now?: Date): ValidationResult`
- `getTodayHoChiMinh(now?: Date): string`
- `getDayRangeUtc(dateStr: string): { dayStartIso: string; dayEndIso: string } | null`
- `formatTimeHoChiMinh(iso: string): string`
- `intervalsOverlap(aStartIso: string, aEndIso: string, bStartIso: string, bEndIso: string): boolean`

- [ ] **Step 1: Cài đặt thư viện và cấu hình `.env.example` + script `test`**
  - Chạy `npm install @supabase/supabase-js` và `npm install -D @vercel/node vitest @testing-library/react @testing-library/jest-dom jsdom`.
  - Thêm `"test": "vitest run"` vào `package.json`. Tạo `.env.example` với 4 biến (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
- [ ] **Step 2: Viết failing tests trong `tests/booking-rules.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import {
  formatTimeHoChiMinh,
  getDayRangeUtc,
  getTodayHoChiMinh,
  intervalsOverlap,
  validateBookingInput,
} from "../lib/booking-rules";

describe("booking-rules (+07:00)", () => {
  const fixedNow = new Date("2026-12-02T01:00:00.000Z"); // 08:00 +07:00

  it("anchors day range to +07:00 regardless of host UTC timezone", () => {
    expect(getTodayHoChiMinh(new Date("2026-12-01T17:30:00.000Z"))).toBe("2026-12-02");
    expect(getDayRangeUtc("2026-12-02")).toEqual({
      dayStartIso: "2026-12-01T17:00:00.000Z",
      dayEndIso: "2026-12-02T17:00:00.000Z",
    });
  });

  it("accepts valid 30m slot 09:30-10:30 and rejects past/odd/over-3h/empty", () => {
    expect(
      validateBookingInput(
        { roomId: "a", date: "2026-12-02", startTime: "09:30", endTime: "10:30", title: "Học nhóm" },
        fixedNow,
      ).ok,
    ).toBe(true);
    expect(formatTimeHoChiMinh("2026-12-02T02:30:00.000Z")).toBe("09:30");

    for (const bad of [
      { roomId: "a", date: "2026-12-02", startTime: "07:30", endTime: "08:30", title: "Quá khứ hôm nay" },
      { roomId: "a", date: "2026-12-02", startTime: "09:15", endTime: "10:15", title: "Không bội 30p" },
      { roomId: "a", date: "2026-12-02", startTime: "06:30", endTime: "07:30", title: "Trước 07:00" },
      { roomId: "a", date: "2026-12-02", startTime: "20:00", endTime: "21:30", title: "Sau 21:00" },
      { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "12:30", title: "Quá 180p" },
      { roomId: "a", date: "2026-12-02", startTime: "10:00", endTime: "10:00", title: "start >= end" },
      { roomId: "a", date: "2026-12-02", startTime: "09:00", endTime: "10:00", title: "   " },
    ]) {
      expect(validateBookingInput(bad, fixedNow).ok).toBe(false);
    }
  });

  it("treats [start, end) as half-open: adjacent ok, partial overlap rejected", () => {
    expect(
      intervalsOverlap(
        "2026-12-02T02:00:00Z", "2026-12-02T03:00:00Z",
        "2026-12-02T03:00:00Z", "2026-12-02T04:00:00Z",
      ),
    ).toBe(false);
    expect(
      intervalsOverlap(
        "2026-12-02T02:00:00Z", "2026-12-02T03:00:00Z",
        "2026-12-02T02:30:00Z", "2026-12-02T03:30:00Z",
      ),
    ).toBe(true);
  });
});
```

- [ ] **Step 3: Chạy test xác nhận fail** — `npx vitest run tests/booking-rules.test.ts` (Expected: FAIL).
- [ ] **Step 4: Cài đặt `lib/booking-rules.ts`** — Chuyển đổi tường minh theo offset `+07:00`, kiểm tra đầy đủ ràng buộc theo spec.
- [ ] **Step 5: Chạy test xác nhận pass** — `npx vitest run tests/booking-rules.test.ts` (Expected: PASS).
- [ ] **Step 6: Commit** — `git commit -m "feat: add booking rules validation and vitest setup"`.

- **Cách kiểm tra:** `npx vitest run tests/booking-rules.test.ts` và kiểm tra giả lập `TZ=UTC` vẫn pass toàn bộ.
- **Bằng chứng:** Log chạy `vitest` với đủ các case `00:30 +07:00`, quá khứ trong ngày, bước 30p, biên `07:00–21:00`, `180p` và `[start, end)`.
- **Điều kiện chuyển nghiệm thu:** 100% unit test trong `tests/booking-rules.test.ts` xanh, `npm run lint` không lỗi.

---

### Task 2: Schema Supabase PostgreSQL & Ràng buộc chống trùng đồng thời

- **Mục tiêu:** Tạo migration SQL định nghĩa bảng `rooms` (seed A, B, C), bảng `bookings`, ràng buộc toàn vẹn `CHECK`, extension `btree_gist` với `EXCLUDE USING gist` trên các bản ghi `status = 'active'` để DB tự chặn race condition khi 2 request đến cùng lúc, và bật RLS chặn client tự ghi thẳng vào `bookings`.
- **AC ID:** `AC-02`, `AC-05`, `AC-06`, `AC-07`, `AC-08`, `AC-10`, `AC-12`, `AC-13`.
- **Input / Output:**
  - *Input:* Migration SQL `supabase/migrations/202612020001_roombook_init.sql`.
  - *Output:* Hai bảng `public.rooms` (3 dòng `'a'`, `'b'`, `'c'`) và `public.bookings` kèm constraint `bookings_no_overlapping_active` (trả SQLSTATE `23P01` khi trùng hoặc đặt đồng thời) và RLS đã bật.
- **File dự kiến:** Create `supabase/migrations/202612020001_roombook_init.sql`.
- **Phụ thuộc:** Không phụ thuộc code Task 1; **cần quyền Supabase Cloud** khi chạy lên môi trường thật ở Task 6 (hoặc chạy thử sớm trên DB dev).

- [ ] **Step 1: Viết migration `supabase/migrations/202612020001_roombook_init.sql`**
  - `create extension if not exists btree_gist;`
  - Tạo `public.rooms` + seed `Phòng A` (`'a'`, 6, `'Tầng 2'`), `Phòng B` (`'b'`, 10, `'Tầng 2'`), `Phòng C` (`'c'`, 4, `'Tầng 3'`).
  - Tạo `public.bookings` với `id uuid`, `room_id text references public.rooms(id)`, `user_id uuid references auth.users(id)`, `title text`, `start_at timestamptz`, `end_at timestamptz`, `status text check (status in ('active', 'cancelled'))`, `created_at`, `cancelled_at`, `check (end_at > start_at)`, và `constraint bookings_no_overlapping_active exclude using gist (room_id with =, tstzrange(start_at, end_at, '[)') with &&) where (status = 'active')`.
  - Tạo index `(user_id, start_at desc)` và `(start_at, end_at) where status = 'active'`.
  - Bật `ENABLE ROW LEVEL SECURITY` trên cả `rooms` (cho phép `SELECT` công khai) và `bookings` (không cấp policy `INSERT/UPDATE/DELETE` cho `anon`/`authenticated` để ép mọi thao tác ghi đi qua API server đã xác thực).
- [ ] **Step 2: Rà soát đối chiếu kiểu dữ liệu với spec** — Đảm bảo tên cột, check constraints và SQLSTATE `23P01` khớp hoàn toàn với API Layer ở Task 3.
- [ ] **Step 3: Commit** — `git commit -m "feat: add supabase postgres schema with gist overlap exclusion"`.

- **Cách kiểm tra:** Khi áp migration lên Supabase SQL Editor (hoặc local Postgres), thử `INSERT` 2 dòng trùng giờ cùng phòng và 2 dòng liền kề cùng phòng; kiểm tra bảng `rooms` có đủ 3 dòng.
- **Bằng chứng:** File SQL trong repo; kết quả query `\d+ public.bookings` (hoặc chụp/copy output SQL Editor) xác nhận constraint `bookings_no_overlapping_active` và RLS enabled.
- **Điều kiện chuyển nghiệm thu:** Migration chạy idempotent không lỗi; constraint chặn được `09:00–10:00` vs `09:30–10:30` và cho phép `09:00–10:00` vs `10:00–11:00` cũng như đặt lại sau khi `status = 'cancelled'`.

---

### Task 3: Vercel Serverless API (`/api/*`) — Xác thực JWT, Đặt phòng, Chống trùng & Hủy có quyền sở hữu

- **Mục tiêu:** Xây dựng 4 serverless endpoints thật (`/api/rooms`, `/api/bookings`, `/api/bookings/mine`, `/api/bookings/:id/cancel`) kết nối Supabase Auth & Postgres; đảm bảo xác thực JWT ở server, chống trùng (kể cả lỗi `23P01` khi race condition), ẩn danh tính người đặt khác trên lịch công khai, và thực thi thứ tự kiểm tra hủy `401 -> 404 -> 403 -> 409 -> 200`.
- **AC ID:** `AC-02`, `AC-03`, `AC-04`, `AC-05`, `AC-06`, `AC-07`, `AC-08`, `AC-09`, `AC-10`, `AC-11`, `AC-12`, `AC-13`.
- **Input / Output:**
  - `GET /api/rooms` → `200 Room[]`
  - `GET /api/bookings?date=YYYY-MM-DD&roomId=...` (+ optional Bearer JWT) → `200 PublicBookingDto[]` (chỉ lịch `active` giao ngày đó, gắn `isMine`, không có `userId`/email người khác) hoặc `400`.
  - `GET /api/bookings/mine` (+ Bearer JWT) → `200 MyBookingDto[]` (cả `active` & `cancelled` của chính `auth.uid()`) hoặc `401`.
  - `POST /api/bookings` (+ Bearer JWT, `{ roomId, date, startTime, endTime, title }`) → `201 MyBookingDto` hoặc `400` / `401` / `409`.
  - `POST /api/bookings/:id/cancel` (+ Bearer JWT) → `200 MyBookingDto` (`status: "cancelled"`) hoặc `401` / `403` / `404` / `409`.
- **File dự kiến:** Create `lib/supabase-server.ts`, `api/rooms.ts`, `api/bookings/index.ts`, `api/bookings/mine.ts`, `api/bookings/[id]/cancel.ts`, `vercel.json`, `tests/bookings-api.test.ts`.
- **Phụ thuộc:** Task 1 (`lib/booking-rules.ts`), Task 2 (contract bảng `rooms` và `bookings`).

**Interfaces:**
- `PublicBookingDto`, `MyBookingDto`, `BookingsRepository`
- `createRoomsHandler(deps)`, `createBookingsHandler(deps)`, `createMyBookingsHandler(deps)`, `createCancelHandler(deps)`

- [ ] **Step 1: Viết failing tests trong `tests/bookings-api.test.ts`**
  - Bao phủ toàn bộ 12 case API của [docs/05-verification-checklist.md](../../05-verification-checklist.md):
    - `POST` không JWT -> `401`; sai giờ/quá khứ/thiếu title -> `400`; có field `userId` giả trong body vẫn ghi đúng `user.id` từ JWT (`201`).
    - `POST` trùng một phần (`09:30–10:30` đè `09:00–10:00`), bao chứa, hoặc DB ném `23P01` khi chạy đồng thời -> `409`, số bản ghi không đổi.
    - `POST` liền kề (`10:00–11:00`) -> `201`; khác phòng cùng giờ -> `201`.
    - `GET /api/bookings?date=...` trả đúng ngày `+07:00`, lọc `roomId`, ẩn thông tin cá nhân người khác.
    - `POST /api/bookings/:id/cancel`: người khác hủy -> `403` (trước cả `409`), DB giữ `active`; chủ lịch hủy -> `200` (`cancelled`), hủy lại lần 2 hoặc hủy lịch đã qua -> `409`; đặt lại khung đã hủy -> `201`.
- [ ] **Step 2: Chạy test xác nhận fail** — `npx vitest run tests/bookings-api.test.ts` (Expected: FAIL).
- [ ] **Step 3: Cài đặt `lib/supabase-server.ts`, 4 endpoint `api/*` và `vercel.json`**
  - `lib/supabase-server.ts` dùng `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`, xác minh Bearer token qua `supabase.auth.getUser(token)`.
  - `vercel.json` cấu hình rewrite SPA fallback `"/((?!api/).*)" -> "/index.html"`.
- [ ] **Step 4: Chạy test xác nhận pass** — `npx vitest run tests/booking-rules.test.ts tests/bookings-api.test.ts` (Expected: PASS).
- [ ] **Step 5: Commit** — `git commit -m "feat: implement serverless booking endpoints and tests"`.

- **Cách kiểm tra:** Chạy `npx vitest run tests/bookings-api.test.ts` và `npm run lint`.
- **Bằng chứng:** Test report đạt 100% các mã HTTP `200/201/400/401/403/404/409` và mô phỏng race condition `23P01`.
- **Điều kiện chuyển nghiệm thu:** Tất cả test API pass, không có biến `VITE_*` nào chạm tới `SERVICE_ROLE_KEY`, `tsc` biên dịch sạch.

---

### Task 4: Browser Auth Client, API Client và `AuthModal` (Email + Password & GitHub OAuth)

- **Mục tiêu:** Kết nối frontend React với Supabase Auth thật (hỗ trợ Đăng nhập + Tự đăng ký Email/Mật khẩu và GitHub OAuth), tạo tầng `src/lib/api.ts` luôn đính kèm Bearer JWT từ phiên hiện tại (không mock, không `localStorage` lưu booking), và xây dựng `AuthModal` giữ đúng thiết kế `.rb-*`.
- **AC ID:** `AC-01`, `AC-14`.
- **Input / Output:**
  - *Input:* Email/mật khẩu hoặc thao tác bấm `Tiếp tục với GitHub`; trạng thái phiên Supabase `Session`.
  - *Output:* Phiên đăng nhập thật lưu bởi Supabase Auth (tồn tại qua reload), token được gắn vào mọi request qua `src/lib/api.ts`, hoặc thông báo lỗi rõ ràng trên `AuthModal`.
- **File dự kiến:** Create `src/lib/supabase.ts`, `src/lib/api.ts`, `src/components/AuthModal.tsx`; Modify `src/App.css`, `tests/schedule-ui.test.tsx`.
- **Phụ thuộc:** Task 1 (`package.json` có `@supabase/supabase-js`), Task 3 (hợp đồng DTO & endpoint `/api/*`).

**Interfaces:**
- `fetchRooms()`, `fetchBookings(date, roomId?)`, `fetchMyBookings()`, `createBooking(input)`, `cancelBooking(id)`
- `AuthModal({ open, initialMode, onClose, onAuthenticated })`

- [ ] **Step 1: Viết failing test cho `AuthModal` trong `tests/schedule-ui.test.tsx`**
  - Kiểm tra chuyển tab `Đăng nhập` / `Đăng ký`, gọi `supabase.auth.signInWithPassword` và `supabase.auth.signUp`, gọi `supabase.auth.signInWithOAuth({ provider: "github" })`, hiển thị `loading` và thông báo lỗi khi xác thực thất bại.
- [ ] **Step 2: Chạy test xác nhận fail** — `npx vitest run tests/schedule-ui.test.tsx` (Expected: FAIL).
- [ ] **Step 3: Cài đặt `src/lib/supabase.ts`, `src/lib/api.ts`, `src/components/AuthModal.tsx` và style modal trong `src/App.css`**
  - `src/lib/api.ts`: lấy `session.access_token` qua `supabase.auth.getSession()`; parse JSON error và ném `ApiError(status, message)` (để UI phân biệt `401` / `403` / `409`).
- [ ] **Step 4: Chạy test xác nhận pass** — `npx vitest run tests/schedule-ui.test.tsx` (Expected: PASS).
- [ ] **Step 5: Commit** — `git commit -m "feat: add browser supabase auth, api client, and auth modal"`.

- **Cách kiểm tra:** `npx vitest run tests/schedule-ui.test.tsx` và kiểm tra `AuthModal` ở chiều rộng `375px` trong DevTools khi chạy tiếp Task 5.
- **Bằng chứng:** Output test `AuthModal` + kiểm tra mã nguồn xác nhận không lưu danh sách booking trong `localStorage`.
- **Điều kiện chuyển nghiệm thu:** `AuthModal` pass test, `api.ts` luôn gửi `Authorization: Bearer` khi có phiên và ném đúng HTTP status code.

---

### Task 5: `BookingModal`, `ScheduleView` (`Lịch phòng` + `Lịch của tôi`) & Gắn vào `src/App.tsx`

- **Mục tiêu:** Nối toàn bộ giao diện `Lịch phòng` và nút avatar trên header của `src/App.tsx` với API thật, giữ nguyên thiết kế hiện tại (`overview`, `learning`, header, `.rb-table`); bỏ dữ liệu `bookings` tĩnh trong `src/data.ts`; hỗ trợ chọn ngày, lọc phòng, xem `Lịch của tôi`, tạo lịch qua `BookingModal`, hủy lịch và hiển thị đủ `loading / empty / error / success` + responsive `375px`.
- **AC ID:** `AC-01`, `AC-02`, `AC-03`, `AC-04`, `AC-05`, `AC-06`, `AC-08`, `AC-09`, `AC-10`, `AC-14`.
- **Input / Output:**
  - *Input:* Dữ liệu thật từ `/api/rooms`, `/api/bookings?date=...`, `/api/bookings/mine`; tương tác người dùng (đăng nhập, chọn ngày/phòng, gửi form đặt phòng, bấm hủy lịch).
  - *Output:* Lịch hiển thị đồng bộ DB (kể cả ca `09:30–10:30` và badge `Của tôi`), phản hồi lỗi inline (`400`/`409`) giữ nguyên dữ liệu form, thông báo xác nhận khi tạo/hủy thành công và tự tải lại từ server.
- **File dự kiến:** Create `src/components/BookingModal.tsx`, `src/components/ScheduleView.tsx`; Modify `src/App.tsx`, `src/App.css`, `src/data.ts` (gỡ bỏ mảng `bookings` mẫu), `tests/schedule-ui.test.tsx`.
- **Phụ thuộc:** Task 1 (`lib/booking-rules.ts`), Task 3 (`/api/*`), Task 4 (`src/lib/*`, `AuthModal`).

**Interfaces:**
- `BookingModal({ open, rooms, defaultRoomId, defaultDate, defaultStartTime, onClose, onCreated })`
- `ScheduleView({ selectedRoom, onSelectRoom, currentUserEmail, onRequireAuth })`

- [ ] **Step 1: Bổ sung failing UI tests trong `tests/schedule-ui.test.tsx`**
  - Render `.rb-table` cột `07:00–20:00`, date picker mặc định hôm nay (`+07:00`), chip phòng + chip `Lịch của tôi`.
  - Hiển thị ca `09:30–10:30` kèm badge `Của tôi` khi `isMine: true`, không hiện email người khác.
  - Bấm `Đặt phòng ngay` khi chưa đăng nhập gọi `onRequireAuth`; khi đã đăng nhập mở `BookingModal`, nhận `409` vẫn giữ dữ liệu form và hiện lỗi inline; nhận `201` đóng modal và gọi lại `fetchBookings`.
  - Chuyển tab `Lịch của tôi`, hiện cả `active` & `cancelled`, bấm `Hủy lịch` gọi `cancelBooking(id)` và reload danh sách từ API.
  - Khi API trả `401`, UI hiện thông báo yêu cầu đăng nhập lại và gọi `onRequireAuth`.
- [ ] **Step 2: Chạy test xác nhận fail** — `npx vitest run tests/schedule-ui.test.tsx` (Expected: FAIL).
- [ ] **Step 3: Cài đặt `BookingModal.tsx`, `ScheduleView.tsx`, cập nhật `src/App.tsx`, `src/App.css`, và gỡ `bookings` tĩnh ở `src/data.ts`**
  - Trong `src/App.tsx`: giữ nguyên `overview`, `learning`, `FEATURED_CARDS` (dựa theo 3 phòng cố định), nav 5 mục và thanh tìm kiếm; gắn nút header phải (`Đăng nhập` / avatar popover `Email`, `Lịch của tôi`, `Đăng xuất`).
  - Trong `src/App.css`: bổ sung style bảng 14 cột có `overflow-x: auto`, date picker, danh sách `Lịch của tôi`, trạng thái badge và breakpoint `375px`.
- [ ] **Step 4: Chạy toàn bộ test + lint + build**
  - `npx vitest run`
  - `npm run lint`
  - `npm run build`
  - Expected: 100% pass, 0 lỗi lint, `tsc -b && vite build` xanh.
- [ ] **Step 5: Commit** — `git commit -m "feat: integrate real schedule, booking modal, and my bookings ui"`.

- **Cách kiểm tra:** Chạy `npx vitest run`, `npm run lint`, `npm run build` và kiểm tra trực tiếp không còn chuỗi dữ liệu mẫu `bookings` trong `src/data.ts` hay `localStorage` cho bookings.
- **Bằng chứng:** Log chạy `vitest` + `oxlint` + `vite build`; diff sạch giữ nguyên giao diện `overview`/`learning`.
- **Điều kiện chuyển nghiệm thu:** Toàn bộ unit + UI tests pass, build production thành công, không dùng mock/localStorage thay database thật.

---

### Task 6: Cấu hình Supabase Cloud + Vercel Hosting, Deploy Live & Nghiệm thu 12 tình huống

- **Mục tiêu:** Thiết lập project Supabase Cloud và Vercel thực tế, chạy migration SQL, bật Email (tắt xác nhận mail) + GitHub OAuth, deploy ứng dụng lên URL thật và chạy nghiệm thu toàn bộ `AC-01`..`AC-15` (bao gồm 12 tình huống trong [docs/05-verification-checklist.md](../../05-verification-checklist.md) và responsive `375px`).
- **AC ID:** `AC-01` → `AC-15` (đối soát end-to-end trên môi trường thật).
- **Input / Output:**
  - *Input:* Code đã pass Task 1–5; tài khoản quản trị Supabase Cloud, GitHub OAuth App, Vercel; `.env.local` (chỉ để test local, không commit).
  - *Output:* URL production Vercel hoạt động thật kết nối Supabase Cloud; bảng Evidence Index trong [docs/05-verification-checklist.md](../../05-verification-checklist.md) được điền đầy đủ với bằng chứng thật.
- **File dự kiến:** Modify `docs/05-verification-checklist.md` (điền Evidence Index sau khi chạy thật — chỉ làm ở bước nghiệm thu).
- **Phụ thuộc:** Task 1–5 hoàn tất + **quyền dịch vụ ngoài** (Supabase Cloud, GitHub OAuth App, Vercel).

- [ ] **Step 1: Cấu hình Supabase Cloud**
  - Tạo project Supabase, chạy `supabase/migrations/202612020001_roombook_init.sql` trong SQL Editor.
  - Auth → Providers → Email: tắt `Confirm email`.
  - Tạo GitHub OAuth App (Callback `https://<project-ref>.supabase.co/auth/v1/callback`), bật GitHub provider trong Supabase.
  - Auth → URL Configuration: thêm `http://localhost:5173` và `https://<app>.vercel.app`.
- [ ] **Step 2: Chạy kiểm tra local qua `vercel dev` với Supabase Cloud**
  - Tạo `.env.local` (được `.gitignore` bỏ qua), chạy `npx vercel dev` và kiểm thử tạo lịch, reload, trùng giờ, hủy lịch.
- [ ] **Step 3: Deploy lên Vercel & cấu hình Environment Variables**
  - Khai báo `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` trên Vercel Project Settings; deploy production.
- [ ] **Step 4: Chạy nghiệm thu 12 tình huống thật + `375px` trên URL Vercel live**
  - Đăng ký Tài khoản A & B qua UI + thử đăng nhập GitHub OAuth (`AC-01`).
  - Tạo lịch `09:00–10:00`, reload trang kiểm tra persistence (`AC-02`, `AC-03`), lọc phòng/ngày (`AC-04`).
  - Đặt trùng `09:30–10:30` (`409`), liền kề `10:00–11:00` (`201`), khác phòng cùng giờ (`201`), dữ liệu sai/quá khứ (`400`) (`AC-05`–`AC-09`).
  - Gửi 2 request `POST /api/bookings` song song cho cùng phòng/giờ: xác nhận chỉ 1 `201`, 1 `409`, DB chỉ có 1 bản ghi `active` (`AC-12`).
  - Dùng token Tài khoản B gọi `POST /api/bookings/:id/cancel` vào lịch Tài khoản A: xác nhận `403` và DB không đổi (`AC-11`).
  - Tài khoản A hủy lịch của mình (`200`, `cancelled`), reload kiểm tra, rồi đặt lại khung đó (`201`) (`AC-10`, `AC-13`).
  - Kiểm tra viewport `375px` trên mọi màn hình và trạng thái `loading/empty/error/success` (`AC-14`, `AC-15`).
- [ ] **Step 5: Hoàn tất kiểm tra cuối & báo cáo**
  - Xác nhận `git status` sạch (không lộ `.env*`), `npm run lint`, `npm run build`, `npx vitest run` đều pass sau lần sửa cuối.

- **Cách kiểm tra:** Thao tác trực tiếp trên URL Vercel production + DevTools Network + Supabase Table Editor/Logs + chạy lệnh concurrency script kiểm chứng `AC-12`.
- **Bằng chứng:** Điền đủ Evidence Index (request/response HTTP `201/400/401/403/409`, snapshot bảng `bookings` trước/sau, kết quả concurrency 2 request, ảnh chụp `375px`, SHA commit, URL live) — tuyệt đối không đánh dấu đạt khi chưa chạy thật.
- **Điều kiện chuyển nghiệm thu:** Toàn bộ `AC-01` → `AC-15` ở trạng thái Đạt với bằng chứng gắn kèm, không còn lỗi nghiêm trọng mở, không lộ secret trong repo hay bundle client (`dist/`).

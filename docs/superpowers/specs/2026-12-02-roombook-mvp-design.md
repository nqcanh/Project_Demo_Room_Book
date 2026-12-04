# RoomBook MVP — Tài liệu thiết kế chốt phạm vi (Design Spec)

**Ngày:** 02/12/2026  
**Trạng thái:** Chờ khách hàng duyệt  
**Ràng buộc cốt lõi:** Giữ nguyên thiết kế UI, hệ màu, typography và bố cục hiện có của starter ([src/App.tsx](../../../src/App.tsx), [src/App.css](../../../src/App.css)).

---

## 1. Mục tiêu và bối cảnh

RoomBook giúp sinh viên tra cứu phòng học nhóm, xem lịch trống theo ngày/phòng, đặt lịch theo khung giờ rõ ràng mà không bị trùng giờ, xem lại và hủy lịch do chính mình tạo.

Hiện trạng starter React + TypeScript + Vite mới có giao diện tĩnh 3 màn hình (`Tổng quan`, `Lịch phòng`, `Lộ trình`), dữ liệu mẫu cố định cho ngày `02/12/2026` trong [src/data.ts](../../../src/data.ts), chưa có xác thực người dùng, API hay cơ sở dữ liệu thật.

### Mục tiêu MVP (7 module)

1. **Auth:** Đăng nhập và tự đăng ký bằng **Email + Mật khẩu** (tắt xác nhận email bắt buộc trên Supabase để có phiên dùng ngay) và **GitHub OAuth** 1 chạm qua Supabase Auth; giữ phiên qua reload; server xác minh danh tính qua JWT.
2. **Xem lịch:** Xem lịch thật theo ngày và lọc theo phòng trên trang `Lịch phòng`, khung hoạt động `07:00 – 21:00` (`Asia/Ho_Chi_Minh`).
3. **Đặt phòng:** Đặt phòng theo khoảng `[start, end)` với bước 30 phút (tối thiểu 30 phút, tối đa 3 giờ/lượt), chặn đặt thời điểm quá khứ.
4. **Chống trùng:** Ngăn đặt trùng hoặc bao chứa trên cùng phòng ở tầng server và database (bao gồm 2 request đồng thời); cho phép hai lịch liền kề (`09:00–10:00` và `10:00–11:00`) và khác phòng cùng giờ.
5. **Lịch của tôi:** Xem danh sách các lịch do chính mình đặt (cả `active` và `cancelled`).
6. **Hủy & Quyền sở hữu:** Chỉ chủ lịch mới được hủy các lịch `active` chưa kết thúc; hủy dạng soft-cancel (`status = 'cancelled'`) để giữ vết đối chiếu và mở lại khung giờ cho người khác đặt.
7. **Nghiệm thu & Deploy:** Đạt đủ 12 tình huống kiểm tra trong [docs/05-verification-checklist.md](../../05-verification-checklist.md), kiểm tra responsive `375px` và các trạng thái `loading/empty/error/success`, triển khai live trên **Vercel + Supabase**.

### Ngoài phạm vi (Non-goals)

- Vai trò Quản trị viên (Admin) hoặc quy trình duyệt phòng nhiều cấp.
- Chặn 1 sinh viên đặt 2 phòng khác nhau trùng giờ ("chống ôm phòng") hoặc giới hạn số lượt đặt/ngày.
- Sửa giờ trực tiếp trên lịch đã đặt (người dùng hủy rồi đặt lại).
- Lịch lặp định kỳ, thanh toán, thông báo email/SMS tự động.
- Thiết kế lại giao diện tổng thể của các màn hình hiện có.

### Tiêu chí tránh sai (Anti-goals)

- Không dùng `userId` do client tự gửi làm căn cứ xác thực hoặc phân quyền.
- Không chỉ kiểm tra trùng giờ ở frontend hoặc bỏ qua tình huống 2 request đồng thời.
- Không giữ lại dữ liệu tĩnh `src/data.ts` để giả lập trạng thái sau khi reload.

---

## 2. Các phương án đã cân nhắc và lựa chọn chốt

### 2.1. Module Auth & Quyền người dùng
- **A. Email + Mật khẩu (Đăng nhập & Tự đăng ký):** An toàn, dễ tạo 2 tài khoản test ngay trên UI cho nghiệm thu `403` khi tắt xác nhận email bắt buộc (auto-confirm).
- **B. GitHub OAuth 1 chạm:** Tiện cho sinh viên (không bị vướng quy trình xét duyệt Google Consent Screen để mở cho mọi tài khoản công khai); chỉ cần cấu hình OAuth App và redirect URL.
- **C. Nhập tên/MSSV không mật khẩu:** Nhanh nhất nhưng rớt yêu cầu bảo mật quyền sở hữu.
- **Đã chọn:** **Kết hợp A (Đăng nhập + Tự đăng ký Email/Mật khẩu, tắt xác nhận email bắt buộc) + B (GitHub OAuth)** trên Supabase Auth, với **1 vai trò Sinh viên** duy nhất trong MVP. *(Google OAuth để mở rộng ở V2 nếu cần).*

### 2.2. Module Xem lịch & Đặt phòng
- **A. Khung giờ linh hoạt bội số 30 phút (`[start, end)` trong `07:00 – 21:00`):** Đáp ứng cả ca lẻ (`09:30–10:30`) và ca liền kề; cần cập nhật hiển thị bảng giờ để thể hiện chính xác giờ của từng ca.
- **B. Cố định block tròn 1 tiếng:** Khớp 1-1 với 5 cột bảng mẫu nhưng không hỗ trợ ca nửa giờ.
- **Đã chọn:** **Phương án A** (tối thiểu 30 phút, tối đa 3 giờ/lượt, múi giờ `Asia/Ho_Chi_Minh`, chỉ cho đặt từ hiện tại trở đi).

### 2.3. Module Chống trùng, Lịch của tôi & Hủy lịch
- **A. Chuẩn MVP tinh gọn:** Chống trùng theo từng phòng; cho phép 1 người đặt khác phòng cùng giờ; cho hủy lịch `active` chưa kết thúc của mình; lưu trạng thái `cancelled`.
- **B. Siết chống ôm phòng:** Chặn 1 người đặt 2 phòng trùng giờ và khóa hủy sát giờ.
- **Đã chọn:** **Phương án A**. (Mặc định hiển thị trên lịch chung: hiện tiêu đề buổi học + giờ, gắn nhãn `Của tôi` với lịch của người đang đăng nhập, không lộ email người khác).

### 2.4. Kiến trúc & Triển khai (Nghiệm thu & Deploy)
- **Hướng 1:** Frontend React trên Vercel gọi trực tiếp Supabase Auth + Postgres RPC/RLS.
- **Hướng 2:** Frontend React trên Vercel + **Vercel Serverless Functions (`/api/...`)** làm lớp API mỏng kết nối **Supabase Auth + Postgres**.
- **Hướng 3:** Tự dựng backend Node/Express + PostgreSQL riêng trên Render/Railway + Vercel.
- **Đã chốt nền tảng:** **Vercel + Supabase**.
- **Đề xuất kiến trúc của kỹ sư (Builder's call):** Chọn **Hướng 2 (Vercel Serverless Functions + Supabase Auth & Postgres)** vì hoàn toàn nằm trong 2 nền tảng Vercel + Supabase đã chốt (không cần vận hành server ngoài), đồng thời có các HTTP REST endpoint thật trả chuẩn mã `400`, `401`, `403`, `409` trên Network tab để nghiệm thu và test tự động minh bạch theo [docs/05-verification-checklist.md](../../05-verification-checklist.md). *(Có thể rút gọn về Hướng 1 gọi Supabase RPC nếu muốn tối thiểu số lượng file server).*

---

## 3. Thiết kế chi tiết để lập kế hoạch triển khai

### 3.1. Mô hình dữ liệu (Supabase Postgres)

1. **`rooms`** (seed sẵn 3 phòng khớp [src/data.ts](../../../src/data.ts)):
   - `id` (`text`, PK: `'a'`, `'b'`, `'c'`)
   - `name` (`text`, not null: `'Phòng A'`, `'Phòng B'`, `'Phòng C'`)
   - `capacity` (`int`, not null: `6`, `10`, `4`)
   - `location` (`text`, not null: `'Tầng 2'`, `'Tầng 2'`, `'Tầng 3'`)
2. **`bookings`**:
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `room_id` (`text`, FK → `rooms.id`, not null)
   - `user_id` (`uuid`, FK → `auth.users.id`, not null)
   - `title` (`text`, not null, 1–120 ký tự — mục đích đặt phòng)
   - `start_at` (`timestamptz`, not null)
   - `end_at` (`timestamptz`, not null)
   - `status` (`text`, not null, check in `('active', 'cancelled')`, default `'active'`)
   - `created_at` (`timestamptz`, not null, default `now()`)
   - `cancelled_at` (`timestamptz`, nullable)
   - Ràng buộc toàn vẹn:
     - `CHECK (end_at > start_at)`
     - Extension `btree_gist` + `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&) WHERE (status = 'active')` để đảm bảo **không thể có hai lịch `active` chồng lấn trên cùng phòng**, kể cả khi hai request đến đồng thời.

### 3.2. Hợp đồng API (Vercel Serverless Functions)

Tất cả endpoint ghi/riêng tư xác thực JWT từ header `Authorization: Bearer <access_token>` bằng `supabase.auth.getUser(token)` ở phía server; `user_id` luôn lấy từ user đã xác thực, tuyệt đối không nhận từ body/query.

| Endpoint | Quyền | Đầu vào | Thành công | Lỗi chính |
|---|---|---|---|---|
| `GET /api/rooms` | Công khai | — | `200` danh sách phòng | `500` |
| `GET /api/bookings` | Công khai (optional JWT để gắn cờ `isMine`) | `date=YYYY-MM-DD` (mặc định hôm nay theo `+07:00`), `roomId` (tùy chọn) | `200` các lịch `active` giao với ngày đó (`id`, `roomId`, `title`, `startAt`, `endAt`, `isMine`; không trả `userId`/email người khác) | `400` sai định dạng ngày |
| `GET /api/bookings/mine` | Đăng nhập | — | `200` danh sách lịch của `user_id` hiện tại (sắp xếp mới nhất / sắp tới) | `401` chưa đăng nhập |
| `POST /api/bookings` | Đăng nhập | `{ roomId, date, startTime, endTime, title }` (theo `+07:00`) | `201` bản ghi vừa tạo | `400` (thiếu/sai dữ liệu, không phải bội 30p, ngoài `07:00–21:00`, `<30p` hoặc `>180p`, quá khứ, phòng không tồn tại), `401`, `409` (trùng khung giờ) |
| `POST /api/bookings/:id/cancel` | Đăng nhập + chủ lịch | `id` | `200` bản ghi đã chuyển `status = 'cancelled'`, gán `cancelled_at` | `401`, `403` (không phải chủ lịch), `404` (không thấy lịch), `409` (đã hủy trước đó hoặc lịch đã kết thúc) |

### 3.3. Quy tắc kiểm tra thời gian & múi giờ

- Mọi giá trị ngày/giờ người dùng chọn được hiểu theo `Asia/Ho_Chi_Minh` (`UTC+07:00`) và quy đổi sang `timestamptz` khi lưu/so sánh.
- `startTime` và `endTime` phải nằm trên mốc 30 phút (`:00` hoặc `:30`), trong khoảng `[07:00, 21:00]` của cùng một ngày (`startAt < endAt`, thời lượng `30–180` phút), và `startAt >= now()`.
- Hai lịch liền kề (`09:00–10:00` và `10:00–11:00`) hợp lệ nhờ khoảng nửa mở `[)`.
- Khi lịch bị `cancelled`, `EXCLUDE` constraint chỉ áp cho `status = 'active'` nên khung giờ đó đặt lại được bình thường.

### 3.4. Giao diện & tương tác trên nền UI hiện tại

- **Header:** Giữ nguyên thanh nav 5 mục và thanh tìm kiếm. Nút avatar `RB` trở thành nút `Đăng nhập` khi chưa đăng nhập; khi đã đăng nhập hiển thị tên viết tắt và mở popover menu (`Email`, `Lịch của tôi`, `Đăng xuất`).
- **Trang `Lịch phòng`:**
  - Giữ các chip lọc phòng (`Tất cả phòng`, `Phòng A`, `Phòng B`, `Phòng C`) và thêm chip `Lịch của tôi` ngay cùng hàng.
  - Thay nhãn ngày tĩnh thành bộ chọn ngày (nút `<`, input date, nút `>`).
  - Bảng `.rb-table` mở rộng các cột giờ từ `07:00` đến `20:00` (có cuộn ngang mượt trên màn hình nhỏ `375px`). Mỗi ô/thẻ lịch hiển thị tên buổi học, giờ chính xác (ví dụ `09:30–10:30`) và badge `Của tôi` nếu thuộc người dùng hiện tại; bấm vào ô trống mở form đặt phòng điền sẵn phòng & giờ bắt đầu.
  - Modal đặt phòng & Modal đăng nhập (tab Đăng nhập / Đăng ký Email + Mật khẩu, và nút GitHub OAuth) dùng chung hệ màu/border/button (`.rb-btn-navy`, `.rb-panel`, `.rb-notice`) của [src/App.css](../../../src/App.css).
  - Chế độ `Lịch của tôi` hiển thị các thẻ lịch của bản thân (có trạng thái `Đang hoạt động` / `Đã hủy` và nút `Hủy lịch` kèm xác nhận ngắn).
  - Đủ 4 trạng thái `loading`, `empty`, `error`, `success` cho mọi thao tác tải và gửi form.

### 3.5. Cấu hình Deploy & Nghiệm thu

- **Khởi tạo hạ tầng (chưa có sẵn):** Hướng dẫn tạo mới project **Supabase** (bật Email provider với *Confirm email = OFF*, bật **GitHub OAuth** provider) và project **Vercel** gắn với repo hiện tại.
- **Biến môi trường:**
  - Frontend (Vercel Public): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  - Serverless API (Vercel Server-only): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (tuyệt đối không để `SERVICE_ROLE_KEY` lọt vào mã React `VITE_*`).
- **Supabase Auth Redirect URLs:** Bổ sung cả `http://localhost:5173` và domain production `https://<app>.vercel.app` cho luồng GitHub OAuth.
- **Kế hoạch nghiệm thu:** Chạy đầy đủ 12 tình huống trong [docs/05-verification-checklist.md](../../05-verification-checklist.md) (tạo 2 tài khoản qua màn Đăng ký để đối chiếu lỗi `403`, test gửi 2 `POST /api/bookings` song song cho cùng phòng/giờ), kiểm thử màn hình `375px` và chạy lại lượt smoke test trên link deploy live.

---

## 4. Điểm để lại cho bước lập kế hoạch & các quyết định đã chốt mặc định

### Các quyết định kỹ thuật đã chốt để hoàn thiện tài liệu (bạn rà lại khi duyệt)
1. **Lớp API Vercel Serverless Functions (`/api/...`)** thay vì gọi thẳng từ React sang Supabase RPC, giúp trả đúng mã HTTP `400 / 401 / 403 / 409` trên Network tab theo checklist.
2. **Tự đăng ký Email/Mật khẩu (tắt xác nhận email bắt buộc)** trong modal Auth để dùng và nghiệm thu ngay.
3. **GitHub OAuth** làm cổng OAuth 1 chạm cho MVP (Google OAuth dời sang V2 để tránh kẹt xét duyệt Consent Screen).
4. **Ẩn danh tính người đặt khác trên lịch chung:** Chỉ hiển thị tiêu đề buổi học + giờ, gắn nhãn `Của tôi` với lịch của bạn.
5. **Quy ước thiết lập hạ tầng từ đầu:** Chưa giả định sẵn project Supabase/Vercel, kế hoạch sẽ bao gồm bước tạo và cấu hình env/OAuth redirect URL.

### Điểm để lại cho bước lập kế hoạch / triển khai chi tiết
- Cách trình bày các ca lệch nửa giờ trên bảng `.rb-table` (lưới cột theo giờ kết hợp nhãn giờ chi tiết hoặc `colSpan` theo từng nửa giờ) sẽ được chốt chi tiết trong implementation plan sao cho giữ gọn thẩm mỹ và đạt responsive `375px`.
- Thứ tự chia task theo từng vertical slice (`Auth → Xem lịch → Đặt phòng & Chống trùng → Lịch của tôi & Hủy → Nghiệm thu & Deploy`) sẽ được lập sau khi bạn duyệt tài liệu này.

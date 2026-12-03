# Khung nội dung Thuyết trình & Báo cáo Dự án — Life Insurance AI Assistant

> Tài liệu này chia nhỏ bộ khung 8 phần làm nền viết kịch bản thuyết trình, slide và báo cáo tổng kết.
> - Phần kiến trúc, phạm vi và thiết kế được tóm lược ngắn gọn từ bộ đặc tả.
> - Phần kết quả, kiểm thử và đánh giá **chỉ đưa số liệu sau khi nghiệm thu trên Cloud (Demo 2.0)**, không sử dụng trạng thái kiểm thử local/trung gian trong repo hiện tại.
> - Các vị trí đánh dấu `___` là dữ liệu mới cần bổ sung sau khi nghiệm thu Cloud và tổng duyệt Demo 2.0.
> - Mọi số liệu thiết kế (kịch bản tải P1–P3, kiến trúc Cloud đích) được tách bạch với kết quả đo đạc thực tế trên Cloud.
> - **Yêu cầu thành viên:** Hoàn thiện nội dung chi tiết, thời lượng cùng các mục `___` thuộc phần được phân công theo khung chung.

## Thông tin chung buổi trình bày

- **Tên dự án:** Enterprise Customer Service AI Agent cho Bảo hiểm Nhân thọ (Life Insurance AI Assistant)
- **Nhóm thực hiện:** `___` (Phân công trình bày: Vũ — Phần 1–3 · Tuấn — Phần 4, 8 · Trung — Phần 5–6 · Thịnh — Phần 7)
- **Bối cảnh / Môn học:** `___` · **Ngày trình bày:** `___` · **Tổng thời lượng:** `___` phút
- **Bản trình bày:** Demo 2.0 · **URL truy cập:** `___`

---

## Phần 1. Mở đầu & Đặt vấn đề

*Mục tiêu: Làm rõ bối cảnh nghiệp vụ và lý do cần hệ thống AI Agent có kiểm soát trong bảo hiểm nhân thọ.*

- **Bối cảnh nghiệp vụ:** Đại lý, tư vấn viên bảo hiểm phải tự quản lý và chăm sóc hàng chục đến trăm khách hàng cá nhân. Tài liệu điều khoản bảo hiểm nhân thọ dài, nhiều phiên bản, có sản phẩm chính kèm bổ trợ; khách hàng khó tự tra cứu quyền lợi đúng với hợp đồng riêng, còn nhân viên hỗ trợ tốn thời gian rà lại hồ sơ và lịch sử trao đổi.
- **Vấn đề cần giải quyết:**
  - *Phía Customer:* Khó nắm rõ quyền lợi/điều khoản áp dụng cho hợp đồng cá nhân và các yêu cầu lặp lại chưa được giải đáp tức thời kèm nguồn đối chiếu.
  - *Phía Staff:* Tốn thời gian tổng hợp ngữ cảnh cuộc chat, tra cứu hợp đồng/điều khoản và tiếp nhận yêu cầu thiếu thông tin có cấu trúc.
  - *Rủi ro khi dùng AI tự do:* Dễ ảo giác điều khoản, lẫn quyền lợi giữa các sản phẩm/phiên bản, lộ dữ liệu nhạy cảm hoặc tự thực hiện hành động nghiệp vụ vượt thẩm quyền.
- **Mục tiêu dự án:** Xây dựng hệ thống hỗ trợ Customer và Staff tra cứu đúng nguồn/đúng quyền, tóm tắt ngữ cảnh, đề xuất Ticket có xác nhận và hỗ trợ Staff tiếp quản an toàn.
- **Thời lượng dự kiến:** 1 phút 20 giây · **Người trình bày:** `Vũ`

---

## Phần 2. Phạm vi MVP & Yêu cầu hệ thống

*Mục tiêu: Chốt ranh giới những gì hệ thống làm và không làm, tránh kỳ vọng vượt phạm vi PoC/MVP.*

- **Hai nhóm người dùng (tài khoản cấp sẵn, không tự đăng ký công khai):**
  - *Customer:* Xem hồ sơ cá nhân (chỉ đọc), tra cứu sản phẩm/hợp đồng/PDF sở hữu, chat với AI và Staff, tạo hoặc xác nhận Ticket, nhận thông báo.
  - *Staff:* Quản lý/tra cứu Customer theo phân công đang hiệu lực, xem hợp đồng/PDF, theo dõi và tiếp quản chat, dùng Staff Copilot nội bộ, theo dõi/tiếp nhận Ticket và nhận thông báo.
- **Phạm vi sản phẩm & dữ liệu MVP:**
  - **7 sản phẩm Manulife:** 4 chính (*Xanh Phú Quý*, *Xanh Tương Lai*, *Xanh Ước Mơ* [2 lựa chọn UL049/ULP50], *Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ*) và 3 bổ trợ (*Dự Phòng Xanh*, *Hộ Vệ Xanh*, *Lá Chắn Xanh*); corpus Public gồm 13 PDF / 243 trang.
  - **Nguyên tắc dữ liệu:** Dữ liệu khách hàng/hợp đồng sinh hoàn toàn giả lập; không dùng hồ sơ thật. Các bản hợp đồng demo đã khử định danh trong repo (`synthetic=false`) chỉ phục vụ thử nghiệm theo ngoại lệ, chưa duyệt RAG thương mại.
- **Ngoài phạm vi (Out of Scope):** Phê duyệt/từ chối Claim tự động, cam kết chi trả pháp lý, xử lý Claim end-to-end, sửa hợp đồng/thanh toán, thẩm định/Fraud Detection, Voice AI, upload/ingestion tài liệu trong app, tự đăng ký tài khoản, Staff chat chung không gắn Customer, chăm sóc vào ngày sinh nhật.
- **Yêu cầu chức năng & phi chức năng trọng tâm:**
  - **12 FR (10 Must, 2 Should — FR-001 đến FR-013, không có FR-004)** xoay quanh 4 Use Case tiêu biểu: *UC-004* (Hỏi đáp AI), *UC-005* (Đề xuất & xác nhận Ticket), *UC-006* (Staff Copilot), *UC-007* (Tra cứu hợp đồng/quyền lợi gốc).
  - **8 NFR (NFR-001 đến NFR-008):** Phân quyền tại backend (NFR-001), riêng tư dữ liệu (NFR-002), an toàn AI ưu tiên bằng chứng (NFR-003), hiệu năng tách lớp đo (NFR-004), độ tin cậy giao dịch Ticket + Outbox (NFR-005), thông báo gần thời gian thực (NFR-006), truy cập PDF đúng phiên bản qua Presigned URL (NFR-007), giám sát/audit không lộ dữ liệu nhạy cảm (NFR-008).
- **Tham chiếu:** [SRS](../specifications/Requirement.md), [Agent Design](../specifications/Agent_Design.md#mvp-products).
- **Thời lượng dự kiến:** 1 phút 5 giây · **Người trình bày:** `Vũ`

---

## Phần 3. Kiến trúc tổng thể & Quyết định thiết kế (ADRs)

*Mục tiêu: Chứng minh kiến trúc tách rõ ranh giới kiểm soát nghiệp vụ với tầng AI, kèm đánh đổi kỹ thuật có cơ sở.*

- **Kiến trúc ứng dụng 3 phân vùng (Web → Core → AI/Knowledge):**
  - *Web (Next.js / React / Tailwind):* Customer Portal & Staff Workspace; chỉ gọi Core qua Gateway, không giữ secret và không gọi trực tiếp DB hay Agent.
  - *Core (NestJS Modular Monolith):* Sở hữu danh tính, phân quyền (ownership & active assignment), nghiệp vụ, lịch sử hội thoại, tiếp quản, Ticket, Outbox/WebSocket và cấp phạm vi tài liệu.
  - *AI Service (Python + custom LangGraph, Starlette/uvicorn):* Điều phối luồng Agent, truy xuất RAG trong scope Core cấp và gọi Business API của Core; không truy cập trực tiếp business DB.
- **Kiến trúc dữ liệu & tích hợp:**
  - **PostgreSQL 16+ với pgvector** có **35 bảng ứng dụng** trong ba schema tách quyền.
    - **`business` (24 bảng)** lưu hồ sơ, hợp đồng, hội thoại, Ticket và dữ liệu điều phối của Core.
    - **`rag` (1 bảng)** lưu các đoạn tài liệu và vector để tìm kiếm.
    - **`agent_runtime` (10 bảng)** lưu checkpoint và trạng thái để phục hồi lượt AI.
  - **Object Storage (MinIO local / S3 hướng Cloud):** Lưu PDF gốc bất biến theo phiên bản & checksum; Core kiểm quyền trước khi cấp Presigned URL có TTL.
  - **Giao tiếp đa cơ chế:** REST (nghiệp vụ/auth), WebSocket (realtime chat & thông báo), HTTP + callback JSON ký `LI-HMAC-SHA256-v1` (Core ↔ Agent), Outbox + Worker/SMTP (thông báo bền vững in-app và email).
- **Các quyết định kiến trúc tiêu biểu (ADR) & đánh đổi:**
  - *Core Modular Monolith + tách AI Service (ADR-APP-001):* Giữ nghiệp vụ gọn và tận dụng hệ sinh thái Python cho AI; đổi lại cần quản lý hợp đồng API/xác thực liên dịch vụ.
  - *Custom LangGraph thay vì Harness đóng gói (ADR-AI-03):* Chủ động graph, giới hạn vòng lặp, checkpoint và fallback; đổi lại nhóm tự vận hành state/khôi phục.
  - *Gemini API (ADR-AI-01):* Dùng Gemini 3.5 Flash-Lite để sinh câu trả lời và Gemini Embedding 2 (1.536 chiều) cho tìm kiếm ngữ nghĩa. Nhóm giảm công vận hành GPU và phụ thuộc vào quota, độ trễ, đơn giá của nhà cung cấp.
  - *Dữ liệu hợp đồng tối thiểu trong Core + chi tiết qua Private RAG:* Giữ sản phẩm chính + danh sách bổ trợ tối thiểu trong `benefitsSnapshot` JSONB thay vì phình schema nghiệp vụ phức tạp.
- **Tham chiếu:** [Application Architecture](../specifications/Application_Architecture.md), [Data Model](../specifications/Data_Model.md), [ADRs](../specifications/ADRs.md), [Kiến trúc nền](../architecture/overview.md).
- **Thời lượng dự kiến:** 2 phút 5 giây · **Người trình bày:** `Vũ`

---

## Phần 4. Thiết kế AI Agent, RAG & Cơ chế an toàn

*Mục tiêu: Làm nổi bật điểm khác biệt cốt lõi — AI Agent không chỉ trả lời được mà còn kiểm soát được quyền, nguồn và hành động.*

- **Điều phối Agent & quản lý trạng thái:**
  - Một **Single Orchestrated Agent** tự chọn bước trong ngân sách kiểm soát, gồm 4 node logic: `Prepare → Agent → Execute tools → Finalize` (mỗi vòng gọi 1 tool logic, có vòng đánh giá lại).
  - Mỗi hội thoại gắn một thread LangGraph riêng; Core xếp FIFO từng hội thoại; checkpoint lưu bền vững trên schema riêng kèm cơ chế *writer fence* chống ghi đè từ attempt hết hiệu lực.
  - Bộ công cụ cho phép: đọc danh mục sản phẩm hoạt động, đọc hợp đồng tối thiểu (`list_contracts`, `get_contract_overview`), truy xuất `Public RAG` và `Private RAG` (chỉ trả bằng chứng, không bọc LLM con).
- **Truy xuất Hybrid RAG đúng quyền & đúng phiên bản:**
  - Kết hợp **PostgreSQL Full-Text Search + pgvector + RRF**; chunking giữ metadata cấu trúc, parent–child và tham chiếu chéo theo số trang vật lý PDF.
  - Core kiểm quyền và cấp danh sách `documentId + version` trước khi truy xuất; áp dụng nguyên tắc *whole-contract retrieval* cho hợp đồng được phép.
  - Tách bạch **5 trạng thái retrieval** (`OK`, `NO_MATCH`, `NO_SOURCE`, `DENIED`, `ERROR`) khỏi đánh giá độ đủ bằng chứng; có fallback `embedding lỗi → keyword-only` (`degraded=true`) trong scope hợp lệ.
- **Cơ chế an toàn & kiểm soát nghiệp vụ:**
  - *Evidence-first & trích dẫn:* Finalize kiểm cấu trúc, mã nguồn/trang PDF và định dạng action (tối đa 1 lần tự sửa); thiếu căn cứ thì hỏi làm rõ hoặc đề xuất Staff, không tự đoán hay cam kết chi trả.
  - *Đề xuất & xác nhận Ticket:* Agent chỉ tạo bản nháp 6 nhóm tóm tắt kèm nguồn; Customer xem/sửa/xác nhận thì Core mới ghi `SupportTicket + Outbox` trong cùng transaction và chống tạo trùng bằng idempotency key.
  - *Staff Takeover & bảo vệ dữ liệu:* Staff chủ động Takeover/Accept sẽ kích hoạt fence trong Core để chặn callback AI đến muộn; email/số điện thoại Customer mặc định che đối với Staff, bấm Hiện phải kiểm quyền lại và ghi audit.
  - *Staff Copilot tách biệt:* Đọc lịch sử Customer-facing theo mốc cố định và quyền hiện hành; trả kết quả nội bộ, không tự gửi ra chat Customer.
- **Tham chiếu:** [Agent Design](../specifications/Agent_Design.md), [Contract Data Design](../specifications/Contract_Data_Design.md).
- **Thời lượng dự kiến:** `___` phút · **Người trình bày:** `Tuấn`

---

## Phần 5. Kiến trúc Cloud, Phân tích tải & Chi phí

*Mục tiêu: Chứng minh khả năng triển khai thực tế trên Cloud, năng lực quy hoạch tải và dự toán chi phí minh bạch.*

- **Kiến trúc Cloud đích & bản triển khai Cloud nghiệm thu (Demo 2.0):**
  - *Kiến trúc đích (AWS capabilities):* DNS, Edge/Load Balancer (HTTPS/WSS), Web Hosting, Core API + Outbox Dispatcher, AI Runtime, Notification Worker, Managed PostgreSQL/pgvector, Message Broker (Retry + DLQ), Object Storage (S3), Gemini API, SMTP (SES), Secrets Management và Observability. Đã loại `Scheduled Task Execution` độc lập nhưng giữ retry/recovery cho Outbox.
  - *Cấu hình triển khai thực tế trên Cloud (bổ sung sau khi chốt hạ tầng Demo 2.0):*
    - Dịch vụ AWS sử dụng thực tế (Compute Web/Core/Agent, DB, Storage, Broker, Email, DNS/TLS): `___`
    - Quy trình CI/CD, Secrets/IAM, Monitoring/Logging và Backup/Restore: `___`
- **Phân tích tải & lộ trình mở rộng (kịch bản thiết kế, không phải kết quả benchmark):**
  - Mô hình mở theo cụm nhân sự (**1 Staff : 20 Customer**), quy hoạch 3 giai đoạn:
    - **P1:** 100 Staff / 2.000 Customer → 1.360 lượt/ngày → mốc quy hoạch **3 lượt đồng thời**.
    - **P2:** 1.000 Staff / 20.000 Customer → 13.600 lượt/ngày → mốc quy hoạch **30 lượt đồng thời**.
    - **P3:** 10.000 Staff / 200.000 Customer → 136.000 lượt/ngày (burst 17 lượt/giây) → mốc quy hoạch **300 lượt đồng thời**.
  - **Nút thắt & độ nhạy:** Độ trễ model tăng từ 12s lên 30s làm số lượt đồng thời tăng 2,5 lần; tăng compute Agent không khắc phục được model quota hay bão hòa DB. Hướng mở rộng: scale đúng thành phần, giới hạn admission/queue/retry/backoff, chuẩn bị tách Worker và RAG DB khi có căn cứ đo đạc.
- **Dự toán chi phí (Model & Hạ tầng Cloud):**
  - *Ước lượng khối lượng token thiết kế (chưa gồm embedding/caching):* P1 (~291,7M in / 44,9M out/tháng), P2 (~2.917M in / 448,8M out/tháng), P3 (~29.172M in / 4.488M out/tháng).
  - *Dự toán chi phí thực tế cần chốt theo số đo Demo 2.0:*
    - Model thực tế sử dụng & đơn giá token tại thời điểm báo cáo: `___`
    - Dự toán kịch bản **Workload W** (hạ tầng AWS + Model/Embedding): `___` USD/tháng
    - Dự toán kịch bản **Academic Deployment D** (môi trường demo đồ án): `___` USD/tháng
- **Tham chiếu:** [Cloud Architecture](../specifications/Cloud_Architecture.md), [Workload Analysis](../specifications/Workload_Analysis.md).
- **Thời lượng dự kiến:** `___` phút · **Người trình bày:** `Trung`

---

## Phần 6. Kết quả đạt được, Kiểm thử & Đánh giá (Sau nghiệm thu Cloud)

*Mục tiêu: Trình bày bằng chứng định lượng và kết quả đánh giá sau khi nghiệm thu toàn diện trên môi trường Cloud (Demo 2.0).*

- **Mức độ hoàn thành & đối chiếu yêu cầu (sau nghiệm thu Cloud):**
  - Tổng số FR Must đạt: `___` / 10 · FR Should đạt: `___` / 2 · Ghi chú phần chưa đạt/lùi lại (nếu có): `___`
  - Tổng số NFR đạt: `___` / 8 · Danh sách lỗi tồn đọng sau nghiệm thu (nếu có): `___`
- **Kết quả kiểm thử chức năng, bảo mật & độ tin cậy (trên Cloud):**
  - Kiểm thử tự động & hồi quy trên bản bàn giao (Unit / Integration / E2E — Core, Web, Agent, HMAC): Tổng số ca `___` · Đạt `___` · Lỗi `___`.
  - Kết quả kiểm thử các tình huống trọng yếu trên Cloud:
    - Sai quyền / thu hồi phân công / mở PDF ngoài quyền: `___`
    - Staff Takeover khi AI đang chạy & chặn callback đến muộn: `___`
    - Tạo Ticket khi chưa xác nhận / thao tác lặp (idempotency) / lỗi lưu & cơ chế retry/DLQ cho thông báo: `___`
    - Phục hồi từ sao lưu (Backup/Restore): `___`
- **Đánh giá chất lượng AI/RAG (sau nghiệm thu Cloud):**
  - Model sinh & embedding chạy nghiệm thu thực tế: `___`
  - Bộ câu hỏi đánh giá (Public RAG / Private RAG / Staff Copilot / Câu hỏi nhiều ý & so sánh / Thiếu căn cứ): `___` ca · Tỷ lệ trả lời đạt yêu cầu: `___`% · Tỷ lệ trích dẫn đúng tài liệu & trang PDF gốc: `___`%
  - Kiểm chứng hiển thị trạng thái tiến độ lượt AI, xử lý lỗi model & retry trong lượt: `___`
  - Số lần gọi model trung bình/lượt: `___` · Lượng token trung bình/lượt (input/output): `___`
  - Độ trễ trung bình / p95 mỗi lượt AI: `___` giây · Tỷ lệ lỗi/timeout: `___`%
- **Số đo hiệu năng & NFR (trên Cloud):**
  - Kịch bản đo tải áp dụng (số VU / RPS / thời lượng): `___`
  - Độ trễ p95 API nghiệp vụ (mục tiêu thử nghiệm ≤ 2s): `___` ms · Tỷ lệ lỗi HTTP: `___`%
  - Độ trễ thông báo tới Staff/Customer (mục tiêu thử nghiệm ≤ 5s): `___` giây
- **Tham chiếu:** [SRS](../specifications/Requirement.md), [Kế hoạch theo tuần](../specifications/tiến%20độ%20project.md), Biên bản nghiệm thu Cloud: `___`.
- **Thời lượng dự kiến:** `___` phút · **Người trình bày:** `Trung`

---

## Phần 7. Demo hệ thống xuyên suốt

*Mục tiêu: Trình diễn trực tiếp các luồng nghiệp vụ cốt lõi trên đúng bản Demo 2.0, chứng minh AI + Phân quyền + Realtime + Ticket hoạt động liền mạch.*

- **Chuẩn bị môi trường & dữ liệu demo:**
  - URL Demo 2.0: `___`
  - Bộ tài khoản synthetic dùng demo (Customer / Staff): `___`
  - Bộ dữ liệu sản phẩm & hợp đồng demo sử dụng: `___`
- **Kịch bản trình diễn chính (dự kiến `___` phút):**
  1. **Customer — Đăng nhập & Tra cứu đúng quyền:** Đăng nhập tài khoản cấp sẵn, xem danh mục 7 sản phẩm, xem hợp đồng cá nhân và mở PDF đúng phiên bản qua Presigned URL.
  2. **Customer — Chat AI nhiều lượt có trích dẫn:** Hỏi điều khoản sản phẩm (Public RAG) và quyền lợi hợp đồng cá nhân (Private RAG + Business Tools), theo dõi trạng thái tiến độ lượt AI và bấm trích dẫn mở đúng trang PDF gốc.
  3. **Staff — Giám sát, Tiếp quản & Copilot:** Đăng nhập Staff đúng phân công, xem khách hàng (email/SĐT che mặc định → bấm Hiện có audit), mở lịch sử chat, dùng **Staff Copilot** tóm tắt/tra cứu nội bộ và chủ động **Takeover** (hoặc Accept yêu cầu) khi AI đang xử lý.
  4. **Xác nhận tạo Ticket & Thông báo:** AI đề xuất bản nháp Ticket (6 nhóm tóm tắt + nguồn) → Customer xem/sửa/xác nhận → Core tạo Ticket → Staff nhận thông báo in-app & email rồi tiếp nhận Ticket.
  5. **Kiểm chứng nhanh tình huống biên (nếu đủ thời gian):** Truy cập sai quyền bị từ chối hoặc câu hỏi thiếu căn cứ được AI nêu giới hạn thay vì suy đoán (`___`).
- **Phương án dự phòng khi sự cố mạng/model:** Video quay sẵn toàn bộ luồng trên Demo 2.0 (`___`) và kịch bản chuyển tiếp nhanh (`___`).
- **Thời lượng dự kiến:** `___` phút · **Người trình bày:** `Thịnh`

---

## Phần 8. Giới hạn hiện tại, Hướng phát triển & Kết luận

*Mục tiêu: Thể hiện góc nhìn kỹ thuật chín chắn — nhận diện đúng giới hạn của MVP và lộ trình phát triển khả thi.*

- **Giới hạn hiện tại của bản MVP:**
  - *Dữ liệu & pháp lý:* Chỉ dùng dữ liệu khách hàng/hợp đồng giả lập (và bản demo khử định danh theo ngoại lệ); corpus RAG chưa qua quy trình duyệt thương mại/pháp lý chính thức.
  - *An toàn & bảo vệ PII:* Đã che liên hệ phía Staff và áp dụng 6 quy tắc prompt cho Agent, nhưng chưa có bộ lọc PII tự động bằng mã trước khi gửi dữ liệu sang API model bên ngoài; prompt không thay thế tuyệt đối guardrail cấp mã.
  - *Vận hành production:* Chính sách retention log/audit/checkpoint dài hạn, đa vùng sẵn sàng cao (Multi-AZ HA/DR), RTO/RPO và benchmark ở quy mô P3 chưa nằm trong phạm vi nghiệm thu MVP.
  - *Điểm hạn chế phát hiện thêm sau nghiệm thu Cloud:* `___`
- **Hướng phát triển tiếp theo (Sau Demo 2.0 / Agent 3.0):**
  - *GraphRAG:* Khảo sát biểu diễn quan hệ giữa điều khoản, quyền lợi, loại trừ và dẫn chiếu chéo; so sánh định lượng với Hybrid Retrieval hiện tại trước khi quyết định triển khai.
  - *Che PII bằng mã cho Agent:* Xây dựng lớp nhận diện/ẩn danh PII trước khi gọi LLM/embedding và kiểm soát log/checkpoint.
  - *Mở rộng nghiệp vụ & hạ tầng:* Tích hợp Managed Identity (IdP), tách riêng RAG DB / Notification Worker khi có số đo tải, mở rộng Staff Copilot ngoài phạm vi một Customer và bổ sung quy trình cập nhật tài liệu có kiểm duyệt.
- **Tổng kết & Q&A:** Chốt lại giá trị cốt lõi dự án đã chứng minh (`___`) và mở phần hỏi đáp.
- **Thời lượng dự kiến:** `___` phút · **Người trình bày:** `Tuấn`

---

## Checklist dữ liệu `___` cần bổ sung trước khi hoàn thiện kịch bản & slide

- [ ] Thông tin nhóm, bối cảnh/ngày trình bày và phân bổ thời lượng chi tiết từng phần.
- [ ] URL, tài khoản và dữ liệu demo đã chốt trên đúng môi trường Cloud của Demo 2.0.
- [ ] Danh sách dịch vụ AWS thực tế, sơ đồ triển khai Demo 2.0, CI/CD, bảo mật/IAM, monitoring và kết quả thử backup/restore.
- [ ] Kết quả nghiệm thu Demo 2.0: độ phủ FR Must/Should, NFR, số ca test pass/fail, kiểm thử bảo mật/Takeover/Ticket/DLQ và danh sách lỗi tồn đọng.
- [ ] Kết quả chạy đánh giá AI/RAG với model thật trên Demo 2.0 (model ID thực tế, tỷ lệ đạt & trích dẫn đúng, độ trễ p50/p95, số model call và lượng token trung bình/lượt).
- [ ] Kết quả đo tải (load test): p95 API nghiệp vụ, độ trễ thông báo, tỷ lệ lỗi và bảng dự toán chi phí **Workload W** & **Academic Deployment D**.
- [ ] Link video dự phòng và phương án chuyển đổi khi demo gặp sự cố.

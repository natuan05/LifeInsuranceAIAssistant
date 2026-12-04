# Khung nội dung Thuyết trình & Báo cáo Dự án — Life Insurance AI Assistant

> Tài liệu này chia nhỏ bộ khung 8 phần làm nền viết kịch bản thuyết trình, slide và báo cáo tổng kết *(trong [`presentation.html`](presentation.html), phần Demo chạy trực tiếp ngoài slide deck nên Phần 8 của outline tương ứng Phần 7 trên slide)*.
> - Phần kiến trúc, phạm vi và thiết kế được tóm lược ngắn gọn từ bộ đặc tả.
> - Phần kết quả, kiểm thử và đánh giá tách bạch rõ hai lớp số liệu: **vận hành, tải, bảo mật và telemetry RDS đo trực tiếp trên Cloud (Demo 2.0)** và **đánh giá chất lượng AI/RAG chuẩn hóa trên cấu hình chốt `b6a039a` cùng các bộ kiểm thử tự động**.
> - Các vị trí đánh dấu `___` là thông tin hậu cần/thời lượng riêng của từng thành viên (như tên miền live hoặc video dự phòng khi bảo vệ) cần tự chốt trước giờ trình bày.
> - Mọi số liệu thiết kế (kịch bản tải P1–P3, kiến trúc Cloud đích) được tách bạch với kết quả đo đạc thực tế trên Cloud.
> - **Yêu cầu thành viên:** Hoàn thiện thời lượng và rà soát chéo số liệu thuộc phần được phân công theo khung chung.

## Thông tin chung buổi trình bày

- **Tên dự án:** Enterprise Customer Service AI Agent cho Bảo hiểm Nhân thọ (Life Insurance AI Assistant)
- **Nhóm thực hiện:** Nhóm 4 — Ngô Xuân Hậu, Phan Tiến Thịnh, Đặng Phạm Trung, Nguyễn Anh Tuấn, Lê Duy Vũ *(Phân công trình bày: Vũ — Phần 1–3 · Tuấn — Phần 4, 8 · Trung — Phần 5–6 · Thịnh — Phần 7)*
- **Bối cảnh / Môn học:** Phát triển ứng dụng Cloud (GV: Dương Lê Minh) · **Ngày trình bày:** `___` · **Tổng thời lượng:** `___` phút
- **Bản trình bày:** Demo 2.0 (AWS 2 EC2 + RDS + S3 + Nginx HTTPS/WSS) · **URL truy cập:** `https://<CLOUD_DOMAIN>` (theo biến `.env` triển khai)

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
  - **Hợp đồng giả lập:** Hợp đồng private sử dụng khung hợp đồng bảo hiểm thực tế, sau khi đã mô phỏng số liệu và tên khách hàng, dài 65 trang.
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
  - **Object Storage (MinIO local / AWS S3 Private trên Cloud):** Lưu PDF gốc bất biến theo phiên bản & checksum; Core kiểm quyền trước khi cấp Presigned URL có TTL.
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
  - Bước `Prepare` nạp ngữ cảnh hội thoại và danh mục sản phẩm hoạt động; 4 tool được phép gọi gồm: đọc hợp đồng tối thiểu (`list_contracts`, `get_contract_overview`), truy xuất `Public RAG` (`retrieve_public`) và `Private RAG` (`retrieve_private`) — chỉ trả bằng chứng, không bọc LLM con.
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
  - *Cấu hình triển khai thực tế trên AWS (Demo 2.0):*
    - **Compute tách 2 EC2 & Edge:** `EC2-App` (`compose.yaml` + `compose.cloud.yaml`) chạy **Nginx gateway** (TLS Let's Encrypt HTTPS/WSS `:80/:443`), `web` (Next.js), `core` (NestJS, `OUTBOX_MODE=broker-producer`), `redis` (broker & pub/sub `outbox:realtime`), `outbox-worker` (`OUTBOX_MODE=worker`) và `mailhog` (SMTP mock nội bộ `:1025`, Web UI bind `127.0.0.1:8025`). `EC2-Agent` (`compose.agent.yaml`) chạy riêng **LangGraph + Retrieval** ở `:8090` qua **Private IP trong VPC**, xác thực hai chiều bằng HMAC **`LI-HMAC-SHA256-v1`**.
    - **Database & Object Storage:** **AWS RDS PostgreSQL + `pgvector`** (`sslmode=require`) với 3 schema tách quyền (`business`, `rag`, `agent_runtime`); **AWS S3** bật *Block Public Access* lưu PDF Public/Private theo phiên bản (Core cấp **Presigned URL** có thời hạn) và bản sao lưu RDS.
    - **CI/CD, Secrets/IAM, Monitoring & Backup/Restore:** **GitHub Actions** ([`cd.yml`](../../.github/workflows/cd.yml) deploy `EC2-App` và `EC2-Agent` theo cờ kiểm soát riêng), tách `.env` ngoài Git + Docker credential volumes, **CloudWatch Metrics/Alarms + SNS email + AWS Budgets**, **RDS Snapshot + kiểm thử Restore thành công** lên instance tạm.
- **Phân tích tải & lộ trình mở rộng (kịch bản thiết kế, không phải kết quả benchmark):**
  - Mô hình mở theo cụm nhân sự (**1 Staff : 20 Customer**), quy hoạch 3 giai đoạn:
    - **P1:** 100 Staff / 2.000 Customer → 1.360 lượt/ngày → mốc quy hoạch **3 lượt đồng thời**.
    - **P2:** 1.000 Staff / 20.000 Customer → 13.600 lượt/ngày → mốc quy hoạch **30 lượt đồng thời**.
    - **P3:** 10.000 Staff / 200.000 Customer → 136.000 lượt/ngày (burst 17 lượt/giây) → mốc quy hoạch **300 lượt đồng thời**.
  - **Nút thắt & độ nhạy:** Độ trễ model tăng từ 12s lên 30s làm số lượt đồng thời tăng 2,5 lần; tăng compute Agent không khắc phục được model quota hay bão hòa DB. Hướng mở rộng: scale đúng thành phần, giới hạn admission/queue/retry/backoff, chuẩn bị tách Worker và RAG DB khi có căn cứ đo đạc.
- **Dự toán chi phí (Model & Hạ tầng Cloud):**
  - *Ước lượng khối lượng token thiết kế (chưa gồm embedding/caching):* P1 (~291,72M in / 44,88M out/tháng), P2 (~2.917,2M in / 448,8M out/tháng), P3 (~29.172M in / 4.488M out/tháng).
  - *Model & hai kịch bản ngân sách theo Demo 2.0:*
    - **Model & đơn giá tham chiếu (cấu hình 03/12):** `gemini-3.5-flash-lite` (`0,30 USD / 1M input` và `2,50 USD / 1M output`, gồm thinking tokens, Standard Paid Tier) + `gemini-embedding-2` (`1.536` chiều, chi phí embedding tính riêng).
    - **Workload W (vận hành thực tế):** Chi phí AWS + API model/embedding tăng theo lưu lượng P1–P3 và chính sách quota thực tế.
    - **Academic Deployment D (môi trường demo đồ án):** Hạ tầng AWS ~**35–66 USD/tháng** khi chạy 24/7 (`2 EC2 + EBS/Elastic IP ~20–45 USD`, `RDS Single-AZ ~15–20 USD` hoặc `0 USD` trong Free Tier năm đầu, `S3/CloudWatch <1 USD`), cộng phí Gemini API thực dùng (`265.458` tokens trong đợt chạy Cloud 02/12); có thể stop EC2/RDS ngoài giờ kiểm thử.
- **Tham chiếu:** [Cloud Architecture](../specifications/Cloud_Architecture.md), [Workload Analysis](../specifications/Workload_Analysis.md), [Hướng dẫn Demo 2.0](../operations/deploy-ec2-guide.md#11-triển-khai-tách-dịch-vụ-demo-20-2-ec2--aws-rds--aws-s3--https).
- **Thời lượng dự kiến:** ~3 phút · **Người trình bày:** `Trung`

---

## Phần 6. Kết quả đạt được, Kiểm thử & Đánh giá

*Mục tiêu: Trình bày bằng chứng định lượng từ nghiệm thu AWS Demo 2.0 và bộ kiểm định chất lượng cấu hình chốt.*

- **Mức độ hoàn thành & đối chiếu yêu cầu (Demo 2.0):**
  - **FR Must đạt:** **10 / 10** · **FR Should đạt:** **2 / 2** (`FR-011` Lịch sử hội thoại & `FR-013` Thông báo) · **NFR đạt:** **8 / 8** (`NFR-001` đến `NFR-008`).
  - **Ghi nhận phạm vi & giới hạn MVP:** Email demo dùng MailHog SMTP nội bộ thay cho AWS SES; hợp đồng `DEMO-HTHP-0001` giữ `synthetic=false, human_approved=false` cho mục đích demo; bộ lọc PII tự động bằng mã trước model ngoài, retention dài hạn, Multi-AZ HA/DR/RTO/RPO và benchmark P3 nằm ngoài phạm vi MVP.
- **Kết quả kiểm thử chức năng, bảo mật & độ tin cậy:**
  - *Bộ kiểm thử tự động & hồi quy (theo báo cáo chất lượng):* Core **50** ca, đối chiếu PDF gốc **3** ca, Gateway **8/8**, Agent **269** ca (**306** ca với PostgreSQL cô lập) và Chromium **7** ca đích (**51/68** ca mở rộng — giữ minh bạch các ca cần hoàn thiện ở bản nền).
  - *Kiểm chứng trực tiếp trên AWS Demo 2.0 (tổng duyệt 02/12 & kiểm tra hậu cập nhật `b6a039a`):*
    - **Sai quyền / mở PDF ngoài quyền:** `CUS-000002` và `STF-000002` đọc tài nguyên/PDF của `CUS-000001` đều bị chặn **`HTTP 404`**; đúng chủ sở hữu tải PDF Private `DEMO-HTHP-0001` qua Presigned URL S3 thành công (**`1.133.829` bytes**, khớp SHA-256).
    - **Staff Takeover khi AI đang chạy:** Staff tiếp quản giữa lúc AI xử lý; Core kích hoạt fence chặn callback AI đến muộn ghi đè transcript.
    - **Ticket Idempotency, Outbox & DLQ:** Gửi lặp cùng `clientRequestId` và nội dung trả **`replayed: true`** (giữ 1 Ticket); đổi nội dung cùng key trả **`409 Conflict`**; Outbox thử retry khi lỗi đẩy vào **`FAILED_DLQ`**, và realtime Redis pub/sub đẩy cập nhật sang WebSocket.
    - **Phục hồi từ sao lưu (Backup/Restore):** Tạo RDS snapshot trên AWS và **khôi phục thử nghiệm thành công** lên instance mới rồi dọn dẹp.
- **Telemetry AI thực tế trên AWS RDS (tổng duyệt Cloud 02/12/2026):**
  - *Corpus đã nạp trên Cloud:* **13 tài liệu Public** (`1.165` đoạn) và **hợp đồng Private `DEMO-HTHP-0001`** (`65` trang, `267` đoạn).
  - *Thống kê 34 lượt hoàn tất trên RDS (`agent_runs` + `ledgers`):* Trung bình gộp **`5,01s`**, **`p95 = 7,35s`**, **`62` model calls** (~1,82 call/lượt) và **`265.458` tokens** (~7.808 tokens/lượt):
    - `Customer Support`: **30 COMPLETED** (`avg 5,12s`, `p95 7,35s`, `56` model calls, `251.515` tokens); `3 FAILED` xảy ra trước khi vá `model.py`.
    - `Staff Copilot`: **4 COMPLETED** (`avg 4,19s`, `p95 5,25s`, `6` model calls, `13.943` tokens); `1 FAILED` thoáng qua (thử lại đạt).
  - Sau cập nhật `b6a039a` lên AWS, đã kiểm tra trực tiếp bấm citation (`p. N`) mở đúng trang PDF hợp đồng Private trên Web.
- **Đánh giá chất lượng AI/RAG (bộ đánh giá chuẩn hóa cấu hình chốt `b6a039a`, chạy local qua Core):**
  - Model sinh & embedding: `gemini-3.5-flash-lite` (`thinking_level = medium`, `8/16.000`, `fts_normalization = 1`) và `gemini-embedding-2` (1.536 chiều).
  - Tầng truy xuất Retrieval (36 ca Public trong `cases.json`): `recall@8 = 0,8194` · `ndcg@8 = 0,6508` · `MRR = 0,5945`.
  - Bộ đánh giá End-to-End (16 lượt hội thoại nhiều lượt `DEMO-HTHP-0001`, Vòng 3 `medium`): **14/16 lượt đạt (87,5%; 93,3% lượt hoàn tất)** · Trích dẫn đúng tài liệu & trang PDF gốc: **100%** (`0/16` sai quyền/phiên bản, `pageVerified = true`).
  - Trạng thái tiến độ, xử lý lỗi & retry trong lượt: hiển thị đủ chuỗi `PREPARING → LOOKING_UP → COMPOSING → RESULT` (`7/7` ca Chromium); backoff `2,0s` phục hồi **5/6 (83,3%)** lượt gặp `503`/`TIMEOUT`.
  - Số lần gọi model trung bình/lượt: **2,93** · Lượng token trung bình/lượt (`n = 10` lượt đủ telemetry): **14.528 input / 651 output** (+ **1.536 thinking**, tổng **16.715**).
  - Độ trễ trung bình / `p95` mỗi lượt AI trên bộ multi-turn phức tạp `medium`: **18,76s / 35,44s** (khác với `avg 5,01s / p95 7,35s` của lượt hỏi thực tế trên Cloud RDS 02/12 do độ phức tạp kịch bản và cấu hình thinking khác nhau) · Tỷ lệ lỗi/timeout: **6,25%** (`1/16` lượt do Gemini `503` hai lần liên tiếp).
- **Số đo hiệu năng Load Test & NFR (trực tiếp trên AWS Demo 2.0 ngày 02/12/2026):**
  - *Load test API nghiệp vụ (300 request ở 3 mức đồng thời, `0%` lỗi):* `10 VU` (`50/50`, `14,7 req/s`, **`p95 = 749,5 ms`**) · `25 VU` (`100/100`, `28,4 req/s`, **`p95 = 1.191,7 ms`**) · `50 VU` (`150/150`, `61,1 req/s`, **`p95 = 908,5 ms`**) → đạt **`NFR-004 ≤ 2 giây`** (loại trừ LLM & tải PDF).
  - *HTTPS Gateway (`/gateway-health`, `10 VU`):* `50/50` thành công (`0` lỗi), `avg = 740,7 ms`, **`p95 = 926,2 ms`**.
  - *Độ trễ thông báo (`NFR-006`):* Đã kiểm luồng `Outbox → Worker → Redis pub/sub → WebSocket + SMTP` chạy ổn định trên Cloud; bài đo mục tiêu `≤ 5 giây` dưới tải **Workload W** thuộc bước kiểm thử mở rộng tiếp theo.
- **Tham chiếu:** [SRS](../specifications/Requirement.md), [Kế hoạch theo tuần](../specifications/tiến%20độ%20project.md), [Theo dõi chất lượng Agent & Tổng duyệt Cloud 02/12](../agent/done/agent-quality-review.md), [Tham số & kết quả thực nghiệm](../agent/experiment-parameters.md), [Số đo Demo 2.0](../operations/deploy-ec2-guide.md#114-sơ-đồ-aws-thực-tế-kết-quả-đo-tải--dự-toán-chi-phí-demo-20).
- **Thời lượng dự kiến:** ~2 phút 30 giây · **Người trình bày:** `Trung`

---

## Phần 7. Demo hệ thống xuyên suốt

*Mục tiêu: Trình diễn trực tiếp các luồng nghiệp vụ cốt lõi trên đúng bản Demo 2.0, chứng minh AI + Phân quyền + Realtime + Ticket hoạt động liền mạch.*

- **Chuẩn bị môi trường & dữ liệu demo:**
  - **URL Demo 2.0:** `https://<CLOUD_DOMAIN>` (theo biến `.env` trên `EC2-App`).
  - **Bộ tài khoản synthetic dùng demo** (theo [dev-accounts](../operations/getting-started.md#dev-accounts)): Customer `CUS-000001` (`anh.customer@dev.example.invalid`, sở hữu `DEMO-HTHP-0001`), Customer `CUS-000002` (đối chứng phân quyền), Staff `STF-000001` (`minh.staff@dev.example.invalid`, phụ trách `CUS-000001`), Staff `STF-000002` (đối chứng ngoài phạm vi phân công).
  - **Bộ dữ liệu demo trên AWS RDS/S3:** 13 PDF Public (1.165 chunks) + hợp đồng Private 65 trang `DEMO-HTHP-0001` (267 chunks).
- **Kịch bản trình diễn chính (dự kiến `___` phút):**
  1. **Customer — Đăng nhập & Tra cứu đúng quyền:** Đăng nhập `CUS-000001`, xem danh mục 7 sản phẩm, xem hợp đồng `DEMO-HTHP-0001` và mở PDF đúng phiên bản qua Presigned URL S3.
  2. **Customer — Chat AI nhiều lượt có trích dẫn:** Hỏi điều khoản sản phẩm (Public RAG) và **nội dung điều khoản/trang cụ thể** của hợp đồng cá nhân (ví dụ trang 44 `DEMO-HTHP-0001` để kích hoạt `retrieve_private`, tránh chỉ hỏi tổng quan vốn chỉ gọi `get_contract_overview`), theo dõi tiến độ và bấm nút citation mở đúng trang PDF gốc.
  3. **Staff — Giám sát, Tiếp quản & Copilot:** Đăng nhập `STF-000001`, xem khách hàng (email/SĐT che mặc định → bấm Hiện có audit), mở lịch sử chat, dùng **Staff Copilot** tóm tắt/tra cứu nội bộ và chủ động **Takeover** (hoặc Accept yêu cầu) khi AI đang xử lý.
  4. **Xác nhận tạo Ticket & Thông báo:** AI đề xuất bản nháp Ticket (6 nhóm tóm tắt + nguồn) → Customer xem/sửa/xác nhận → Core tạo Ticket → Staff nhận **thông báo in-app realtime** trên trình duyệt (quả chuông) rồi tiếp nhận Ticket *(lưu ý: `mailhog` Web UI `127.0.0.1:8025` chỉ mở nội bộ trên `EC2-App`, không public qua Nginx; khi cần minh họa email SMTP thì dùng SSH tunnel hoặc kiểm API nội bộ trên host)*.
  5. **Kiểm chứng nhanh tình huống biên (nếu đủ thời gian):** Tài khoản `CUS-000002` / `STF-000002` truy cập sai quyền bị chặn `404` hoặc câu hỏi ngoài phạm vi được AI từ chối thay vì suy đoán.
- **Phương án dự phòng khi sự cố mạng/model:** Video quay sẵn toàn bộ luồng trên Demo 2.0 (`___`) và kịch bản chuyển tiếp nhanh (`___`).
- **Thời lượng dự kiến:** `___` phút · **Người trình bày:** `Thịnh`

---

## Phần 8. Giới hạn hiện tại, Hướng phát triển & Kết luận

*Mục tiêu: Thể hiện góc nhìn kỹ thuật chín chắn — nhận diện đúng giới hạn của MVP và lộ trình phát triển khả thi.*

- **Giới hạn hiện tại của bản MVP:**
  - *An toàn & bảo vệ PII:* Đã che liên hệ phía Staff, áp dụng 6 quy tắc prompt và bổ sung bộ lọc PII xác định tiếng Việt bằng mã cho luồng online Agent (trước khi gửi Gemini & tại đầu ra) cùng chốt chặn `TicketDraft` phía Core; tuy nhiên chưa bao phủ làm sạch tài liệu Private lúc lập chỉ mục offline, kiểm soát tồn dư checkpoint/log và nhận diện tên/PHI tự do bằng ML/NER (production ưu tiên tự vận hành model hoặc hạ tầng riêng).
  - *Vận hành production:* Chính sách retention log/audit/checkpoint dài hạn, đa vùng sẵn sàng cao (Multi-AZ HA/DR), RTO/RPO và benchmark ở quy mô P3 chưa nằm trong phạm vi nghiệm thu MVP.
- **Hướng phát triển tiếp theo (Sau Demo 2.0 / Agent 3.0):**
  - *GraphRAG:* Khảo sát biểu diễn quan hệ giữa điều khoản, quyền lợi, loại trừ và dẫn chiếu chéo; phát triển khi có yêu cầu đặc biệt, so sánh định lượng với Hybrid Retrieval hiện tại trước khi quyết định triển khai.
  - *Mở rộng Che PII & vận hành model nội bộ:* Hoàn thiện làm sạch Private ở bước lập chỉ mục offline, chính sách TTL cho checkpoint/log và đánh giá hướng tự vận hành model/giả danh đảo ngược cho dữ liệu thật.
- **Thời lượng dự kiến:** `___` phút · **Người trình bày:** `Tuấn`

---

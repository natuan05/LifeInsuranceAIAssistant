# Tài liệu dự án

Khi bắt đầu sửa code, đọc [quy tắc repo](../AGENTS.md), [kiến trúc hiện tại](architecture/overview.md) và [đối chiếu nguồn](project/source-review.md). Sau đó chọn tài liệu theo phần đang làm.

## Việc còn lại để hoàn thành dự án

**Demo 1.0** là bản Docker Compose đã chạy thử trên một máy EC2. **Demo 2.0** là bản bàn giao, tách các thành phần và chạy đầy đủ trên Cloud theo [kiến trúc Cloud](specifications/Cloud_Architecture.md). Nhóm chốt **100% phạm vi bàn giao** khi hoàn thành các mục dưới đây và tổng duyệt trên cùng một bản Demo 2.0.

Agent tối ưu trên Docker Compose local trong lúc App + Infra hoàn thiện nghiệp vụ và dựng Cloud. Hai nhóm thống nhất trước [hợp đồng Core–Agent](../contracts/agent-v1.md) về quyền truy cập, ID và phiên bản tài liệu, trạng thái lượt AI và định dạng đề xuất Ticket.

### Nhóm Agent

- [x] **Public/Private RAG local.** Đã lập chỉ mục Public và kiểm hợp đồng Private demo trên Docker Compose. Core cấp đúng phạm vi, tài liệu và phiên bản. Duyệt corpus và nạp Cloud thuộc phần nghiệm thu Demo 2.0.
- [x] **Chất lượng AI.** Đã sửa và chạy hồi quy [AG-01 đến AG-06](agent/done/agent-quality-review.md) trên Docker Compose local, gồm mở đúng trang PDF, trạng thái từng lượt AI và danh mục sản phẩm từ Core.
- [x] **Đề xuất Ticket.** Đã nối tóm tắt sáu nhóm và nguồn vào bản nháp Ticket để Customer xem và xác nhận trên Docker Compose local. [Hợp đồng xác nhận Ticket](ui/staff/plans/tickets/06-agent-confirmation.md)
- [x] **Bàn giao dữ liệu và cấu hình Agent.** Đã ghi cách xử lý Markdown/PDF, cấu hình mẫu, lệnh nạp Public, quy trình nhập Private và các ca kiểm tra trong [tài liệu bàn giao](agent/done/data-embedding-handoff.md).
- [x] **Nghiệm thu Agent trên Demo 2.0.** Đã kiểm chứng Customer (Public RAG, Private RAG `DEMO-HTHP-0001`, Ticket) và Staff Copilot trên Demo 2.0, tổng hợp trong [báo cáo chất lượng Agent](agent/done/agent-quality-review.md#tổng-duyệt-demo-20-trên-cloud-02122026): `CUSTOMER_SUPPORT` `30 COMPLETED` (`avg 5,12s`, `p95 7,35s`, `56` calls, `251.515` tokens) / `3 FAILED`; `STAFF_COPILOT` `4 COMPLETED` (`avg 4,19s`, `p95 5,25s`, `6` calls, `13.943` tokens) / `1 FAILED`.

### Nhóm App + Infra

- [x] **Phân quyền và UI.** Đã triển khai và kiểm local quyền tra hợp đồng riêng, quyền xem chat, cấp đúng phiên bản tài liệu và phần Core/Web của [AG-01, AG-02, AG-03](agent/done/agent-quality-review.md).
- [x] **Luồng Ticket.** Đã nối và kiểm local đề xuất AI, bản nháp Customer xem/sửa/xác nhận và luồng Staff tiếp nhận. Core kiểm quyền, chống tạo trùng và lưu Ticket cùng outbox trong một giao dịch. [Luồng xác nhận](ui/staff/plans/tickets/06-agent-confirmation.md) · [Thông báo Ticket](ui/staff/plans/tickets/05-notification-events.md)
- [x] **Hạ tầng Demo 2.0.** Đã triển khai tách EC2 App (`gateway`/`web`/`core`/`redis`/`outbox-worker`), EC2 Agent (`agent`), AWS RDS (`pgvector`) và AWS S3 qua `compose.cloud.yaml` / `compose.agent.yaml`; đã nạp dữ liệu dev, 13 tài liệu Public (1.165 chunks) và bản Private demo `DEMO-HTHP-0001` (267 chunks). Đã nối và kiểm chứng Outbox qua Redis broker (`outbox:queue` / `outbox:realtime`) tới `outbox-worker` tạo thông báo `SUPPORT_TICKET_CREATED` và gửi email SMTP (Mailhog). *(Cờ duyệt corpus `human_approved` giữ theo quy trình nghiệp vụ riêng).*
- [x] **Vận hành.** Đã cấu hình tên miền, HTTPS/WSS (Nginx + Let's Encrypt), secrets, CloudWatch Alarm + SNS email, sao lưu RDS lên S3, thử khôi phục từ snapshot `test` thành công và chạy xanh CI/CD [Deploy Cloud (EC2)](../.github/workflows/cd.yml) khi merge `main`. *(Có thể giữ credential S3 trong `.env` hoặc chuyển sang IAM Role; `FAILED_DLQ` kiểm qua retry outbox).*
- [x] **Tài liệu và chi phí.** Đã bổ sung hướng dẫn triển khai 2 EC2 + RDS + S3 + HTTPS/CI-CD, sơ đồ AWS thực tế, kết quả đo tải HTTPS (`50/50`, `0` lỗi, `p95 926,2 ms`), số liệu model/token từ RDS và dự toán chi phí Demo 2.0 tại [hướng dẫn EC2](operations/deploy-ec2-guide.md#11-triển-khai-tách-dịch-vụ-demo-20-2-ec2--aws-rds--aws-s3--https); API/Event Contracts và ERD giữ nguyên theo `main`. [Đo tải và chi phí](specifications/Workload_Analysis.md)

### Hai nhóm cùng nghiệm thu và bàn giao

- [x] **Demo xuyên suốt.** Đã kiểm trên Demo 2.0 (`feat/cloud-aws` qua `b44f206`) đầy đủ các luồng: đăng nhập, Public/Private RAG, mở PDF Private từ S3 (khớp SHA-256), từ chối `404` ngoài quyền, tiếp quản ngay lúc AI đang trả lời, Customer xác nhận Ticket, Staff nhận thông báo và Staff Copilot.
- [x] **Kết quả nghiệm thu.** Đạt toàn bộ chức năng Must và yêu cầu phi chức năng trên Demo 2.0: cách ly quyền (`404`), chống lặp Ticket (`replayed: true` / `409`), phục hồi sau lỗi model thoáng qua, tải HTTPS (`50/50`, `p95 926,2 ms`) và độ trễ AI (`avg 5,12s`, `p95 7,35s`). Chi tiết tại [báo cáo chất lượng Agent](agent/done/agent-quality-review.md#tổng-duyệt-demo-20-trên-cloud-02122026).
- [ ] **Báo cáo và tổng duyệt.** Chốt báo cáo tổng kết, dữ liệu demo giả lập, kịch bản, slide, video và phương án dự phòng. Đối chiếu báo cáo theo tuần và tổng duyệt trên đúng bản sẽ trình bày. [Kế hoạch tuần 8–13](specifications/tiến%20độ%20project.md)

## Agent 3.0 — nghiên cứu sau Demo 2.0

- [ ] **Graph cho RAG.** Khảo sát GraphRAG và cách dùng quan hệ giữa điều khoản, quyền lợi, ngoại lệ và dẫn chiếu để tìm bằng chứng. So với [hybrid retrieval hiện tại](specifications/Agent_Design.md#hybrid-retrieval) trên cùng bộ câu hỏi, đo độ chính xác, nguồn trích dẫn, độ trễ và chi phí. Dựa vào kết quả để quyết định có cần triển khai.
- [ ] **Che PII cho Agent.** Core che email/số điện thoại khi Staff xem hồ sơ; Agent có 6 quy tắc prompt. **Đã triển khai (04/12/2026):** bộ lọc PII xác định tiếng Việt bằng mã cho luồng online (hội thoại, lịch sử, trích đoạn Private, query embedding/FTS trước khi gửi Gemini; đầu ra `Finalize` của Agent; và lớp phòng thủ `TicketDraft` phía Core) cùng kiểm thử giả lập, giữ nguyên họ tên hợp đồng, mã hợp đồng, thông số nghiệp vụ, tài liệu Public và khái niệm bệnh lý chung. **Còn lại:** làm sạch tài liệu Private ở bước lập chỉ mục offline, kiểm soát tồn dư/retention trong checkpoint/log và kiểm lại với Gemini thật khi Private RAG hoàn chỉnh. [Chính sách bảo vệ dữ liệu Agent](specifications/Agent_Design.md#customer-data-redaction)

## Tra cứu tài liệu theo chức năng

| Phạm vi | Tài liệu |
| --- | --- |
| Kiến trúc và ranh giới Web–Core–Agent | [Tổng quan và baseline local](architecture/overview.md) |
| Customer Portal và Staff Workspace | [Tài liệu UI](ui/README.md), [tiến độ triển khai](ui/implementation-status.md), [kế hoạch Customer](ui/customer/plans/README.md), [kế hoạch Staff](ui/staff/plans/README.md) |
| Agent và RAG | [Thiết kế Agent](specifications/Agent_Design.md#design-overview), [contract Core–Agent](../contracts/agent-v1.md), [kế hoạch triển khai](agent/plans/2026-10-31-agent-rag-implementation.md), [bàn giao Core/Web](agent/plans/2026-11-07-agent-core-handoff.md) |
| Chất lượng Agent và retrieval | [Tham số thử nghiệm Agent/RAG](agent/experiment-parameters.md), [checklist chất lượng Agent](agent/done/agent-quality-review.md), [quyết định sau review Public RAG](agent/done/public-rag-review-fixes.md) |
| Cấu hình, quyền và dữ liệu | [Bàn giao dữ liệu và embedding Agent](agent/done/data-embedding-handoff.md), [quy tắc cấu hình và dữ liệu](data/configuration-and-data.md), [quy trình xử lý tài liệu sản phẩm](data/document-processing-workflow.md) |
| Chạy local và triển khai | [Getting Started](operations/getting-started.md), [hướng dẫn EC2](operations/deploy-ec2-guide.md) |
| Phạm vi và quyết định dự án | [Đối chiếu nguồn](project/source-review.md), [hướng phát triển](project/next-steps.md), [đặc tả nguồn](specifications/), [ADR về cấu trúc repo](adr/0001-repository-layout.md) |

Dùng checklist chức năng và code để xác định phần đã triển khai. Dùng đặc tả và ADR để tra yêu cầu, quyết định và các đề xuất còn mở.

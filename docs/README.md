# Tài liệu dự án

Khi bắt đầu sửa code, đọc [quy tắc repo](../AGENTS.md), [kiến trúc hiện tại](architecture/overview.md) và [đối chiếu nguồn](project/source-review.md). Sau đó chọn tài liệu theo phần đang làm.

## Việc còn lại để hoàn thành dự án

**Demo 1.0** là bản Docker Compose đã chạy thử trên một máy EC2. **Demo 2.0** là bản bàn giao, tách các thành phần và chạy đầy đủ trên Cloud theo [kiến trúc Cloud](specifications/Cloud_Architecture.md). Nhóm chốt **100% phạm vi bàn giao** khi hoàn thành các mục dưới đây và tổng duyệt trên cùng một bản Demo 2.0.

Agent tối ưu trên Docker Compose local trong lúc App + Infra hoàn thiện nghiệp vụ và dựng Cloud. Hai nhóm thống nhất trước [hợp đồng Core–Agent](../contracts/agent-v1.md) về quyền truy cập, ID và phiên bản tài liệu, trạng thái lượt AI và định dạng đề xuất Ticket.

### Nhóm Agent

- [x] **Public/Private RAG local.** Đã lập chỉ mục Public và kiểm hợp đồng Private demo trên Docker Compose. Core cấp đúng phạm vi, tài liệu và phiên bản. Duyệt corpus và nạp Cloud thuộc phần nghiệm thu Demo 2.0.
- [x] **Chất lượng AI.** Đã sửa và chạy hồi quy [AG-01 đến AG-06](agent/agent-quality-review.md) trên Docker Compose local, gồm mở đúng trang PDF, trạng thái từng lượt AI và danh mục sản phẩm từ Core.
- [x] **Đề xuất Ticket.** Đã nối tóm tắt sáu nhóm và nguồn vào bản nháp Ticket để Customer xem và xác nhận trên Docker Compose local. [Hợp đồng xác nhận Ticket](ui/staff/plans/tickets/06-agent-confirmation.md)
- [x] **Bàn giao dữ liệu và cấu hình Agent.** Đã ghi cách xử lý Markdown/PDF, cấu hình mẫu, lệnh nạp Public, quy trình nhập Private và các ca kiểm tra trong [tài liệu bàn giao](agent/data-embedding-handoff.md).
- [ ] **Nghiệm thu Agent trên Demo 2.0.** Đã có ca Customer chạy Gemini thật ở local. Chạy lại Customer và Staff Copilot trên Demo 2.0, kiểm nguồn Ticket với Agent thật và tổng hợp kết quả, độ trễ, số lần gọi model và lượng token.

### Nhóm App + Infra

- [x] **Phân quyền và UI.** Đã triển khai và kiểm local quyền tra hợp đồng riêng, quyền xem chat, cấp đúng phiên bản tài liệu và phần Core/Web của [AG-01, AG-02, AG-03](agent/agent-quality-review.md).
- [x] **Luồng Ticket.** Đã nối và kiểm local đề xuất AI, bản nháp Customer xem/sửa/xác nhận và luồng Staff tiếp nhận. Core kiểm quyền, chống tạo trùng và lưu Ticket cùng outbox trong một giao dịch. [Luồng xác nhận](ui/staff/plans/tickets/06-agent-confirmation.md) · [Thông báo Ticket](ui/staff/plans/tickets/05-notification-events.md)
- [ ] **Hạ tầng Demo 2.0.** Chốt dịch vụ AWS và triển khai tách Web, Core, Agent, PostgreSQL/pgvector và kho PDF. Nạp dữ liệu giả lập và chỉ mục đã duyệt. Nối outbox qua broker tới worker để gửi thông báo trong app và email.
- [ ] **Vận hành.** Cấu hình tên miền, HTTPS/WSS, quyền dịch vụ, secrets, triển khai tự động và giám sát. Thử cơ chế gửi lại, hàng đợi lỗi và khôi phục từ sao lưu.
- [ ] **Tài liệu và chi phí.** Cập nhật API/Event Contracts, ERD, hướng dẫn triển khai lại và sơ đồ dịch vụ AWS thực tế. Đo tải, độ trễ p95 và tỷ lệ lỗi. Tổng hợp cùng số lần gọi model và lượng token để chốt dự toán Cloud W/D. [Đo tải và chi phí](specifications/Workload_Analysis.md)

### Hai nhóm cùng nghiệm thu và bàn giao

- [ ] **Demo xuyên suốt.** Ghi commit và URL Demo 2.0. Chạy đăng nhập, tra cứu và mở PDF đúng quyền, chat nhiều lượt với AI có nguồn, Staff Copilot, tiếp quản khi AI đang trả lời, Customer xác nhận Ticket và Staff nhận thông báo rồi tiếp nhận.
- [ ] **Kết quả nghiệm thu.** Ghi đạt/chưa đạt cho các chức năng Must và yêu cầu phi chức năng. Kiểm tình huống sai quyền, kết quả AI đến muộn, thao tác lặp và lỗi lưu hoặc gửi thông báo.
- [ ] **Báo cáo và tổng duyệt.** Chốt báo cáo tổng kết, dữ liệu demo giả lập, kịch bản, slide, video và phương án dự phòng. Đối chiếu báo cáo theo tuần và tổng duyệt trên đúng bản sẽ trình bày. [Kế hoạch tuần 8–13](specifications/tiến%20độ%20project.md)

## Agent 3.0 — nghiên cứu sau Demo 2.0

- [ ] **Graph cho RAG.** Khảo sát GraphRAG và cách dùng quan hệ giữa điều khoản, quyền lợi, ngoại lệ và dẫn chiếu để tìm bằng chứng. So với [hybrid retrieval hiện tại](specifications/Agent_Design.md#hybrid-retrieval) trên cùng bộ câu hỏi, đo độ chính xác, nguồn trích dẫn, độ trễ và chi phí. Dựa vào kết quả để quyết định có cần triển khai.
- [ ] **Che PII cho Agent.** Ghi nhận phần đang áp dụng: Core che email/số điện thoại khi Staff xem hồ sơ, Agent có quy tắc trong prompt. Khảo sát bộ lọc nhận diện và che PII bằng mã trước khi gửi câu hỏi hoặc tài liệu sang Gemini để tạo embedding hoặc sinh câu trả lời. Kiểm tra cả đầu ra và dữ liệu lưu trong log/checkpoint. Thử với dữ liệu giả lập, rồi kiểm lại khi Private RAG hoàn chỉnh. [Phạm vi bảo vệ dữ liệu trong MVP](specifications/Agent_Design.md#customer-data-redaction)

## Tra cứu tài liệu theo chức năng

| Phạm vi | Tài liệu |
| --- | --- |
| Kiến trúc và ranh giới Web–Core–Agent | [Tổng quan và baseline local](architecture/overview.md) |
| Customer Portal và Staff Workspace | [Tài liệu UI](ui/README.md), [tiến độ triển khai](ui/implementation-status.md), [kế hoạch Customer](ui/customer/plans/README.md), [kế hoạch Staff](ui/staff/plans/README.md) |
| Agent và RAG | [Thiết kế Agent](specifications/Agent_Design.md#design-overview), [contract Core–Agent](../contracts/agent-v1.md), [kế hoạch triển khai](agent/plans/2026-10-31-agent-rag-implementation.md), [bàn giao Core/Web](agent/plans/2026-11-07-agent-core-handoff.md) |
| Chất lượng Agent và retrieval | [Checklist chất lượng Agent](agent/agent-quality-review.md), [quyết định sau review Public RAG](agent/public-rag-review-fixes.md) |
| Cấu hình, quyền và dữ liệu | [Bàn giao dữ liệu và embedding Agent](agent/data-embedding-handoff.md), [quy tắc cấu hình và dữ liệu](data/configuration-and-data.md), [quy trình xử lý tài liệu sản phẩm](data/document-processing-workflow.md) |
| Chạy local và triển khai | [Getting Started](operations/getting-started.md), [hướng dẫn EC2](operations/deploy-ec2-guide.md) |
| Phạm vi và quyết định dự án | [Đối chiếu nguồn](project/source-review.md), [hướng phát triển](project/next-steps.md), [đặc tả nguồn](specifications/), [ADR về cấu trúc repo](adr/0001-repository-layout.md) |

Dùng checklist chức năng và code để xác định phần đã triển khai. Dùng đặc tả và ADR để tra yêu cầu, quyết định và các đề xuất còn mở.

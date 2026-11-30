# Tài liệu dự án

Khi bắt đầu sửa code, đọc [quy tắc repo](../AGENTS.md), [kiến trúc hiện tại](architecture/overview.md) và [đối chiếu nguồn](project/source-review.md). Sau đó chọn tài liệu theo phần đang làm.

| Phạm vi | Tài liệu |
| --- | --- |
| Kiến trúc và ranh giới Web–Core–Agent | [Tổng quan và baseline local](architecture/overview.md) |
| Customer Portal và Staff Workspace | [Tài liệu UI](ui/README.md), [tiến độ triển khai](ui/implementation-status.md), [kế hoạch Customer](ui/customer/plans/README.md), [kế hoạch Staff](ui/staff/plans/README.md) |
| Agent và RAG | [Thiết kế Agent](specifications/Agent_Design.md#design-overview), [contract Core–Agent](../contracts/agent-v1.md), [kế hoạch triển khai](agent/plans/2026-10-31-agent-rag-implementation.md), [bàn giao Core/Web](agent/plans/2026-11-07-agent-core-handoff.md) |
| Chất lượng Agent và retrieval | [Checklist chất lượng Agent](agent/agent-quality-review.md), [quyết định sau review Public RAG](agent/public-rag-review-fixes.md) |
| Cấu hình, quyền và dữ liệu | [Quy tắc cấu hình và dữ liệu](data/configuration-and-data.md), [quy trình xử lý tài liệu sản phẩm](data/document-processing-workflow.md) |
| Chạy local và triển khai | [Getting Started](operations/getting-started.md), [hướng dẫn EC2](operations/deploy-ec2-guide.md) |
| Phạm vi và quyết định dự án | [Đối chiếu nguồn](project/source-review.md), [hướng phát triển](project/next-steps.md), [đặc tả nguồn](specifications/), [ADR về cấu trúc repo](adr/0001-repository-layout.md) |

Dùng checklist chức năng và code để xác định phần đã triển khai. Dùng đặc tả và ADR để tra yêu cầu, quyết định và các đề xuất còn mở.

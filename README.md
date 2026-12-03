# Life Insurance AI Assistant

Ứng dụng hỗ trợ bảo hiểm nhân thọ, gồm Next.js frontend, NestJS Core, PostgreSQL/pgvector, Nginx gateway, DbGate và tool quản trị tài khoản local.

Customer và Staff có tài khoản, tra cứu sản phẩm/hợp đồng/PDF, chat hai đầu và Ticket. Chức năng đã triển khai và phần còn làm được quản lý tại [tiến độ Application](docs/ui/implementation-status.md).

MVP dùng Gemini API và Gemini Embedding 2 (`gemini-embedding-2`, 1536 chiều) theo quyết định ngày 13/11/2026. Model sinh là Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`), xác nhận ngày 03/12/2026. Cấu hình vận hành và nghiệm thu tiếp tục theo G4 trong [Agent Design](docs/specifications/Agent_Design.md#managed-model-api).

MVP dùng **7 sản phẩm Manulife: 4 chính và 3 bổ trợ**; xem [danh sách và phạm vi dữ liệu](docs/specifications/Agent_Design.md#mvp-products).

- [Mục lục tài liệu dự án](docs/README.md).
- [Hướng dẫn thiết lập và sử dụng dự án](docs/operations/getting-started.md) — env, Docker, admin, cổng, Swagger và tài khoản seed.
- [Kiến trúc và baseline local](docs/architecture/overview.md).
- [Kiến trúc Cloud và trách nhiệm thành phần](docs/specifications/Cloud_Architecture.md) — sơ đồ capability đích, đã loại Scheduled Task Execution; không phải bản kiểm kê hạ tầng đang chạy.
- [Đặc thù hệ thống và phân tích tải](docs/specifications/Workload_Analysis.md) — giả định P1–P3, phép tính capacity, nút thắt mở rộng và chi phí model.
- [Bản tổng thể Agent/RAG](docs/specifications/Agent_Design.md#design-overview) — các quyết định đã thống nhất; phân biệt đặc tả thực thi và lựa chọn còn mở.
- [Tài liệu UI và thứ tự đọc](docs/ui/README.md), [checklist đã làm/còn thiếu và gap](docs/ui/implementation-status.md), [menu MVP](docs/ui/menu.md).
- [Kế hoạch và tiến độ theo tuần](docs/specifications/tiến%20độ%20project.md).
- [Đặc tả nguồn](docs/specifications) và [đối chiếu nguồn](docs/project/source-review.md).
- [Quy tắc cấu hình và dữ liệu](docs/data/configuration-and-data.md).

Mặc định chỉ dùng dữ liệu sinh hoàn toàn giả lập. Các [bộ hợp đồng demo được phép lưu Git](data/private/README.md) có nguồn đã khử định danh và chưa được duyệt cho RAG. Core sở hữu danh tính, phân quyền và nghiệp vụ; Agent gọi Business API của Core.

Chạy local bằng `docker compose up -d --build --wait` qua gateway. Cấu hình dùng `.env` root từ `.env.example`; runtime credentials và dữ liệu lưu trong Docker volumes. Tool host dùng thư mục dữ liệu người dùng ngoài repo. Cài đặt, tài khoản và vận hành tại [Getting Started](docs/operations/getting-started.md).

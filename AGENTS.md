# Quy tắc làm việc trong repo

- Đọc `README.md`, `docs/architecture/overview.md` và `docs/project/source-review.md` trước khi thay đổi. Tra theo chức năng tại `docs/README.md`.
- Đợt khởi tạo chỉ gồm cấu trúc và tài liệu. Chỉ thêm code, dependencies, database hoặc cloud khi có yêu cầu tiếp theo.
- Core sở hữu phân quyền và nghiệp vụ. Agent gọi Business API, không truy cập trực tiếp business database.
- Retrieval chỉ trả tài liệu đúng quyền và phiên bản. Không lấy danh tính hoặc quyền từ LLM.
- Trạng thái Agent phải lưu bền vững; ghi checkpoint khác với ghi nghiệp vụ.
- Tạo Ticket cần xác nhận hợp lệ và chống trùng do Core thực thi.
- Chỉ dùng dữ liệu khách hàng/hợp đồng sinh hoàn toàn giả lập; không dùng hồ sơ thật đã che tên.
- Không đưa secrets, dữ liệu chạy local hoặc nội dung Private vào Git, prompt hay log không cần thiết.
- Ngoại lệ được người dùng xác nhận: email/mã/mật khẩu cố định của 5 tài khoản synthetic dev local trong `docs/operations/getting-started.md#dev-accounts` được công khai trong source/tài liệu/log seed cho team; không áp dụng với DB credentials, operator credentials hoặc dữ liệu thật.
- Ngoại lệ bổ sung được người dùng xác nhận: bộ credential DB/MinIO synthetic local cố định trong `.env.example` và `docs/operations/getting-started.md#local-infrastructure-accounts` được phép công khai cho team. Chỉ áp dụng đúng bộ giá trị mẫu này; không công khai credential ngẫu nhiên đang dùng trên máy, operator, cloud hoặc dữ liệu thật. Không tự rotate credential/volume cũ để ép khớp mẫu.
- ADR có trạng thái đề xuất vẫn là đề xuất. Ghi lại điểm chưa chốt; không biến chúng thành mặc định trong code.
- Chỉ thêm module, package dùng chung hoặc ứng dụng mới khi có nhu cầu cụ thể.
- Không stage hoặc commit nếu người dùng chưa yêu cầu rõ ràng trong công việc hiện tại.
- Review phải bao quát toàn bộ phạm vi thay đổi và các nhánh liên quan, gồm legacy/nâng cấp, dữ liệu lớn, retry, concurrency và phân quyền; không chỉ kiểm bản sửa gần nhất. Mỗi lỗi được sửa cần regression phù hợp và kiểm các nhánh tương tự. Nêu rõ giới hạn kiểm chứng, không kết luận hoàn tất chỉ vì bộ test hiện có đã qua.
- Không chụp screenshot để kiểm chứng trừ khi người dùng yêu cầu; ưu tiên kết quả lệnh và log ngắn.

- Ngoại lệ người dùng xác nhận ngày 02/11/2026: được dùng trực tiếp bản hợp đồng đã khử định danh 65 trang, bổ sung dữ liệu demo để chuẩn bị corpus Private local. Nguồn này vẫn `synthetic=false`, không gọi là sinh hoàn toàn giả lập; lưu trong `.local/private/manulife/`, chưa tự đưa Git, seed, chunk hoặc embedding. Không khôi phục định danh thật; ô bị loại chưa điền phải được coi là thiếu dữ liệu. Việc chuẩn bị bản demo không tự đồng nghĩa đã duyệt chất lượng nguồn.

- Ngoại lệ bổ sung ngày 03/11/2026: người dùng yêu cầu commit cả bản Private demo đầy đủ. Chỉ cho phép `data/private/manulife-demo-full-v1/{contract.md,README.md,manifest.json}` và README thư mục cha vào Git. Bản nguồn thật đã khử định danh vẫn `synthetic=false`, chưa human/RAG approval; không kèm PDF, ảnh, bản thô hoặc định danh thật. Ngoại lệ này thay hạn chế Git của bản demo ngày 02/11, không tự cho phép seed/chunk/embedding.
- Ngoại lệ bổ sung ngày 02/12/2026: được công khai bộ demo `DEMO-HTHP-0001` trên `main`, gồm Markdown, PDF dựng lại, README và manifest trong `data/private/DEMO-HTHP-0001/`. Giữ `synthetic=false` theo nguồn điều khoản. Ngoại lệ chỉ áp dụng cho bộ file này và quyền lưu Git.
- Không tự tạo file `.md` report/báo cáo, audit log, scratchpad hoặc bản tổng kết công việc. Trả kết quả kiểm tra ngắn trong chat; chỉ cập nhật tài liệu/checklist hiện có khi phù hợp. Chỉ tạo file báo cáo mới nếu người dùng yêu cầu rõ ràng.
- Tài liệu phải tổng quát, dùng chung cho cả team: mô tả chức năng, API, data model và cách triển khai từ repo; không phụ thuộc máy, tài khoản, đường dẫn tuyệt đối hoặc dữ liệu riêng của một thành viên. Getting Started hướng dẫn môi trường phát triển chung; phân biệt seed dùng chung với fixture kiểm thử cô lập. Nêu rõ phần đã triển khai và phần còn kế hoạch. Plans chia folder theo chức năng app, gồm API/vị trí code/luồng/tests; không tự thêm nhóm Release hoặc kế hoạch chuẩn bị commit.
- Viết tài liệu ngắn gọn, tổng quát, rõ ràng và rành mạch. Giữ bảng DB đầy đủ khi cần; tránh suy luận dài dòng, nhật ký sửa lỗi và giải thích/dẫn chéo lặp lại.
- Tài liệu chức năng hợp đồng bảo hiểm dùng tên `policies.md`, nhất quán với Policy/InsurancePolicy; khi đổi tên phải cập nhật liên kết liên quan.
- FE/BE local chỉ chạy bằng Docker Compose qua gateway; không thêm lại chế độ chạy Web/Core trên host bằng npm. Credential runtime nằm trong Docker volumes, dữ liệu riêng của tool host đặt ngoài repo theo thư mục dữ liệu người dùng; không tạo `.local` trong repo để chạy ứng dụng.
- Kết thúc mỗi công việc phải dọn script dùng một lần, file tạm, log/cache kiểm thử và artifact do mình tạo không còn cần thiết; không để lại để người dùng tự dọn. Ưu tiên chạy kiểm tra trực tiếp không tạo file. Chỉ giữ script được dùng lâu dài trong quy trình dự án. Trước khi dọn phải xác minh đúng đường dẫn và bảo toàn dữ liệu/credential đang dùng; không xóa Docker volumes hoặc file của người dùng chỉ vì chúng bị Git ignore.
- Lệnh dựng/khởi động được hướng dẫn cho thành viên phải thông báo sau thành công: URL truy cập, đường dẫn tuyệt đối của file riêng ngoài repo, lệnh tạo/lấy tài khoản và file nào chưa được tạo. Không in secret; phân biệt rõ dữ liệu trong Docker volumes với file do tool xuất ra host.
- Cấu hình local tập trung ở `.env` root và `.env.example`; Compose chỉ truyền các biến cần thiết cho từng service. Không tạo lại env riêng cho Web/Core. Credential đã có phải được giữ; thay env không được tự rotate hoặc reset dữ liệu. Tài liệu mô tả cơ chế của dự án, không ghi tên/đường dẫn repo tham khảo.

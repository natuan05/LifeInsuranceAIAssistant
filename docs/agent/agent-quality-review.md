# Theo dõi chất lượng Agent

Mốc đối chiếu **24/11/2026** trên bản tích hợp `6b65a80`, với Gemini 3.5 Flash-Lite, Gemini Embedding 2 và 13 tài liệu Public đã index. Phạm vi gồm chat Customer qua Web → Core → Agent, chất lượng câu trả lời Public và xử lý lỗi model. Năm lượt chat chạy thật. Các ca trạng thái Web và lỗi provider có điều kiện được chạy bằng mock.

| Mã | Vấn đề | Thành phần liên quan | Trạng thái ở mốc đối chiếu |
| --- | --- | --- | --- |
| AG-01 | Trích dẫn sai trang PDF | Chuyển đổi tài liệu, Agent, Core, Web | Đã khoanh vùng |
| AG-02 | Thiếu trạng thái đang xử lý và thất bại | Agent, Core, Web | Đã khoanh vùng |
| AG-03 | Danh mục thiếu sản phẩm | Agent, Core | Đã khoanh vùng |
| AG-04 | Trả lời thiếu các ý có thể kiểm chứng | Retrieval, Agent | Đã khoanh vùng |
| AG-05 | Gán nhầm quyền lợi giữa sản phẩm | Retrieval, Agent | Đã khoanh vùng |
| AG-06 | Mất nguyên nhân lỗi model và thiếu retry trong lượt | Adapter Gemini, Agent | Đã khoanh vùng |

Ở mốc đối chiếu, cả sáu lỗi còn mở. Khi kiểm lại, ghi phiên bản và kết quả vào cột trạng thái.

## AG-01 — Trích dẫn phải mở đúng trang PDF gốc

- Khi hỏi Dự Phòng Xanh về mức trợ cấp và thời gian chờ, Agent nêu đủ chi tiết nhưng dẫn trang 1 của bản **Thông tin cần lưu ý**. Chi tiết thời gian chờ nằm ở trang 2. Điều 1–2 và Điều 3 trong bản điều khoản nằm lần lượt ở **trang PDF 4 và 5**, tương ứng số in 3 và 4.
- Model đã nhận Điều 3 ở trang PDF 5 nhưng chọn đoạn tóm tắt có `pages: [1, 2]`. Core chiếu `location.pages[0]` ra một trang và Web chỉ hiện nhãn. Bản Markdown cũng đặt số mục **1.1** vào giữa câu mô tả quyền lợi ICU, dù mốc trang 4 vẫn đúng.
- **Ca hồi quy đạt** khi nội dung và số mục khớp PDF gốc. Trích dẫn giữ đủ thông tin nếu đoạn trải qua nhiều trang và mở tài liệu đúng phiên bản tại trang chứa căn cứ.

[Điều khoản Dự Phòng Xanh](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/du-phong-xanh/MC-2025-Full-TnC-BW.pdf#page=4) · [Ánh xạ nguồn trong Core](../../apps/core/src/agent/services/agent-run.service.ts) · [Đặc tả mở nguồn trên Web](../ui/customer/plans/chat/03-agent-answers-ui.md)

## AG-02 — Hiển thị trạng thái từng lượt AI

- Sau một lần gửi, Web nhận được câu trả lời thành công qua realtime. Với ca mock đang tra cứu, đang tổng hợp hoặc thất bại, Web không hiện trạng thái AI. Cả năm lượt thật kết thúc thành công với `progress_sequence = 0`.
- Graph có trạng thái tiến độ nội bộ nhưng luồng runtime chưa gọi `persist_progress`. Core có nhánh ghi `PROGRESS` và `FAILED`, nhưng API công khai và sự kiện realtime chưa chuyển trạng thái đó đến Web. Nhãn **Đã gửi** phản ánh việc gửi tin nhắn, độc lập với kết quả lượt AI.
- **Ca hồi quy đạt** khi Web hiện tiến độ, báo lỗi gắn với đúng tin nhắn sau một lần gửi và khôi phục trạng thái sau reload hoặc reconnect. Lượt thành công vẫn hiện câu trả lời qua realtime.

[Chính sách lượt lỗi](../specifications/Agent_Design.md#failed-turn-policy) · [Đặc tả hiển thị câu trả lời](../ui/customer/plans/chat/03-agent-answers-ui.md) · [Xử lý sự kiện Agent trong Core](../../apps/core/src/agent/services/agent-run.service.ts)

## AG-03 — Danh mục đầy đủ theo dữ liệu Core

- Khi được hỏi số lượng và danh sách đầy đủ các sản phẩm đang hoạt động, Agent nêu **5**, thiếu **Xanh Tương Lai** và **Lá Chắn Xanh**. Core trả **7** qua API phân trang.
- Agent gọi `retrieve_public` một lần, nhận 8 đoạn thuộc đúng 5 sản phẩm được nêu và giữ cả 8 trong ngữ cảnh. Agent chưa có công cụ đọc danh mục hoạt động. `list_contracts` đọc hợp đồng của khách, còn RAG xếp hạng đoạn tài liệu.
- **Ca hồi quy đạt** khi số lượng và danh sách khớp danh mục đang hoạt động do Core trả về qua tất cả các trang. Một sản phẩm có nhiều tài liệu hoặc lựa chọn điều khoản vẫn chỉ được tính một lần.

[Danh mục sản phẩm trong Core](../../apps/core/src/products/services/product.service.ts) · [Danh sách công cụ Agent](../../apps/agent/src/life_agent/model.py)

## AG-04 — Đủ nội dung cho câu hỏi nhiều ý

- Câu hỏi về Lá Chắn Xanh yêu cầu giải thích quyền lợi sau khi đã được chi trả giai đoạn sớm, quyền lợi mặc định và tùy chọn, giới hạn chi trả, thời gian chờ và thời gian sống sau chẩn đoán. Agent chỉ nêu tên các nhóm quyền lợi. Ca nhiều ý về Dự Phòng Xanh trả đủ nội dung và có thể dùng làm ca đối chứng.
- Một lần retrieval trả bốn đoạn, cả bốn đều vào ngữ cảnh. Điều 3 ở PDF trang 6 có mốc **90 ngày chờ** và **14 ngày sống sau chẩn đoán** nhưng vắng mặt trong lượt này, dù một lượt khác truy xuất được. Điều 1 ở trang 4–5 đã cung cấp bằng chứng về quyền lợi tiếp tục và giới hạn chi trả nhưng model vẫn bỏ qua. Bước kiểm tra cuối xác minh tham chiếu và hành động, chưa kiểm độ đầy đủ theo từng ý hỏi.
- **Ca hồi quy đạt** khi Agent giải đáp từng ý bằng điều khoản tương ứng, gồm khả năng được xem xét quyền lợi giai đoạn cuối nếu đủ điều kiện riêng, các giới hạn và hai mốc thời gian. Nếu thiếu bằng chứng cho một ý, phản hồi nêu rõ ý nào chưa xác định được.

[Điều khoản Lá Chắn Xanh, trang PDF 4–6](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/la-chan-xanh/Dieu_kien_va_dieu_khoan_san_pham_la_chan_xanh.pdf#page=4) · [Kiểm tra câu trả lời trong graph](../../apps/agent/src/life_agent/graph.py)

## AG-05 — Gắn đúng quyền lợi với từng sản phẩm

- Khi được hỏi so sánh quyền lợi tử vong do tai nạn của Hộ Vệ Xanh với trợ cấp nằm viện của Dự Phòng Xanh, Agent gán mức **0,2% mỗi ngày và ICU gấp đôi** của **Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ** cho **Dự Phòng Xanh**. Điều khoản Dự Phòng Xanh nêu **100% số tiền bảo hiểm/ngày ở khoa thường và 300%/ngày ở ICU**.
- Một truy vấn chung trả sáu đoạn Hộ Vệ Xanh và một đoạn Hành Trình Hạnh Phúc, thiếu Dự Phòng Xanh. Cả bảy đoạn được giữ trong ngữ cảnh. Model dùng đoạn của sản phẩm khác và bước kiểm tra cuối chấp nhận vì mã trích dẫn tồn tại. Checkpoint chỉ có kết quả truy xuất cuối, nên còn chưa rõ đoạn đúng rớt lúc tìm ứng viên hay lúc xếp hạng.
- **Ca hồi quy đạt** khi ca so sánh và ca hỏi riêng từng sản phẩm đều trả đúng quyền lợi, tài liệu, phiên bản và trang. Agent nêu rõ phần chưa xác định nếu thiếu bằng chứng cho một sản phẩm.

- **Kiểm lại ngày 30/11/2026 trên main a075240.** Cùng câu hỏi cho cùng lỗi. Agent dẫn trang 4 của Hành Trình Hạnh Phúc cho mức chi trả của Dự Phòng Xanh. Một ca hồi quy thất bại ở ba khẳng định về mức khoa thường, mức ICU và sản phẩm của nguồn trích dẫn.

[Điều khoản Hộ Vệ Xanh, trang PDF 4](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/ho-ve-xanh/Quy-tac-dieu-kien-va-dieu-khoan-HoVeXanh.pdf#page=4) · [Điều khoản Dự Phòng Xanh, trang PDF 4](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/du-phong-xanh/MC-2025-Full-TnC-BW.pdf#page=4) · [Xếp hạng truy xuất](../../apps/agent/src/life_agent/retrieval.py)

## AG-06 — Giữ nguyên nhân lỗi model và kiểm retry trong lượt

- Các ca mô phỏng 503 và timeout kết thúc lượt sau một request dù phản hồi kế tiếp đã được chuẩn bị để thành công. Các ca phản hồi sai dạng gồm JSON hỏng và JSON hợp lệ dạng mảng. Trường hợp thứ hai gây `AttributeError`.
- Adapter có mã `UNAVAILABLE`, `TIMEOUT`, `BAD_RESPONSE`, nhưng graph gom ngoại lệ thành `MODEL_ERROR` và bỏ mã chẩn đoán. Dữ liệu đã lưu của lượt lỗi lịch sử không đủ để xác định lỗi đến từ Google hay lớp gọi model.
- **Ca hồi quy đạt** khi có mã lỗi và HTTP status đã lọc cho chẩn đoán nội bộ, xử lý được JSON sai kiểu và kiểm hồi phục lỗi tạm thời trong cùng lượt theo chính sách áp dụng. Mỗi request retry được tính vào deadline và ngân sách model. Lượt đã kết thúc `FAILED` vẫn theo chính sách hiện hành.

[Adapter Gemini](../../apps/agent/src/life_agent/model.py) · [Xử lý ngoại lệ trong graph](../../apps/agent/src/life_agent/graph.py) · [Chính sách lượt lỗi](../specifications/Agent_Design.md#failed-turn-policy)

## Bộ kiểm thử đối chiếu

Kết quả dưới đây dùng bộ test của checkout kiểm thử Core–Agent. Các đường dẫn trong bảng chỉ vị trí test trong checkout đó.

| Bộ test | Kết quả tại mốc đối chiếu | Phạm vi |
| --- | --- | --- |
| PDF và câu trả lời Public (`apps/agent/tests/test_public_rag_acceptance.py`) | 2 đạt, 5 lỗi | Đối chiếu PDF gốc và chấm lại bốn phản hồi từ stack thật. Test hỗ trợ replay hoặc chạy qua gateway local bằng tài khoản mẫu. |
| Trạng thái lượt trên Web (`apps/web/tests/browser/agent-turn-feedback.spec.mjs`) | 1 đạt, 2 lỗi | Trình duyệt với API và realtime mô phỏng. Ca thành công là đối chứng. |
| Adapter model và graph (`apps/agent/tests/test_model_adapters.py`) | 14 đạt, 6 lỗi | Lỗi provider được tiêm có kiểm soát. Các ca này không chẩn đoán sự cố lịch sử của provider. |

Các kiểm tra còn thiếu trong bộ test đã chạy gồm mở trang PDF từ trích dẫn trên Web, khôi phục trạng thái sau reload hoặc reconnect, hỏi riêng từng sản phẩm, kiểm HTTP status lưu trong chẩn đoán và kiểm deadline khi retry.

[Hướng dẫn chạy stack local](../operations/getting-started.md#full-docker) · [Đánh giá Public RAG](../../apps/agent/README.md#chạy-với-postgresql-và-gemini) · [Review Public RAG trước đó](public-rag-review-fixes.md)

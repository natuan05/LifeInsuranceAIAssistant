# Theo dõi chất lượng Agent

Mốc đối chiếu **24/11/2026** trên bản tích hợp `6b65a80`, với Gemini 3.5 Flash-Lite, Gemini Embedding 2 và 13 tài liệu Public đã index. Phạm vi gồm chat Customer qua Web → Core → Agent, chất lượng câu trả lời Public và xử lý lỗi model. Năm lượt chat chạy thật. Các ca trạng thái Web và lỗi provider có điều kiện được chạy bằng mock.

| Mã | Vấn đề | Thành phần liên quan | Trạng thái |
| --- | --- | --- | --- |
| AG-01 | Trích dẫn sai trang PDF | Chuyển đổi tài liệu, Agent, Core, Web | Đạt ca PDF gốc, mở nguồn và trích dẫn qua gateway ngày 01/12/2026. |
| AG-02 | Thiếu trạng thái đang xử lý và thất bại | Agent, Core, Web | Đạt kiểm thử tiến độ, trạng thái từng tin và nhận kết quả qua gateway. |
| AG-03 | Danh mục thiếu sản phẩm | Agent, Core | Đạt đối chiếu 7 sản phẩm hoạt động qua gateway. |
| AG-04 | Trả lời thiếu các ý có thể kiểm chứng | Retrieval, Agent | Đạt hai ca nhiều ý qua gateway và ca mô phỏng thiếu căn cứ. |
| AG-05 | Gán nhầm quyền lợi giữa sản phẩm | Retrieval, Agent | Đạt ca so sánh, hai ca hỏi riêng và hồi quy mô phỏng thiếu nguồn ngày 01/12/2026. |
| AG-06 | Mất nguyên nhân lỗi model và thiếu retry trong lượt | Adapter Gemini, Agent | Đạt mô phỏng lỗi provider và kiểm hồi phục trên PostgreSQL cô lập. |

Ở mốc đối chiếu, cả sáu lỗi còn mở. Khi kiểm lại, ghi phiên bản và kết quả vào cột trạng thái.

## AG-01 — Trích dẫn phải mở đúng trang PDF gốc

- Khi hỏi Dự Phòng Xanh về mức trợ cấp và thời gian chờ, Agent nêu đủ chi tiết nhưng dẫn trang 1 của bản **Thông tin cần lưu ý**. Chi tiết thời gian chờ nằm ở trang 2. Điều 1–2 và Điều 3 trong bản điều khoản nằm lần lượt ở **trang PDF 4 và 5**, tương ứng số in 3 và 4.
- Model đã nhận Điều 3 ở trang PDF 5 nhưng chọn đoạn tóm tắt có `pages: [1, 2]`. Core chiếu `location.pages[0]` ra một trang và Web chỉ hiện nhãn. Bản Markdown cũng đặt số mục **1.1** vào giữa câu mô tả quyền lợi ICU, dù mốc trang 4 vẫn đúng.
- **Ca hồi quy đạt** khi nội dung và số mục khớp PDF gốc. Trích dẫn giữ đủ thông tin nếu đoạn trải qua nhiều trang và mở tài liệu đúng phiên bản tại trang chứa căn cứ.
- **Kiểm ngày 01/12/2026 trên `4812854` cùng thay đổi local.** Đối chiếu PDF gốc đạt 3/3 sau khi sửa vị trí mục 1.1. HTTP qua gateway tải đúng SHA-256 của bản gốc đã nhập. Gemini dẫn đúng tài liệu điều khoản và trang vật lý 5 khi được hỏi riêng về thời gian chờ. Chromium đạt 3/3 ca chọn trang, giữ số nguồn gốc và xử lý nguồn không cấp được quyền xem, gồm đối chứng Copilot với PDF dựng lại.

[Điều khoản Dự Phòng Xanh](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/du-phong-xanh/MC-2025-Full-TnC-BW.pdf#page=4) · [Ánh xạ nguồn trong Core](../../apps/core/src/agent/services/agent-run.service.ts) · [Đặc tả mở nguồn trên Web](../ui/customer/plans/chat/03-agent-answers-ui.md)

## AG-02 — Hiển thị trạng thái từng lượt AI

- Sau một lần gửi, Web nhận được câu trả lời thành công qua realtime. Với ca mock đang tra cứu, đang tổng hợp hoặc thất bại, Web không hiện trạng thái AI. Cả năm lượt thật kết thúc thành công với `progress_sequence = 0`.
- Graph có trạng thái tiến độ nội bộ nhưng luồng runtime chưa gọi `persist_progress`. Core có nhánh ghi `PROGRESS` và `FAILED`, nhưng API công khai và sự kiện realtime chưa chuyển trạng thái đó đến Web. Nhãn **Đã gửi** phản ánh việc gửi tin nhắn, độc lập với kết quả lượt AI.
- **Ca hồi quy đạt** khi Web hiện tiến độ, báo lỗi gắn với đúng tin nhắn sau một lần gửi và khôi phục trạng thái sau reload hoặc reconnect. Lượt thành công vẫn hiện câu trả lời qua realtime.
- **Kiểm ngày 01/12/2026 trên `4812854` cùng thay đổi local.** PostgreSQL cô lập kiểm việc ghi tiến độ theo thứ tự, tranh chấp với kết quả cuối và khôi phục attempt. Core chỉ phát cập nhật cho chủ hội thoại. Chromium kiểm tra cứu, tổng hợp, hai lượt chồng nhau, lỗi sau reconnect/reload và giữ trạng thái khi ACK đến muộn. Ở lượt danh mục qua gateway, Core nhận đủ `PREPARING`, `LOOKING_UP`, `COMPOSING` rồi `RESULT` theo thứ tự.

[Chính sách lượt lỗi](../specifications/Agent_Design.md#failed-turn-policy) · [Đặc tả hiển thị câu trả lời](../ui/customer/plans/chat/03-agent-answers-ui.md) · [Xử lý sự kiện Agent trong Core](../../apps/core/src/agent/services/agent-run.service.ts)

## AG-03 — Danh mục đầy đủ theo dữ liệu Core

- Khi được hỏi số lượng và danh sách đầy đủ các sản phẩm đang hoạt động, Agent nêu **5**, thiếu **Xanh Tương Lai** và **Lá Chắn Xanh**. Core trả **7** qua API phân trang.
- Agent gọi `retrieve_public` một lần, nhận 8 đoạn thuộc đúng 5 sản phẩm được nêu và giữ cả 8 trong ngữ cảnh. Agent chưa có công cụ đọc danh mục hoạt động. `list_contracts` đọc hợp đồng của khách, còn RAG xếp hạng đoạn tài liệu.
- **Ca hồi quy đạt** khi số lượng và danh sách khớp danh mục đang hoạt động do Core trả về qua tất cả các trang. Một sản phẩm có nhiều tài liệu hoặc lựa chọn điều khoản vẫn chỉ được tính một lần.
- **Kiểm ngày 01/12/2026 trên `4812854` cùng thay đổi local.** Tái hiện danh sách thiếu qua gateway trước khi sửa. Kiểm thử API đối chiếu scope attempt, bộ lọc hoạt động, thứ tự và giới hạn danh sách. Lượt qua gateway sau sửa trả đúng tổng và đủ 7 tên, đối chiếu bằng API Core phân trang hai sản phẩm mỗi trang.

[Danh mục sản phẩm trong Core](../../apps/core/src/products/services/product.service.ts) · [Danh sách công cụ Agent](../../apps/agent/src/life_agent/model.py)

## AG-04 — Đủ nội dung cho câu hỏi nhiều ý

- Câu hỏi về Lá Chắn Xanh yêu cầu giải thích quyền lợi sau khi đã được chi trả giai đoạn sớm, quyền lợi mặc định và tùy chọn, giới hạn chi trả, thời gian chờ và thời gian sống sau chẩn đoán. Agent chỉ nêu tên các nhóm quyền lợi. Ca nhiều ý về Dự Phòng Xanh trả đủ nội dung và có thể dùng làm ca đối chứng.
- Một lần retrieval trả bốn đoạn, cả bốn đều vào ngữ cảnh. Điều 3 ở PDF trang 6 có mốc **90 ngày chờ** và **14 ngày sống sau chẩn đoán** nhưng vắng mặt trong lượt này, dù một lượt khác truy xuất được. Điều 1 ở trang 4–5 đã cung cấp bằng chứng về quyền lợi tiếp tục và giới hạn chi trả nhưng model vẫn bỏ qua. Bước kiểm tra cuối xác minh tham chiếu và hành động, chưa kiểm độ đầy đủ theo từng ý hỏi.
- **Ca hồi quy đạt** khi Agent giải đáp từng ý bằng điều khoản tương ứng, gồm khả năng được xem xét quyền lợi giai đoạn cuối nếu đủ điều kiện riêng, các giới hạn và hai mốc thời gian. Nếu thiếu bằng chứng cho một ý, phản hồi nêu rõ ý nào chưa xác định được.
- **Kiểm ngày 01/12/2026 trên `4812854` cùng thay đổi local.** Hai câu gốc Dự Phòng Xanh và Lá Chắn Xanh đạt với Gemini thật, gồm đầy đủ mức, giới hạn, điều kiện thời gian và trang nguồn. Agent tra riêng quyền lợi, điều kiện thời gian và giới hạn tùy chọn nếu được hỏi. Lượt Dự Phòng Xanh dùng 2 truy xuất, 2 lần gọi model và 12.845 token, lưu kết quả sau 5,5 giây tính từ khi Agent nhận lượt. Lượt Lá Chắn Xanh dùng 3 truy xuất, 2 lần gọi model và 20.316 token, lưu kết quả sau 7,8 giây. Ca thiếu căn cứ kiểm bằng tool mô phỏng.

[Điều khoản Lá Chắn Xanh, trang PDF 4–6](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/la-chan-xanh/Dieu_kien_va_dieu_khoan_san_pham_la_chan_xanh.pdf#page=4) · [Kiểm tra câu trả lời trong graph](../../apps/agent/src/life_agent/graph.py)

## AG-05 — Gắn đúng quyền lợi với từng sản phẩm

- Khi được hỏi so sánh quyền lợi tử vong do tai nạn của Hộ Vệ Xanh với trợ cấp nằm viện của Dự Phòng Xanh, Agent gán mức **0,2% mỗi ngày và ICU gấp đôi** của **Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ** cho **Dự Phòng Xanh**. Điều khoản Dự Phòng Xanh nêu **100% số tiền bảo hiểm/ngày ở khoa thường và 300%/ngày ở ICU**.
- Một truy vấn chung trả sáu đoạn Hộ Vệ Xanh và một đoạn Hành Trình Hạnh Phúc, thiếu Dự Phòng Xanh. Cả bảy đoạn được giữ trong ngữ cảnh. Model dùng đoạn của sản phẩm khác và bước kiểm tra cuối chấp nhận vì mã trích dẫn tồn tại. Checkpoint chỉ có kết quả truy xuất cuối, nên còn chưa rõ đoạn đúng rớt lúc tìm ứng viên hay lúc xếp hạng.
- **Ca hồi quy đạt** khi ca so sánh và ca hỏi riêng từng sản phẩm đều trả đúng quyền lợi, tài liệu, phiên bản và trang. Agent nêu rõ phần chưa xác định nếu thiếu bằng chứng cho một sản phẩm.

- **Kiểm lại ngày 30/11/2026 trên main a075240.** Cùng câu hỏi cho cùng lỗi. Agent dẫn trang 4 của Hành Trình Hạnh Phúc cho mức chi trả của Dự Phòng Xanh. Một ca hồi quy thất bại ở ba khẳng định về mức khoa thường, mức ICU và sản phẩm của nguồn trích dẫn.
- **Kiểm ngày 01/12/2026 trên `4812854` cùng thay đổi local.** Trên bản bàn giao, đoạn điều khoản Dự Phòng Xanh ở hạng 7 của vector và hạng 19 sau hợp nhất, rồi bị loại khi dựng bằng chứng. Bản sửa tìm riêng trong từng nhóm sản phẩm thuộc phạm vi Core cấp và dùng chung một embedding. Agent kiểm nguồn theo từng phần, giữ trọn đoạn điều khoản xác minh được cho câu hỏi tập trung vào mức chi trả. Gemini thật qua gateway đạt ca so sánh và hai ca hỏi riêng, gồm đúng tài liệu, phiên bản và trang 4. Ca thiếu nguồn, tráo nguồn và chọn phiên bản ngoài phạm vi được kiểm bằng mô phỏng và SQL cô lập. Lượt so sánh trên bản tổng duyệt dùng 1 truy xuất và 2 lần gọi model với 11.624 token. Agent lưu kết quả sau 5 giây tính từ khi nhận lượt.

[Điều khoản Hộ Vệ Xanh, trang PDF 4](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/ho-ve-xanh/Quy-tac-dieu-kien-va-dieu-khoan-HoVeXanh.pdf#page=4) · [Điều khoản Dự Phòng Xanh, trang PDF 4](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/du-phong-xanh/MC-2025-Full-TnC-BW.pdf#page=4) · [Xếp hạng truy xuất](../../apps/agent/src/life_agent/retrieval.py)

## AG-06 — Giữ nguyên nhân lỗi model và kiểm retry trong lượt

- Các ca mô phỏng 503 và timeout kết thúc lượt sau một request dù phản hồi kế tiếp đã được chuẩn bị để thành công. Các ca phản hồi sai dạng gồm JSON hỏng và JSON hợp lệ dạng mảng. Trường hợp thứ hai gây `AttributeError`.
- Adapter có mã `UNAVAILABLE`, `TIMEOUT`, `BAD_RESPONSE`, nhưng graph gom ngoại lệ thành `MODEL_ERROR` và bỏ mã chẩn đoán. Dữ liệu đã lưu của lượt lỗi lịch sử không đủ để xác định lỗi đến từ Google hay lớp gọi model.
- **Ca hồi quy đạt** khi có mã lỗi và HTTP status đã lọc cho chẩn đoán nội bộ, xử lý được JSON sai kiểu và kiểm hồi phục lỗi tạm thời trong cùng lượt theo chính sách áp dụng. Mỗi request retry được tính vào deadline và ngân sách model. Lượt đã kết thúc `FAILED` vẫn theo chính sách hiện hành.
- **Kiểm ngày 01/12/2026 trên `4812854` cùng thay đổi local.** Mô phỏng 429, 503, timeout, JSON hỏng, JSON dạng mảng, cạn ngân sách và khôi phục sau khi đã gửi request. PostgreSQL cô lập xác nhận checkpoint giữ mã `UNAVAILABLE` và HTTP 503, ledger tính hai lần gọi khi retry thành công, kết quả gửi Core dùng mã kỹ thuật chung khi lượt lỗi. Các ca này kiểm adapter và lưu trạng thái, còn nguyên nhân của lỗi lịch sử chưa xác định.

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

## Tổng duyệt ngày 01/12/2026

Bản tích hợp dùng `4812854` cùng thay đổi trong working tree. Image Core `63d8d4d13797`, Web `ec2d672c7cc3` và Agent `e81a374f5a1e` phục vụ qua cùng gateway Docker.

- **Gateway 8/8.** Gồm danh mục 7 sản phẩm, hai câu nhiều ý, ca so sánh và hai ca hỏi riêng về mức chi trả, byte PDF gốc và thời gian chờ tại trang 5. Lượt danh mục và lượt so sánh có ba mốc tiến độ cùng kết quả được Core nhận theo thứ tự.
- **Hồi quy có kiểm soát.** Core đạt 50 ca, đối chiếu PDF gốc đạt 3 ca, Chromium đạt 7 ca đích cho mở nguồn và trạng thái từng tin. Suite Agent cuối đạt 269 ca, 3 lượt kiểm con và bỏ qua 59 ca cần cấu hình riêng. Lượt có PostgreSQL cô lập đạt 306 ca, gồm kiểm chẩn đoán và ngân sách retry bằng lỗi provider mô phỏng.
- **Phạm vi kiểm rộng.** Chromium mở rộng đạt 51/68. Có 16 ca lỗi tái hiện trên checkout sạch `4812854`. Ca nhận bàn giao Staff còn lại có thể đọc số request trước lúc reconcile hoàn tất trên cả hai bản. Sáu ca đọc bù Customer đạt sau khi chỉnh dữ liệu quyền trong fixture kiểm thử tạm.

## Tổng duyệt Demo 2.0 trên Cloud (02/12/2026)

Kiểm chứng trên bản triển khai tách 2 EC2 + AWS RDS (`pgvector`) + AWS S3 + Nginx HTTPS (`feat/cloud-aws` qua `b44f206`):

| Hạng mục | Kết quả đo / kiểm chứng |
| --- | --- |
| Customer Support AI (RDS) | `30 COMPLETED` (`avg 5,12s`, `p95 7,35s`, `56` model calls, `251.515` tokens); `3 FAILED` trước khi vá `model.py` (`avg 4,55s`, `8.695` tokens) |
| Staff Copilot (RDS) | `4 COMPLETED` (`avg 4,19s`, `p95 5,25s`, `6` model calls, `13.943` tokens); `1 FAILED` thoáng qua (`5,25s`, `5.460` tokens), thử lại đạt |
| Public & Private RAG | 13 tài liệu Public (1.165 chunks) và `DEMO-HTHP-0001` (65 trang, 267 chunks) trả lời đúng trang nguồn (trang 44) kèm citation |
| S3 Private PDF & Isolation | `CUS-000001` tải PDF `DEMO-HTHP-0001` qua presigned URL (`1.133.829` bytes, khớp SHA-256); `CUS-000002` và `STF-000002` đọc tài nguyên ngoài quyền đều bị chặn `404` |
| Tải HTTPS gateway (`50x10`) | `50/50` thành công (`0` lỗi), `avg = 740,7 ms`, `p95 = 926,2 ms` |
| Load test API nghiệp vụ (`10 / 25 / 50` luồng) | `W=10 N=50`: `50/50` (`0%` lỗi, `14,7 req/s`, `p95 = 749,5 ms`); `W=25 N=100`: `100/100` (`28,4 req/s`, `p95 = 1.191,7 ms`); `W=50 N=150`: `150/150` (`61,1 req/s`, `p95 = 908,5 ms`) |
| Tiếp quản & Chống trùng Ticket | Staff tiếp quản ngay lúc AI đang xử lý (`22:52`→`22:53`), AI không ghi đè sau takeover; gửi lặp Ticket cùng `clientRequestId` trả `replayed: true` (cùng ID), đổi nội dung cùng key trả `409` |
| Nghiệm thu NFR-001 → NFR-008 | Đạt đủ 8/8 nhóm NFR (`NFR-001/002` chặn `404` chéo quyền; `NFR-003` RAG + citation mở PDF; `NFR-004` API `p95 ≤ 1,19s`; `NFR-005` idempotency; `NFR-006` Redis `outbox-worker` + WebSocket; `NFR-007` S3 SHA-256; `NFR-008` CloudWatch + RDS snapshot) |

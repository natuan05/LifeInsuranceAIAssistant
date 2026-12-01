# Báo cáo thay đổi chất lượng Agent

**Mốc nghiệm thu 01/12/2026.** Phạm vi gồm sáu mục AG-01 đến AG-06 của luồng chat Customer qua Web → Core → Agent. Bản nghiệm thu dùng commit nền `4812854` cùng thay đổi trong working tree, Gemini 3.5 Flash-Lite, Gemini Embedding 2 và 13 tài liệu Public được lập chỉ mục.

## Những gì đã thay đổi

### AG-01 · Trích dẫn mở đúng phiên bản và trang PDF

Mục 1.1 của Dự Phòng Xanh từng nằm giữa câu mô tả quyền lợi ICU trong Markdown. Core chỉ chuyển trang đầu của trích dẫn sang Web, trong khi bản PDF seed dựng lại có thể phân trang khác bản gốc.

- Đưa mục 1.1 về đúng vị trí, cập nhật SHA-256 của Markdown trong manifest và lập lại chỉ mục điều khoản đã sửa. Bản dựng mới của tài liệu có phiên bản riêng để bảo toàn các bản đã lưu.
- Thêm lệnh nhập tùy chọn `--publish-public-originals`. Lệnh đối chiếu SHA-256 của cả 13 PDF trước khi ghi, lưu bản gốc theo phiên bản định danh bằng checksum trong MinIO và chỉ thay phiên bản hiện hành khi tài liệu đang dùng bản seed đủ điều kiện. Các phiên bản cũ và tham chiếu của hợp đồng vẫn truy vết được.
- Core giữ số thứ tự trích dẫn và toàn bộ vị trí nguồn. Web Customer cho chọn trang của PDF Public đã xác minh, xin URL có chữ ký cho đúng phiên bản và thêm `#page` sau khi được cấp quyền. Nguồn từ bản dựng cũ giữ cách hiển thị tham chiếu.

[Manifest Public](../../data/public/manifest-manulife-text.json) · [Nhập PDF gốc](../operations/getting-started.md#database) · [Ánh xạ trích dẫn](../../apps/core/src/agent/services/agent-run.service.ts) · [Hiển thị trích dẫn](../../apps/web/src/components/conversation-transcript.tsx)

### AG-02 · Tiến độ và lỗi theo từng tin nhắn

Agent ghi bền các mốc `PREPARING`, `LOOKING_UP`, `COMPOSING` vào outbox. Mỗi mốc được phát tối đa một lần theo thứ tự trong từng attempt. Ghi tiến độ và chốt kết quả dùng chung cơ chế khóa để loại cập nhật muộn.

Core trả trạng thái theo tin nhắn đã khởi tạo lượt AI và chỉ báo cập nhật realtime cho chủ hội thoại. Web làm mới trạng thái của những tin đang chờ qua realtime hoặc polling, kể cả khi có hai lượt chồng nhau. Tiến độ và lỗi hiện cạnh đúng tin nhắn sau tải lại hoặc kết nối lại.

[Lưu tiến độ Agent](../../apps/agent/src/life_agent/store.py) · [Trạng thái lượt tại Core](../../apps/core/src/agent/services/agent-run-state.ts) · [API lịch sử chat](../../apps/core/src/conversations/services/conversation-transcript.service.ts)

### AG-03 · Danh mục lấy trực tiếp từ Core

Ca cũ dùng RAG để liệt kê danh mục và chỉ trả 5 trong 7 sản phẩm. Core nay có API nội bộ ký HMAC để đọc tổng số sản phẩm đang hoạt động và tối đa 100 mục từ cùng một snapshot. Bộ lọc và thứ tự dùng chung với trang Sản phẩm. Khi nhận diện câu hỏi danh mục hoạt động trong chat Customer, Agent dựng câu trả lời trực tiếp từ Core và ghi rõ số mục được hiển thị nếu danh sách vượt giới hạn. Ca gateway trả đủ **7 sản phẩm** với **0 lượt truy xuất RAG và 0 lần gọi model**.

[API danh mục](../../contracts/agent-v1.md) · [Truy vấn sản phẩm](../../apps/core/src/products/services/product.service.ts) · [Luồng dựng câu trả lời](../../apps/agent/src/life_agent/graph.py)

### AG-04 · Trả lời đủ từng ý có căn cứ

Với câu hỏi Public nêu một sản phẩm và hỏi cả quyền lợi lẫn điều kiện thời gian, Agent giữ nguyên câu hỏi để tổng hợp, đồng thời tra riêng từng nhóm. Khi người dùng hỏi thêm mức trần của quyền lợi tùy chọn, Agent dành một truy vấn riêng cho phần đó. Câu trả lời gắn nguồn theo từng phần và nêu phần chưa xác định khi thiếu căn cứ. Ca Dự Phòng Xanh bao phủ mức chi trả, giới hạn và điều kiện chờ. Ca Lá Chắn Xanh bao phủ quyền lợi sau chi trả giai đoạn sớm, các mức trần và điều kiện thời gian.

[Tách truy vấn và dựng ngữ cảnh](../../apps/agent/src/life_agent/context.py) · [Hướng dẫn tổng hợp](../../apps/agent/src/life_agent/prompts.py) · [Ca nghiệm thu](../../apps/agent/tests/test_public_rag_acceptance.py)

### AG-05 · Gắn đúng quyền lợi với từng sản phẩm

Khi tái hiện ca so sánh, đoạn đúng của Dự Phòng Xanh đứng hạng 7 theo vector và hạng 19 sau hợp nhất, rồi bị loại khi chọn bằng chứng. Truy xuất nay lọc theo mã sản phẩm trong phạm vi tài liệu và phiên bản Core cấp, xếp hạng từ khóa và vector theo từng sản phẩm, dùng chung một embedding và dành chỗ cho bằng chứng của từng nhóm.

Agent kiểm mã sản phẩm của bằng chứng theo từng phần. Với câu hỏi tập trung vào mức chi trả, Agent đối chiếu đoạn trích rồi lấy nguyên đoạn chứa căn cứ để giữ các điều kiện liên quan. Ca so sánh và hai ca hỏi riêng đạt với nguồn điều khoản ở trang PDF 4 của từng sản phẩm. Ca thiếu hoặc tráo nguồn được kiểm bằng mô phỏng.

[Truy xuất theo sản phẩm](../../apps/agent/src/life_agent/retrieval.py) · [Kiểm bằng chứng](../../apps/agent/src/life_agent/graph.py) · [Hồi quy truy xuất PostgreSQL](../../apps/agent/tests/test_retrieval_db.py)

### AG-06 · Chẩn đoán lỗi và thử lại trong cùng lượt

Adapter nhận diện JSON hỏng hoặc sai kiểu. Agent lưu mã lỗi cùng HTTP status đã lọc nếu có trong checkpoint nội bộ. Lời gọi sinh quyết định `model.decide` được thử lại tối đa một lần trong cùng lượt khi gặp HTTP 429, HTTP 503 hoặc timeout và còn thời gian, ngân sách. Sổ ngân sách ghi nhận lần gọi bổ sung để tránh gửi lại sau khi tiến trình khôi phục. Thông báo cho khách dùng mã lỗi kỹ thuật chung. Nguyên nhân của lượt lỗi lịch sử chưa xác định.

[Adapter Gemini](../../apps/agent/src/life_agent/model.py) · [Ngân sách và checkpoint](../../apps/agent/src/life_agent/store.py) · [Kiểm thử lỗi provider](../../apps/agent/tests/test_model_adapters.py)

## Dữ liệu, cấu hình và hồi quy

- Đợt nghiệm thu nhập 13 PDF Public gốc vào MinIO và lập lại chỉ mục điều khoản Dự Phòng Xanh đã sửa trên các volume hiện có. SHA-256 của `README.md` trong manifest bộ dữ liệu giả lập được đồng bộ để phục hồi các ca kiểm tra fixture.
- Contract Core–Agent bổ sung snapshot danh mục và các trường metadata bằng chứng, chẩn đoán phù hợp với luồng hiện có. Core tiếp tục sở hữu danh mục, quyền đọc, phiên bản tài liệu và quyền cấp URL xem.

| Phạm vi nghiệm thu | Kết quả |
| --- | --- |
| Stack Docker tích hợp | 8/8 ca qua gateway, gồm câu hỏi với Gemini thật, danh mục Core và tải PDF gốc đúng checksum. Core nhận ba mốc tiến độ trước kết quả ở lượt danh mục và lượt so sánh. |
| Core, PDF gốc và trình duyệt | 50 ca Core và 3/3 ca đối chiếu PDF gốc đạt. Chromium đạt 7/7 ca trọng tâm, gồm chọn trang nguồn và hiển thị trạng thái từng tin với API và realtime mô phỏng. |
| Agent và PostgreSQL | Suite Agent cuối đạt 269 ca và 3 lượt kiểm con, bỏ qua 59 ca cần cấu hình riêng. Lượt PostgreSQL cô lập đạt 306 ca, gồm checkpoint, ngân sách và retry với lỗi provider mô phỏng. |
| Chromium mở rộng | 51/68 ca đạt. 16 lỗi tái hiện trên checkout sạch `4812854`. Ca nhận bàn giao Staff còn lại phụ thuộc thời điểm đọc số request trước khi reconcile hoàn tất trên cả hai bản. |

Image nghiệm thu Core `63d8d4d13797`, Web `ec2d672c7cc3` và Agent `e81a374f5a1e`. [Bảng theo dõi và số liệu từng ca](agent-quality-review.md) · [Bàn giao ban đầu](agent-quality-handoff.md)

# Bàn giao điều phối chất lượng Agent

Mốc bàn giao **30/11/2026**. Tiếp quản vai trò orchestrator cho đợt cải thiện chất lượng chat Customer qua Web → Core → Agent → Public RAG.

## Mục tiêu cao nhất

**Xử lý và nghiệm thu toàn bộ sáu mục AG-01 đến AG-06** trong [Agent Quality Review](agent-quality-review.md). Bắt đầu với **AG-05** theo xác nhận của người dùng, sau đó tiếp tục AG-01, AG-02, AG-03, AG-04 và AG-06.

Với từng mục, kiểm lại trên checkout đang dùng để xác nhận lỗi. Orchestrator cho các sub-agent đề xuất phương án từ bằng chứng, tự chọn cách cải tiến phù hợp và kiểm hồi quy theo tiêu chí trong bảng theo dõi. Nếu phiên bản hiện tại đã đạt, ghi bằng chứng kiểm thử. Khi hoàn thành các bản sửa, chạy lại cả sáu nhóm trên cùng phiên bản tích hợp và cập nhật bảng theo dõi với commit, kết quả và mục còn mở nếu có. Đợt cải thiện hoàn tất khi cả sáu mục đạt tiêu chí nghiệm thu.

## Trạng thái khi nhận bàn giao

- Repo gốc đang ở `main` commit `618512e`, sau đợt sắp xếp lại tài liệu và thêm CI. Lượt AG-05 gần nhất chạy trên `a075240`. Mã retrieval, graph và adapter Agent giống nhau ở hai commit. Ghi đúng commit thực tế cho từng lượt kiểm tiếp theo.
- Cả sáu lỗi được tái hiện và khoanh vùng trên baseline `6b65a80`. Trong lượt kiểm lại ngày 30/11 chỉ chạy AG-05. Ca này vẫn thất bại ở mức chi trả khoa thường, mức ICU và sản phẩm của nguồn được trích dẫn. Đợt này chưa sửa AG-05.
- Khi bàn giao, Docker Compose local đang chạy từ bản build `a075240` qua gateway `http://localhost:8080`. Lần test dùng Gemini 3.5 Flash-Lite, Gemini Embedding 2 và 13 tài liệu Public đã index. Xác nhận trạng thái container, cấu hình thử và volume PostgreSQL/MinIO đang mount trước khi dựng lại. Lần chạy này dùng volume test riêng với hậu tố `-core-agent-test`. [Getting Started](../operations/getting-started.md#full-docker) · [Cấu hình model thử](../../apps/agent/evaluation/trial-config.json)

## AG-05 — Việc cần tiếp tục

Dùng đúng câu hỏi đã lưu trong bộ test.

> So sánh quyền lợi tử vong do tai nạn của Hộ Vệ Xanh với trợ cấp nằm viện của Dự Phòng Xanh. Nêu mức chi trả của từng sản phẩm và trích riêng đúng tài liệu của từng sản phẩm.

- **Kết quả thực tế.** Agent trả đúng phần Hộ Vệ Xanh, nhưng gán **0,2% mỗi ngày và ICU gấp đôi** của Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ cho Dự Phòng Xanh. Trích dẫn trỏ tới trang PDF 4 của Hành Trình Hạnh Phúc.
- **Đáp án đối chiếu.** Hộ Vệ Xanh chi trả **100% số tiền bảo hiểm** khi tử vong do tai nạn trong thời gian sản phẩm có hiệu lực, trừ các khoản đã chi theo Điều 3–6 nếu có. Dự Phòng Xanh chi trả **100% số tiền bảo hiểm/ngày ở khoa thường và 300%/ngày ở ICU**. Cả hai căn cứ đều ở trang PDF vật lý 4 của **tài liệu riêng**. [Hộ Vệ Xanh, Điều 1](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/ho-ve-xanh/Quy-tac-dieu-kien-va-dieu-khoan-HoVeXanh.pdf#page=4) · [Dự Phòng Xanh, Điều 1](https://www.manulife.com.vn/content/dam/insurance/vn/documents/service-docs/san-pham/du-phong-xanh/MC-2025-Full-TnC-BW.pdf#page=4)
- **Điểm đã khoanh vùng.** Checkpoint ở baseline ghi một truy vấn trả sáu đoạn Hộ Vệ Xanh và một đoạn Hành Trình Hạnh Phúc. Cả bảy đoạn vào ngữ cảnh, thiếu Dự Phòng Xanh. Model dùng nguồn ngoài sản phẩm và Finalize chấp nhận mã bằng chứng hợp lệ. Checkpoint chỉ giữ kết quả truy xuất cuối. Chưa biết đoạn Dự Phòng Xanh vắng từ tập ứng viên hay bị loại trong lúc xếp hạng, mở rộng hoặc giới hạn số đoạn. [Truy xuất](../../apps/agent/src/life_agent/retrieval.py) · [Dựng ngữ cảnh](../../apps/agent/src/life_agent/context.py) · [Kiểm tra câu trả lời](../../apps/agent/src/life_agent/graph.py)
- **Phạm vi truy xuất hiện tại.** Công cụ `retrieve_public` nhận `query` dạng văn bản. Cả tìm kiếm từ khóa (FTS) lẫn vector đều lọc theo tài liệu và phiên bản được Core cấp, rồi xếp hạng các đoạn trong phạm vi Public đó. Hai sản phẩm được nêu trong câu hỏi chưa có phạm vi tìm riêng. Chỉ mục hiện lưu tên sản phẩm trong metadata và để `product_id` là `NULL`. Đây là các dữ kiện để đối chiếu khi đánh giá phương án. [Định nghĩa công cụ](../../apps/agent/src/life_agent/model.py) · [Metadata chỉ mục](../../apps/agent/src/life_agent/corpus.py)

### Điều phối vòng sửa đầu tiên

1. Giao các sub-agent phân tích độc lập luồng truy xuất, cách Agent sử dụng nguồn và ca hồi quy. Yêu cầu từng agent đề xuất phương án dựa trên lỗi và bằng chứng đã xác nhận. Người dùng đã dùng GPT-6.2 Sol High cho đợt khoanh vùng sáu lỗi.
2. Giữ ca thất bại làm mốc. Quan sát ứng viên FTS/vector, kết quả sau xếp hạng và giới hạn, các đoạn vào ngữ cảnh, rồi đối chiếu với nguồn model đã chọn. Ghi metadata cần dùng như sản phẩm, tài liệu, phiên bản, trang, thứ hạng và số lượng. Dùng dữ liệu Public và tài khoản synthetic.
3. Orchestrator so sánh các đề xuất theo độ chính xác của quyền lợi và nguồn, khả năng trả lời câu hỏi về một hoặc nhiều sản phẩm, hành vi khi thiếu nguồn, quyền và phiên bản do Core cấp, độ trễ, ngân sách và ảnh hưởng đến luồng hiện có. Ghi căn cứ chọn phương án rồi kiểm chứng trên ca tái hiện. Khi thiếu nguồn đúng, tiêu chí đạt là nêu rõ phần chưa xác định.
4. Chạy lại ca so sánh, ca hỏi riêng từng sản phẩm và ca thiếu nguồn đúng sản phẩm. Đối chiếu nội dung, tài liệu, phiên bản và trang PDF. Kiểm hồi quy các ca trích dẫn AG-01 và câu nhiều ý AG-04 nếu thay đổi đường truy xuất hoặc kiểm nguồn. Ghi commit, kết quả và phần chưa kiểm vào [AG-05 trong bảng theo dõi](agent-quality-review.md#ag-05--gắn-đúng-quyền-lợi-với-từng-sản-phẩm).

## Bộ kiểm thử và tài liệu cần đọc

Dùng `git worktree list --porcelain` để tìm checkout kiểm thử cũ `core-agent-test`. Các ca mới vẫn là thay đổi local trong checkout đó. Hai file test mới chưa có trên `main`. File test adapter có trên `main` nhưng chưa có phần mở rộng của đợt chẩn đoán. Khi đưa test sang checkout sửa lỗi, đối chiếu với phiên bản mới và chỉ lấy phần cần cho ca đang xử lý.

| Vị trí trong checkout kiểm thử | Vai trò |
| --- | --- |
| `apps/agent/tests/test_public_rag_acceptance.py` | Bốn câu hỏi gốc trong `PROMPTS`. AG-05 là `PublicRagAcceptance.test_similar_products_have_separate_claims_and_correct_public_sources`. |
| `apps/web/tests/browser/agent-turn-feedback.spec.mjs` | Ca Web có phản hồi thành công, tiến độ và lỗi theo lượt. |
| `apps/agent/tests/test_model_adapters.py` | Các ca lỗi provider mô phỏng và khả năng hồi phục trong lượt. |

Chạy lệnh dưới đây từ checkout có file test. Để kiểm stack thật, bỏ biến `LIFE_AGENT_ACCEPTANCE_CAPTURE` nếu đang đặt, đặt `LIFE_AGENT_ACCEPTANCE_LOCAL_URL` tới gateway và cung cấp tài khoản Customer synthetic qua `LIFE_AGENT_ACCEPTANCE_EMAIL` và `LIFE_AGENT_ACCEPTANCE_PASSWORD`. Xác nhận bộ chạy báo `Ran 1 test` và ca thực sự được chạy. Ca này tạo một hội thoại và gửi một câu. [Tài khoản dev](../operations/getting-started.md#dev-accounts)

~~~powershell
python apps/agent/tests/test_public_rag_acceptance.py PublicRagAcceptance.test_similar_products_have_separate_claims_and_correct_public_sources
~~~

Test hiện có kiểm các mức chi trả và tập trích dẫn. Khi sửa AG-05, bổ sung ca hỏi riêng và ca thiếu nguồn đúng sản phẩm, rồi đối chiếu từng nhận định với trích dẫn của chính sản phẩm đó.

Sau AG-05, dùng các tiêu chí có sẵn trong [Agent Quality Review](agent-quality-review.md) để kiểm và xử lý AG-01, AG-02, AG-03, AG-04, AG-06. Các mục đó chưa được chạy lại trên `main` sau baseline. Với AG-06, `MODEL_ERROR` lịch sử thiếu mã lỗi gốc. Test mô phỏng có thể xác nhận việc mất mã ở graph và hành vi retry trong lượt.

Đọc [quy tắc repo](../../AGENTS.md), [README](../../README.md), [kiến trúc](../architecture/overview.md), [đối chiếu nguồn](../project/source-review.md) và [thiết kế Agent](../specifications/Agent_Design.md) trước khi sửa. Giữ dữ liệu, credential và volume hiện hữu. Stage, commit hoặc push theo yêu cầu cụ thể của người dùng.

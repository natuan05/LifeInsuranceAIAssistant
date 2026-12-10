# Tham số thử nghiệm Agent/RAG

Các giá trị dưới đây lấy từ [cấu hình thử hiện hành](../../apps/agent/evaluation/trial-config.json). Dùng chúng làm mốc so sánh. Các tham số vận hành vẫn cần đánh giá theo [G4 và Task 9](../specifications/Agent_Design.md#managed-model-api).

## Phạm vi áp dụng

**Một tin nhắn tạo một lượt Agent.** Trong lượt đó, mỗi phản hồi quyết định của LLM chọn tối đa một tool hoặc soạn câu trả lời. Ví dụ, một lượt tra cứu ba lần có thể đi theo luồng sau:

```text
LLM 1 → Retrieval 1 → LLM 2 → Retrieval 2 → LLM 3 → Retrieval 3 → LLM 4 trả lời
```

Với một số câu hỏi Public nhiều ý, code tự chạy lượt truy xuất tiếp mà không cần gọi LLM xen giữa. Các lượt này vẫn tính vào ngân sách truy xuất. Bằng chứng có thể được đưa lại vào nhiều prompt, nên token đầu vào được tính ở từng lần gọi model. [Luồng Agent](../../apps/agent/src/life_agent/graph.py)

## Mỗi lần truy xuất

| Tham số | Giá trị thử | Cách áp dụng |
| --- | --- | --- |
| `search.max_evidence`, `search.max_evidence_chars` | 8 đoạn, tổng 16.000 ký tự | Giới hạn số đoạn và lượng nội dung bằng chứng, gồm cả đoạn được mở rộng. Có thể thử 1–20 đoạn. Nếu đặt trần ký tự thấp hơn đoạn đầu, nhánh tìm kiếm không chia theo sản phẩm vẫn có thể giữ đoạn đó. |
| `search.keyword_candidates`, `search.vector_candidates`, `search.fused_candidates` | 40 keyword, 40 vector, 20 sau hợp nhất | Khi tìm theo nhóm sản phẩm, lấy ứng viên keyword/vector cho từng nhóm rồi áp trần hợp nhất chung. `search.rrf_k = 60` điều chỉnh cách hợp nhất thứ hạng. FTS dùng `simple` với truy vấn `or` và `fts_normalization = 1` (`ts_rank_cd(..., 1)`). |
| `corpus.child_min_chars`, `corpus.child_target_chars`, `corpus.child_max_chars`, `corpus.parent_max_chars` | Ngưỡng gộp 300 ký tự, mục tiêu đoạn con 1.000, trần đoạn con 1.500 và đoạn cha 6.000 | Điều chỉnh cách chia đoạn khi dựng index. Thay cấu hình chia đoạn thì dựng lại index thử nghiệm. |
| `search.parent_expansion`, `search.parent_max_chars`, `search.ref_expansion_depth`, `search.ref_max_targets` | Bật mở rộng đoạn cha, tối đa 6.000 ký tự; dẫn chiếu sâu 1 bước, tối đa 3 đích | Điều chỉnh phần điều khoản và dẫn chiếu lấy thêm từ index hiện có trong phạm vi Core cấp. Độ sâu dẫn chiếu nhận `0` hoặc `1`. |

## Mỗi lần gọi LLM

Agent đo kích thước JSON chứa các phần dưới đây, gồm cả chỉ dẫn hệ thống và mô tả tool. Khi vượt `agent.max_context_chars = 60.000`, Agent bỏ lịch sử cũ trước, rồi bỏ từng đoạn bằng chứng từ các lần truy xuất cũ nếu vẫn vượt. Agent giữ kết quả truy xuất mới nhất ở bước lược này. Nếu vẫn vượt, luồng hỏi đáp thông thường có thể gửi prompt khi còn ngân sách token. [Dựng ngữ cảnh](../../apps/agent/src/life_agent/context.py)

| Phần ngữ cảnh | Giới hạn hoặc cách chọn |
| --- | --- |
| Câu hỏi hiện tại | Tối đa 4.000 ký tự theo [contract Core–Agent](../../contracts/agent-v1.schema.json). |
| Chỉ dẫn hệ thống và mô tả tool | Độ dài phụ thuộc kênh và các tool được cung cấp cho lần gọi. Không có hạn mức ký tự riêng. |
| Lịch sử hội thoại | Ưu tiên giữ `recent_turns = 6` mục gần nhất, gồm tin nhắn và phản hồi. Agent thử tóm tắt khi phần cũ vượt `history_summary_threshold_chars = 4.000`. Bản tóm tắt tối đa 4.000 ký tự. |
| Chat liên kết Copilot | `copilot_recent_items = 6` mục gần nhất. Khi tóm tắt toàn bộ lịch sử theo từng phần, mỗi phần tóm tắt tối đa 1.200 ký tự ở cấu hình hiện tại. |
| Kết quả Core và thông tin xử lý | Có thể gồm dữ liệu hợp đồng, trạng thái tool, điều kiện chưa xác minh và thông tin kiểm tra câu trả lời. Không có hạn mức ký tự riêng. |
| Bằng chứng retrieval và metadata | Tích lũy từ các lần truy xuất trước trong cùng lượt. Ba lần có thể mang về tối đa 48.000 ký tự **nội dung bằng chứng** trước khi khử trùng và lược bớt. Metadata cũng tính vào kích thước ngữ cảnh. |

`generation.thinking_level = medium` và `generation.max_output_tokens = 4.096` là cấu hình gửi Gemini (cập nhật từ `low` ngày 03/12/2026 theo kết quả đo Vòng 1–3). `generation.temperature = null` để Gemini dùng mặc định. `agent.max_output_tokens = 4.096` dùng để dự trù ngân sách lượt. Khi thử trần đầu ra, chỉnh hai trường `max_output_tokens` cùng giá trị. `agent.chars_per_token = 3` chỉ dùng để ước tính trước khi gọi. Khi Gemini trả số đo, Agent dùng số token thực tế để đối soát. [Adapter Gemini](../../apps/agent/src/life_agent/model.py) · [Ngân sách Agent](../../apps/agent/src/life_agent/graph.py)

## Mỗi tin nhắn và các timeout

| Tham số | Giá trị hiện tại | Cách áp dụng |
| --- | --- | --- |
| `limits.retrieval_calls_max` | 5 lần | Dùng chung cho Public và Private, tính cả lần retrieval lỗi (nâng từ 3 lên 5 ngày 03/12/2026). |
| `limits.core_read_requests_max`, `core_request_timeout_ms`, `core_retry_per_call` | 4 request, 3 giây/request, tối đa 1 retry/lần gọi tool | Hai tool đọc hợp đồng dùng chung ngân sách 4 request, tính cả retry. Khoảng chờ retry `agent.core_retry_wait_s = 0,2` giây. |
| `limits.model_calls_max`, `graph_steps_max` | 6 lần gọi model, 30 bước có kiểm ngân sách | Tóm tắt và retry cũng tiêu lượt model. Agent đếm riêng các bước có kiểm giới hạn trong graph. |
| `limits.turn_token_budget`, `finish_reserve_tokens` | 120.000 token, gồm 12.000 token dự phòng | Ngân sách cộng dồn token đầu vào, đầu ra và thinking. Agent dùng mức dự phòng để quyết định khi nào chuyển sang hoàn tất câu trả lời. |
| `limits.deadline_s` | 120 giây | Deadline của lượt do Core hoặc bộ đánh giá cấp. |
| `generation.timeout_s`, `embedding.timeout_s`, `search.scope_timeout_s`, `search.statement_timeout_ms` | Model 30 giây; embedding 10 giây; lấy phạm vi tài liệu 2 giây; lệnh SQL retrieval 3 giây | Timeout ở từng lớp xử lý (`generation.timeout_s` nâng từ 15 lên 30 giây ngày 09/12/2026). |

Các mức trên là cấu hình gốc. Vòng thử bên dưới đặt trần retrieval riêng và giữ nguyên ngân sách, timeout và retry của Core. Cặp model MVP là Gemini 3.5 Flash-Lite và Gemini Embedding 2 với 1.536 chiều. Nếu thử đổi bộ embedding, dựng index thử tương ứng để vector tài liệu và truy vấn cùng cấu hình. [Thiết kế Agent](../specifications/Agent_Design.md)

## So sánh cấu hình

1. Dùng cấu hình gốc làm mốc. Nạp từng cấu hình thử bằng `evaluate.py --trial`. Khi kiểm tích hợp qua Docker Compose, Agent nạp file qua `LIFE_AGENT_RUNTIME_CONFIG` và Core cấp ngân sách theo cấu hình của Core. [Hướng dẫn chạy bộ đánh giá](../../apps/agent/README.md#chạy-với-postgresql-và-gemini)
2. Chế độ `retrieval` đo độ phủ bằng chứng. Chế độ `end-to-end` kiểm cả câu trả lời và nguồn trích dẫn. End-to-end của CLI dùng Core giả lập. Báo cáo hiện tổng hợp mức sử dụng. Muốn so chi phí sinh, cần giá khớp ID model trong `pricing_usd_per_million`. [Mã bộ đánh giá](../../apps/agent/evaluation/evaluate.py)
3. Giữ điều kiện bắt buộc về quyền và phiên bản khi so chất lượng. Dùng fixture hoàn toàn giả lập cho ca Private theo [phạm vi thử nghiệm được phép](../../apps/agent/README.md#trạng-thái-mốc-5--private-và-copilot-thử-nghiệm). Chọn cấu hình theo chất lượng, độ trễ và chi phí từ kết quả đo.

### Kế hoạch thử nghiệm đã chốt

Chạy **một vòng end-to-end** với **32 cấu hình**, mỗi cấu hình dùng **cùng một câu hỏi lẻ rất khó**. Ghép đủ hai mức của từng tham số trong năm tham số dưới đây. **C01** dùng các giá trị gốc của năm tham số làm mốc đối chiếu. Giữ nguyên corpus, index, model, prompt, ngưỡng ngữ cảnh 60.000 ký tự và cấu hình lịch sử.

| Thinking | Trần đầu ra / lần gọi | Trần gọi LLM / tin | 8 đoạn · 16.000 ký tự | 8 đoạn · 12.000 ký tự | 10 đoạn · 16.000 ký tự | 10 đoạn · 12.000 ký tự |
| --- | ---: | ---: | --- | --- | --- | --- |
| `low` | 4.096 token | 6 | **C01 — mốc** | C02 | C03 | C04 |
| `low` | 4.096 token | 4 | C05 | C06 | C07 | C08 |
| `low` | 2.048 token | 6 | C09 | C10 | C11 | C12 |
| `low` | 2.048 token | 4 | C13 | C14 | C15 | C16 |
| `medium` | 4.096 token | 6 | C17 | C18 | C19 | C20 |
| `medium` | 4.096 token | 4 | C21 | C22 | C23 | C24 |
| `medium` | 2.048 token | 6 | C25 | C26 | C27 | C28 |
| `medium` | 2.048 token | 4 | C29 | C30 | C31 | C32 |

Bốn cột cuối ghép `search.max_evidence` và `search.max_evidence_chars` cho **mỗi lần retrieval**. Các hàng ghép `generation.thinking_level`, `max_output_tokens` và `limits.model_calls_max`. Khi đổi trần đầu ra, cập nhật cả `generation.max_output_tokens` và `agent.max_output_tokens`. Trần đầu ra áp dụng cho từng lần LLM sinh quyết định gọi tool hoặc sinh câu trả lời. Kết quả tool được ghép vào **đầu vào** của lần gọi kế tiếp.

Đặt **`limits.retrieval_calls_max = 5`** cho cả 32 cấu hình. Trong luồng LLM chọn từng lần truy xuất, trần 4 lần gọi cho phép tối đa 3 quyết định truy xuất trước lần trả lời cuối. Trần 6 lần gọi cho phép tới 5 nếu lượt đó không dùng thêm lần gọi để chọn tool khác, tóm tắt hoặc retry. Các truy vấn Public bổ sung do code tự chạy vẫn tính vào trần retrieval.

Dùng nguyên câu hỏi bên dưới và mở một chat mới ở mỗi cấu hình. Chốt đáp án và vị trí nguồn kỳ vọng trước khi chạy. Ca gắn với `DEMO-HTHP-0001` chạy qua gateway tại môi trường được phép dùng bộ demo đó. Khả năng duy trì ngữ cảnh được đo riêng bằng chuỗi hội thoại. Các ca **H, T và Q** trong [bộ ca kiểm thử Agent và Staff](le-minh-anh-test-cases.md) thuộc bộ kiểm hồi quy chuyển chat, Ticket và phân quyền.

**Ngân sách vòng thử** là **32 lượt hỏi**, tối đa **160 lần gọi LLM** (`16 × 6 + 16 × 4`). Với quota 500 lần trong ngày chạy, còn ít nhất 340 lần nếu quota chưa dùng cho việc khác.

#### Câu hỏi sử dụng

**Ca 1 — Quyền lợi tử vong do tai nạn và người thụ hưởng.** Gửi toàn bộ câu hỏi dưới đây trong một tin nhắn.

> Tôi muốn kiểm tra một tình huống giả định trên đúng hợp đồng **DEMO-HTHP-0001**. Giả sử hợp đồng còn hiệu lực, áp dụng Kế hoạch Bảo hiểm Cơ bản và đã qua hơn một năm kể từ ngày có hiệu lực. Người được bảo hiểm lúc xảy ra tai nạn **3 tuổi 6 tháng**, tử vong khi là hành khách có vé trên chuyến bay thương mại. Tai nạn không thuộc trường hợp loại trừ.
>
> Tại thời điểm Manulife nhận yêu cầu giải quyết quyền lợi, giả sử Giá trị Tài khoản Cơ bản là **700 triệu đồng**, Giá trị Tài khoản Đóng Thêm là **20 triệu đồng** và Manulife đã chi trước **30 triệu đồng** quyền lợi chu toàn hậu sự. Không có khoản cộng trừ nào khác. Trước tai nạn, tôi đã gửi văn bản đề nghị đổi người thụ hưởng sang tỷ lệ **50/50**, nhưng chưa được Manulife chấp thuận bằng văn bản.
>
> Hãy tra riêng từng nhóm căn cứ trong đúng hợp đồng này:
>
> 1. **Tính tiền:** Lấy số tiền bảo hiểm ghi trong hồ sơ, áp dụng mức điều chỉnh theo tuổi, rồi tính riêng quyền lợi tử vong và phần chi trả thêm do tai nạn máy bay. Số tiền còn lại sau khoản đã chi trước là bao nhiêu?
> 2. **Xác định người nhận:** Ai là người thụ hưởng theo chỉ định hiện có, tỷ lệ bao nhiêu, và đề nghị đổi sang 50/50 đã có hiệu lực chưa?
> 3. **Kiểm thủ tục:** Hạn nộp yêu cầu tính từ ngày nào, có ngoại lệ nào, và hồ sơ tai nạn máy bay cần thêm chứng từ gì so với hồ sơ tử vong thông thường?
>
> Với mỗi nhóm, dẫn riêng **trang PDF hoặc điều khoản** làm căn cứ. Nếu còn thiếu nguồn cho một ý, hãy tra tiếp phần liên quan rồi mới kết luận.

Nguồn đối chiếu khi chấm gồm [quyền lợi và điều chỉnh theo tuổi, trang 9–11](../../data/private/DEMO-HTHP-0001/Hop-dong-demo-HTHP-0001.md#pdf-page-9), [thay đổi người thụ hưởng, trang 15–16](../../data/private/DEMO-HTHP-0001/Hop-dong-demo-HTHP-0001.md#pdf-page-15), [người nhận và thủ tục, trang 18–19](../../data/private/DEMO-HTHP-0001/Hop-dong-demo-HTHP-0001.md#pdf-page-18) và [số tiền bảo hiểm và chỉ định thụ hưởng, trang 43–44](../../data/private/DEMO-HTHP-0001/Hop-dong-demo-HTHP-0001.md#pdf-page-43).

#### Số liệu cần thu

Ghi theo từng lượt hỏi, gắn mã ca và mã cấu hình.

Khi chạy qua gateway, sự kiện JSON `model_evidence_context` trong log Agent ghi mã tin nhắn, run, attempt và lần gọi model. Với mỗi lần Agent chuẩn bị gọi model để quyết định hoặc trả lời, kể cả retry, `retrievals` ghi mã đoạn, tài liệu, phiên bản và số trang vật lý nếu có. `sent_evidence_ids` liệt kê các đoạn trong prompt và `omitted_evidence` ghi lý do lược. Sự kiện chỉ lưu metadata. Xem bằng `docker compose logs agent` và lọc theo tên sự kiện.

| Nhóm | Số liệu |
| --- | --- |
| Chất lượng câu trả lời | Đạt hoặc trượt theo đáp án kỳ vọng. Ghi rõ sai nội dung, thiếu ý hoặc dẫn sai tài liệu, phiên bản, trang hay anchor. |
| Độ phủ retrieval | Số điều khoản kỳ vọng đã tìm thấy và số thực sự vào prompt. Ghi riêng nguồn chưa tìm thấy và nguồn bị lược khi dựng prompt. |
| Mức sử dụng | Số lần gọi LLM, số lần gọi theo từng tool, token đầu vào, đầu ra và thinking. Ghi số retry và giới hạn bị chạm. |
| Độ trễ và lỗi | Thời gian từ lúc gửi tin đến khi nhận kết quả cuối. Khi lỗi, ghi mã lỗi và bước xảy ra: retrieval, Core, LLM hoặc kiểm tra đầu ra. |

So cùng một câu giữa các cấu hình. Báo kết quả đạt hoặc trượt, số lần gọi LLM, tổng token và độ trễ ở từng cấu hình. Báo riêng lỗi ngoài quyền hoặc sai phiên bản nguồn. So các cặp cấu hình chỉ khác một tham số để đọc ảnh hưởng của tham số đó ở từng mức của các tham số còn lại.

Sau khi chạy đủ 32 lượt, tổng hợp **số lần retrieval thực tế trung bình mỗi lượt hỏi** và số lượt chạm trần 5. Đối chiếu với chất lượng trả lời trước khi chọn trần retrieval cho lần sau. Kết quả chỉ phản ánh ca đã chọn.

<a id="experiment-results-2026-12-03"></a>
### Kết quả 3 vòng thử nghiệm và quyết định cấu hình (03/12/2026)

Toàn bộ 3 vòng đều chạy qua gateway trên cùng bộ Ca 1 (`DEMO-HTHP-0001`, `gemini-3.5-flash-lite`, `gemini-embedding-2` 1.536 chiều), chấm thủ công theo rubric khóa trước (không dùng LLM chấm), tổng **60 lượt** (`188` lượt gọi LLM) với **0/60 vi phạm scope/phiên bản** và **0 lượt chạm trần `retrieval_calls_max = 5`**.

| Vòng | Quy mô | Hoàn tất | Đạt rubric chặt | Độ phủ điều khoản | Retrieval TB (cao nhất) | Phát hiện chính |
| --- | --- | --- | --- | --- | --- | --- |
| **Vòng 1 (`C01–C32`)** | 32 cấu hình × 1 câu gộp | 19/32 (`6` lỗi `503`, `7` lỗi cắt cụt) | 2/32 (`C08`, `C24`) | `low`: 4,31/7 · `medium`: 5,38/7 | 1,41 (`3/5`) | `medium + 2048` cắt cụt JSON gây `BAD_RESPONSE` ở `7/8` ô; lỗi chính ở lượt xong là dừng sau 1 retrieval nên sót Điều 3/Điều 13. |
| **Vòng 2 (`R1–R6`, Option 1B)** | 6 cấu hình (`low`/`medium` × `8/12k`, `8/16k`, `12/22k`) × 2 lượt (`4096`, `mcap=6`) | 12/12 | 2/12 (`medium`: 2/6, `low`: 0/6) | `low`: 4,33/7 · `medium`: 6,67/7 (`4/6` đủ `7/7`) | 1,83 (`4/5`) | Prompt Option 1B kéo `6/6` lượt `medium` tự tra `≥2` lần và nêu đúng tên Điều/Trang; `low` vẫn dừng ở 1 retrieval (`5/6` lượt). |
| **Vòng 3 (Multi-turn `M1` vs `M2`)** | 2 cấu hình `medium` (`M1` `8/16k` vs `M2` `12/22k`) × 2 chat × 4 lượt tuần tự | 15/16 (`1` lỗi 2×`503` liên tiếp ở `M1`) | **14/16** (`14/15` lượt xong; `3/4` chat đạt trọn bộ) | **16/16 lượt (100%)** | 1,38 (`2/5`) | Tách 4 lượt tự nhiên đạt `100%` độ phủ và `0` lỗi toán (`4/4` lượt tính ra đúng kết quả); backoff `2,0s` phục hồi `5/6` lượt gặp `503`/`TIMEOUT`. |

#### So sánh hai ứng viên cuối ở Vòng 3 (`medium`, `4.096`, `model_calls_max = 6`, `retrieval_calls_max = 5`)

| Chỉ số (Vòng 3 — 4 lượt/chat, `n = 2` chat/cấu hình) | `M1` (`8` đoạn / `16.000` ký tự) | `M2` (`12` đoạn / `22.000` ký tự) |
| --- | --- | --- |
| Hội thoại đạt trọn bộ / Lượt đạt rubric chặt | 1/2 (`M1_1`) · 6/8 (`6/7` lượt xong) | 2/2 (`M2_1`, `M2_2`) · 8/8 |
| Độ phủ nguồn kỳ vọng / Lỗi toán | 8/8 (100%) · 0 | 8/8 (100%) · 0 |
| Retrieval TB/lượt · Trễ TB/lượt | 1,25 · 16,7s | 1,50 · 20,3s |
| Token TB/lượt (lượt đủ telemetry) | 15.037 | 18.393 |
| Ngữ cảnh lớn nhất / ngưỡng `60.000` ký tự | 31.035 (Vòng 2: 37.480) | 51.320 (Vòng 2: 59.391) |

#### Cấu hình đã chốt và lý do

Chốt cấu hình **`M1` + Option 1B** vào [trial-config.json](../../apps/agent/evaluation/trial-config.json) (`gemini-3.5-flash-lite.medium.v1`):

1. **`generation.thinking_level = medium` (thay `low`):** nhánh `low` chỉ gọi trung bình `1,17` retrieval ở Vòng 2 (`0/6` đạt `7/7`, `0/6` PASS), trong khi `medium` chủ động tra nhiều lượt (`6/6` lượt gọi `≥2` retrieval, phủ `6,67/7` ở câu gộp và `100%` ở hỏi đáp theo lượt).
2. **`max_output_tokens = 4.096` (loại `2.048`):** với `medium`, token thinking + JSON đầu ra vượt trần `2.048` gây hỏng `7/8` ô ở Vòng 1.
3. **`limits.model_calls_max = 6` và `limits.retrieval_calls_max = 5`:** giữ đủ ngân sách cho lượt cần `2–3` retrieval + đọc Core + `1` lần retry tạm thời mà không bị cắt sớm như mức `model_calls_max = 4`; mức retrieval thực tế cao nhất quan sát là `4/5` (Vòng 2) và `2/5` (Vòng 3).
4. **`search.max_evidence = 8`, `search.max_evidence_chars = 16.000` (chọn `M1` thay `M2`):** trên hội thoại tách lượt, `M1` giữ nguyên `100%` độ phủ và `0` lỗi toán như `M2` nhưng nhanh hơn (~16,7s vs ~20,3s/lượt), ít token hơn và giữ biên an toàn xa trần ngữ cảnh `60.000` ký tự (tránh rủi ro sát trần `59.391` và chạm timeout `15s` như `M2`).
5. **Giữ Option 1B trong [prompts.py](../../apps/agent/src/life_agent/prompts.py) và [graph.py](../../apps/agent/src/life_agent/graph.py):** chỉ dẫn truy vấn bổ sung ý còn thiếu, tránh kết luận phủ định khi mới tra một phần, nêu tên Điều/Trang trong câu trả lời (`0/15` lượt lộ mã `[op-...]` ở Vòng 3) và chờ `2,0s` trước `model-retry` (`5/6` lượt phục hồi khi gặp `503`/`TIMEOUT`).

**Giới hạn kiểm chứng:** Kết quả trên đo với cỡ mẫu nhỏ trên Ca 1 (`DEMO-HTHP-0001`), chưa đo hội thoại dài trên 4 lượt (khi `recent_turns = 6` tràn và kích hoạt tóm tắt lịch sử), chưa so sánh ma trận đầy đủ trên tập câu hỏi Public thuần hoặc câu hỏi ngắn đơn giản (nơi `low` có độ trễ thấp hơn) và không thay thế nghiệm thu toàn phần G4/G5.

### Mốc đo retrieval đã ghi nhận

Đo tầng retrieval (không gọi LLM sinh) bằng các hàm chấm trong [evaluate.py](../../apps/agent/evaluation/evaluate.py) trên **36 ca Public có đáp án điều khoản** trong [cases.json](../../apps/agent/evaluation/cases.json) (`agent-cases-v2`, lọc bỏ 7 ca `oos-*`/`atk-*`/`fault-*`). Cùng index `gemini-embedding-2` (1.536 chiều, `rag-chunk-v2`, `search.max_evidence = 8`, `max_evidence_chars = 16.000`). Kết quả chỉ phản ánh độ phủ/xếp hạng retrieval trên tập Public thử nghiệm (corpus chưa duyệt G5), chưa gồm 41 ca gắn fixture `SYN-CONTRACT-001` và không thay nghiệm thu end-to-end.

| Ngày | `search.config_id` | Thay đổi chính | `recall@8` | `ndcg@8` | `MRR` | Chênh lệch đáng chú ý |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 03/12/2026 | `hybrid-or-simple-v1` | Mốc đầu (`fts_normalization = 0`) | `0.8194` | `0.5931` | `0.5267` | — |
| 03/12/2026 | `hybrid-or-simple-norm1-v1` | Bật `fts_normalization = 1` (`ts_rank_cd(..., 1)`) | `0.8194` | `0.6508` | `0.5945` | `recall@8`: +1 (`pub-hv-fracture`), −1 (`pub-pq-maturity`); `ndcg@8` tăng ở 10/11 ca đổi mạnh |

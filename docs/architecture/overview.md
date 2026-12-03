# Kiến trúc nền

Ranh giới ban đầu ngày 24/10/2026; đối chiếu **06/11/2026** với application main 05/11. Đây là nền để phát triển tiếp, chưa phải hệ thống nghiệp vụ/AI hoàn chỉnh. [Agent Design](../specifications/Agent_Design.md) là chuẩn nghiệp vụ Agent; [plan](../agent/plans/2026-10-31-agent-rag-implementation.md) là chuẩn triển khai, giữ nguyên trạng thái proposal/gates. Xem [nguồn và trạng thái quyết định](../project/source-review.md).

## Phân chia trách nhiệm

| Phần | Sở hữu | Không được vượt ranh giới |
| --- | --- | --- |
| Web | Customer Portal, Staff Workspace và tương tác người dùng | Không tự cấp quyền, truy cập DB hoặc gọi Agent trực tiếp |
| Core | Danh tính ứng dụng, authorization, business, hội thoại, Ticket và quyền tài liệu | Không ủy thác quyết định quyền hoặc giao dịch cho LLM |
| Agent | Điều phối LangGraph, retrieval, gọi tool và tổng hợp bằng chứng | Không truy cập business DB; không tự mở rộng quyền |
| Retrieval trong Agent | Tìm Public/Private trong phạm vi được cấp | Không tự xác định ownership hoặc trả chunk ngoài quyền |

Frontend → Core → Agent là đường điều phối dự kiến. Agent → Business API của Core là đường truy cập nghiệp vụ. Ngày 29/10/2026 đã chọn [HTTP + callback JSON cho Core–Agent](../specifications/Agent_Design.md#core-agent-callback), [HMAC + Core tra quyền theo lượt, profile LI-HMAC-SHA256-v1 xác nhận ngày 13/11/2026](../specifications/Agent_Design.md#provisional-hmac-auth) bằng code/cấu hình local, chưa cần dịch vụ cloud bổ sung. Profile HMAC đã chốt; phần còn lại của endpoint/schema và giao thức Web–Core tiếp tục theo review G2/G3.

Quyết định ngày 27/10/2026: Agent dùng Python + custom LangGraph; loại AgentCore Harness khỏi phương án triển khai. Nhóm tự thiết kế graph, state, checkpoint, retry và fallback. AgentCore Runtime vẫn là hướng hosting cho custom Agent. Framework HTTP phía Agent đã chốt Starlette + uvicorn ngày 13/11/2026. Source HTTP/HMAC phía Agent đã merge main ngày 15/11/2026; profile/framework theo [contracts 12.9–12.10](../../contracts/agent-v1.md#129-profile-hmac-g3). Profile LI-HMAC-SHA256-v1 đã chốt ngày 13/11/2026 theo code nhánh Task 6. Protocol, quản lý khóa và tích hợp Core tiếp tục theo G2/G3.

Chi tiết chức năng, luồng điều phối và RAG dùng [bản tổng thể Agent/RAG ngày 31/10/2026](../specifications/Agent_Design.md#design-overview) làm điểm bắt đầu trong tài liệu chuẩn thay thế ba bản Agent trên Google Docs; architecture chỉ giữ baseline chung của hệ thống. [Phần việc còn lại](../specifications/Agent_Design.md#remaining-work) tách quyết định cần chọn, đặc tả thực thi và tham số cần đo; không mở lại lựa chọn đã chốt.

Khung graph đã chốt ngày 30/10/2026 gồm [Prepare, Agent, Execute tools và Finalize](../specifications/Agent_Design.md#initial-agent-graph), có vòng đánh giá lại sau kết quả tool. Mốc Task 5 ngày 07/11 đã có code/test với fake model/Core/retrieval/store; chưa tích hợp Core thật, provider, HTTP hoặc checkpoint PostgreSQL. Source hiện có thêm Public RAG/adapter Gemini và lưu bền PostgreSQL theo các mốc 3/4 của [Agent README](../../apps/agent/README.md). Tích hợp HTTP/Core end-to-end còn phải hoàn thiện và nghiệm thu. Bốn node là các bước logic của graph.

Thống nhất thuật ngữ ngày 31/10/2026: [Agentic RAG](../specifications/Agent_Design.md#rag-terminology) là toàn bộ luồng truy xuất–tạo context–sinh câu trả lời. Hai tool truy xuất Public/Private chỉ trả bằng chứng; code dựng context và LLM trong node Agent tổng hợp câu trả lời. Không đóng gói thêm một Agent sinh câu trả lời riêng trong mỗi tool.

**Đã chốt ngày 30/10/2026:** [dữ liệu hợp đồng tối thiểu](../specifications/Contract_Data_Design.md) giữ sản phẩm chính hiện có, lưu danh sách mã bổ trợ và cờ đầy đủ trong `benefitsSnapshot` JSONB; chi tiết còn lại dùng RAG đúng quyền/phiên bản. Không thêm bảng/cột; validation/API/seed chưa triển khai, schema local giữ nguyên.

Phạm vi MVP ngày 28/10/2026 gồm **7 sản phẩm: 4 chính và 3 bổ trợ**, theo [danh sách chuẩn](../specifications/Agent_Design.md#mvp-products). Corpus Public có 13 PDF Public/243 trang; hai lựa chọn điều khoản Xanh Ước Mơ được giữ riêng nhưng tính là một sản phẩm. Sản phẩm chính và bổ trợ đã tham gia được xác định theo từng hợp đồng Private, qua dữ liệu và tài liệu do Core cấp quyền; không suy từ danh mục Public. Ánh xạ hợp đồng giả lập tới lựa chọn/phiên bản cần được thiết kế cùng Agent và RAG.

## Quyền và bằng chứng

- Danh tính lấy từ phiên đã xác thực. Core kiểm tra quyền ở từng API/tool call; Customer theo ownership, Staff theo phân công hiện hành.
- Core cấp phạm vi tài liệu và phiên bản. Được [tra toàn bộ hồ sơ thuộc hợp đồng đã cấp quyền](../specifications/Agent_Design.md#whole-contract-retrieval), gồm phụ lục/tài liệu kèm theo; retrieval chọn đoạn liên quan và áp dụng phạm vi cả khi mở rộng hoặc thử lại.
- Thiếu quyền hoặc không xác minh được thì không truy xuất Private. Cách phân biệt lỗi quyền, scope rỗng và không đủ bằng chứng cần chuẩn hóa trong contract.
- Khi mở PDF, Core kiểm tra lại quyền và cấp quyền xem có hạn cho đúng phiên bản. Không lưu URL đã ký vào tin nhắn.
- Bằng chứng sản phẩm công khai giải thích quy tắc chung. Thông tin cá nhân phải dựa trên hợp đồng đúng phiên bản và dữ liệu Core đã xác thực.
- Thiếu căn cứ thì hỏi lại hoặc chuyển Staff. AI không phê duyệt Claim, cam kết chi trả hoặc tự tính số liệu nghiệp vụ.

### Quyền chat đã chốt 03/11/2026 — runtime I01–I06 local

Runtime I01–I06 mở transcript Staff cho Direct hoặc sau Customer request + Accept. Theo [thiết kế 23/11](../ui/staff/plans/inbox/00-inbox-spec.md#4-quyền-và-hành-vi-trạng-thái), Core sẽ mở toàn bộ lịch sử Customer-facing theo phân công hiện hành, kể cả AI đang chạy. Takeover chuyển controller và fence Agent trong cùng transaction. List, detail, messages, cursor và events dùng cùng quyền đọc. Ticket/notification kiểm quyền chat khi mở link. Thiết kế này chưa triển khai.

Inbox đích All/Requests/Active, không counts hoặc Closed. Migration 202611030001_remove_conversation_closed đã bỏ ConversationStatus.CLOSED; chat còn AI_ACTIVE/PENDING_HANDOFF/STAFF_ACTIVE, TicketStatus.CLOSED giữ nguyên. Hội thoại Customer Support CLOSED cũ chuyển AI_ACTIVE, bỏ controller, giữ lịch sử/liên kết/thời gian và lưu trạng thái/controller cũ trong audit; không tạo consent/Accept/grant. Copilot CLOSED chưa được review sẽ chặn migration và rollback. Handoff request + sự kiện bền vững không tự tạo Ticket; Ticket+outbox atomic chỉ khi Customer xác nhận tạo Ticket riêng. Xem [quyết định nguồn](../project/source-review.md#quyết-định-inbox-và-quyền-chat--03112026) và [spec](../ui/staff/plans/inbox/00-inbox-spec.md). 04/11 đã có I01: model provenance/consent/acceptance, policy dùng chung, receipt/sequence, internal append/fence và assignment revoke atomic. I02 đã có public GET groups/lazy/request metadata cùng search/cursor không counts; I03 đã có entry/consent/request/Accept/transcript/lookup, atomic receipt/audit/outbox và citation catalog exact version. I04 đã nối UI Staff Inbox/accordion/search/Accept/transcript cuộn qua gateway. I05 đã nối REST hai chiều và UI Customer chat. I06 đã có realtime chat và outbox worker local một Core process; notification handoff A27/A28 và SYSTEM sau Accept. Core đã có callback Agent và API lịch sử liên kết. Staff Inbox tạo lượt Copilot theo chat đang mở và đọc kết quả nội bộ qua A24. WebSocket báo trạng thái sau commit. Xem [CP01–CP04](../ui/staff/plans/08-copilot-contract.md). Customer Ticket đã có source draft/manual/confirmation theo I07, còn lỗi review và chưa nghiệm thu nguồn Agent.

## Trạng thái và thao tác ghi

Logout/hết phiên theo B ngày 14/11/2026. Yêu cầu AI Core đã tiếp nhận tiếp tục xử lý và lưu kết quả theo quyền hiện hành, người dùng đăng nhập lại xem. Web/API/WS kiểm phiên, UI xóa dữ liệu riêng khi phiên hết hiệu lực. Core xác thực Agent bằng service/run, kiểm lại actor/resource/grant trước tools và commit. Tích hợp Agent còn P trong CH02/CH03/Auth/Copilot. [Chính sách chuẩn](../specifications/Agent_Design.md#agent-logout-session-policy).

- Core giữ lịch sử hội thoại và trạng thái tiếp quản. Agent giữ trạng thái graph bền vững để có thể tiếp tục sau gián đoạn.
- Quyền đọc RAG và quyền ghi checkpoint phải tách khỏi quyền business. Quyết định ngày 29/10/2026: checkpoint dùng PostgreSQL hiện có với schema/tài khoản riêng, có đường tách sang database riêng; xem [thiết kế checkpoint](../specifications/Agent_Design.md#checkpoint-postgres). Task 4 đã có schema/role `agent_runtime`, role `agent_migrator`, checkpointer PostgreSQL có kiểm quyền ghi và runbook tách DB bằng bảo trì; kiểm bằng DB và tiến trình thật, chưa nối Core/HTTP. Đây là triển khai phương án để review, không tự đóng G2/G3. Dữ liệu khôi phục Agent giữ trong MVP theo A ngày 14/11; retention log/audit/cache và production còn mở. Xem [mốc 4 Agent](../../apps/agent/README.md#trạng-thái-mốc-4--task-4-lưu-bền-phía-agent).
- Phiên Runtime không thay thế checkpoint bền vững. Đã chốt [mỗi hội thoại Core một thread LangGraph](../specifications/Agent_Design.md#conversation-thread-mapping) và [attempt hết hiệu lực không được ghi đè checkpoint hiện hành](../specifications/Agent_Design.md#checkpoint-write-ownership). Còn định dạng ID, ngữ cảnh actor/quyền khi resume và cơ chế thực thi quyền ghi khi nhiều tiến trình hoặc người tiếp quản thay đổi.
- Agent chỉ đề xuất Ticket. Core phải xác minh xác nhận hợp lệ gắn với nội dung được duyệt, kiểm tra quyền và chống trùng trước khi ghi.
- Theo SRS UC-005, Ticket và outbox được ghi cùng giao dịch; chỉ báo thành công sau commit. Thông báo lỗi không làm mất Ticket đã lưu. Queue và cách phát lại còn cần thiết kế.
- Staff tiếp quản phải ngăn thao tác ghi từ Agent đang chạy dở. Cơ chế xử lý đồng thời còn mở; không dựa riêng vào việc hủy giao diện chat.
- Theo quyết định ngày 14/11/2026, Customer muốn hỏi AI sau khi trao đổi với Staff thì chủ động chọn New AI chat. Core tạo conversation mới qua luồng create hiện có, Agent dùng thread/context riêng của cuộc mới. Cuộc cũ nằm trong lịch sử, quyền đọc/gửi tiếp tục theo allowedActions và grant hiện hành. ConversationStatus giữ AI_ACTIVE/PENDING_HANDOFF/STAFF_ACTIVE. Dừng trao đổi sau khi đã hỗ trợ xong không tạo trạng thái Close hoặc command kết thúc, cũng không tự khóa composer thành chỉ đọc. New AI chat và create Core đã có, nghiệm thu Agent/Core end-to-end còn P. [Quyết định chuẩn](../specifications/Agent_Design.md#new-ai-chat-after-staff).

- Lượt AI lỗi kỹ thuật hoặc hết deadline kết thúc FAILED theo A ngày 14/11/2026. UI báo lỗi để Customer chủ động gửi tin mới hỏi lại/hỏi tiếp. Giao lại request/event theo receipt và retry tạm thời trong ngân sách hiện hành. CH02/CH03 còn nghiệm thu lịch sử lỗi và tích hợp Core, phần G2/G3 còn lại tiếp tục review. [Quyết định chuẩn](../specifications/Agent_Design.md#failed-turn-policy).

## Lưu trữ và triển khai

**Dữ liệu khôi phục Agent trong MVP — A đã chốt 14/11/2026.** Giữ checkpoint, biên nhận xử lý và kết quả/sự kiện do Agent lưu để khôi phục, chống trùng và đối soát, gồm dữ liệu đã giao/ACK. MVP chưa đặt TTL hoặc lịch tự xóa các bản ghi này theo thời gian. Quyền đọc/ghi, trạng thái run/attempt, writer fence và điều kiện giao lại tiếp tục theo protocol. Notification theo retention 30 ngày, nonce HMAC theo cửa sổ đã chốt, lease/deadline theo vòng đời hiện hành. Log/audit/cache và chính sách production còn cần chốt thời hạn riêng. Fixture kiểm thử cô lập tiếp tục được dọn theo quy trình từng suite. [Chính sách chuẩn](../data/configuration-and-data.md#mvp-agent-recovery-retention).

**Lịch sử chat MVP — A đã chốt ngày 14/11/2026.** Core lưu Conversation/Message để người dùng xem lại, chưa tự động xóa theo thời gian trong giai đoạn MVP. Mở New AI chat vẫn giữ lịch sử cuộc cũ, quyền đọc/gửi theo owner, session và grant/phân công hiện hành. Retention Notification tiếp tục 30 ngày, checkpoint/biên nhận/kết quả Agent cũng giữ trong MVP, thời hạn log/audit/cache và production còn cần chốt. [Chính sách chuẩn](../data/configuration-and-data.md#mvp-chat-history-retention).

[Cloud Architecture](../specifications/Cloud_Architecture.md) mô tả sơ đồ và trách nhiệm capability. Quyết định ngày 13/11/2026 loại **Scheduled Task Execution** như scheduler độc lập gọi Core; yêu cầu outbox retry/recovery vẫn giữ, cơ chế cloud cần đặc tả tiếp. Timer dispatcher nội bộ local không bị xóa bởi quyết định tài liệu này. Service auth Core–Agent dùng LI-HMAC-SHA256-v1 đã chốt ngày 13/11/2026. Hiện trạng hạ tầng cloud được xác minh riêng khi triển khai.

PostgreSQL + pgvector dùng local trước. Cập nhật 25/10/2026: đã có Compose Core/Web/Nginx/PostgreSQL/DbGate và migration cho business/rag theo yêu cầu tạo toàn bộ model nguồn; Core runtime không có quyền rag. Đã có API đọc hồ sơ Customer và danh sách/chi tiết theo assignment cho Staff; xem [phạm vi quyền đọc](overview.md#local-api). Các bảng còn lại không đồng nghĩa đã có API nghiệp vụ hoặc retrieval. Xem [data models](overview.md#local-data-model) và [ADR local stack](overview.md#local-data-model). PDF/index chuẩn bị ngoài ứng dụng theo corpus/nguồn được phép. Model embedding MVP đã chốt gemini-embedding-2, 1536 chiều ngày 13/11, metadata/index và nghiệm thu theo G4/G5.

AWS đã chọn. RDS, ECS + EC2 và AgentCore Runtime là hướng triển khai, chưa phải tài nguyên đã dựng. Redis/BullMQ đang được cân nhắc. MVP chọn [Managed Model API](../specifications/Agent_Design.md#managed-model-api) ngày 01/11/2026, Gemini API và embedding `gemini-embedding-2` (1536 chiều) ngày 13/11/2026. Model sinh `gemini-3.5-flash-lite` được xác nhận ngày 03/12/2026. Limits, timeout và tiêu chí nghiệm thu tiếp tục theo G4.

Ngày 31/10/2026 đã chốt [baseline hybrid retrieval](../specifications/Agent_Design.md#hybrid-retrieval) dùng PostgreSQL full-text search cho keyword, pgvector cho vector và RRF để hợp nhất. Chưa thêm BM25/dịch vụ tìm kiếm mới hoặc triển khai index/retrieval. Cấu hình tiếng Việt và tham số retrieval tiếp tục được đo/hiệu chỉnh.

Roadmap mở rộng là kịch bản thiết kế, không phải kết quả benchmark hoặc cam kết SLO. Đợt này không dựng topology production.

### Hướng Policy/PDF được xác nhận ngày 31/10/2026 — đã có nền storage local

Người dùng xác nhận triển khai thông tin hợp đồng và bản PDF cho cả Customer/Staff theo ba lớp: PostgreSQL lưu nghiệp vụ cùng metadata/ownership/version/checksum; object storage private lưu PDF gốc; Web hiển thị trang thông tin từ DB, viewer trong app và hai thao tác Xem PDF/Tải PDF. Không bắt buộc sao chép toàn bộ văn bản PDF vào DB hoặc một trang HTML khác. PDF hợp đồng cá nhân, điều khoản chung và phụ lục phải được phân biệt, gắn đúng phiên bản áp dụng.

Thiết kế quyền: Customer theo ownership, Staff theo active assignment khi list/detail/catalog và cấp quyền xem/tải; browser không nhận storage credentials, Agent không tự cấp quyền. MinIO local dùng Compose/private bucket/volume bền vững, root/reader/writer tách quyền. Community AGPL-3.0 build source release 2025-10-15 tại commit `9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a`, mc release 2025-08-13 tại commit `7394ce0dd2a80935aded936b09fa12cbb3cb8096`; pin checksum/base digest và license. Service non-root, cổng 9000/9001 loopback; job rerun giữ credential/object. `storage:check` đã có kiểm private/signed Range/CORS/persistence. Cập nhật04/11: Core đã nối SDK S3 bằng reader, Staff Policy/PDF và Products PUBLIC catalog/access/viewer đã có, bootstrap có PDF synthetic; Customer owner API/UI đã có trong main 05/11. Chỉ local, chưa tạo cloud. Xem [Getting Started](../operations/getting-started.md#35-storage-minio-local).

Luồng local đã chọn: Core kiểm quyền rồi cấp signed URL, browser đọc trực tiếp từ MinIO; inline để xem, attachment để tải, TTL local mặc định 15 phút có cấu hình. Range/headers/CORS/CSP và audit phải kiểm chứng. Signed URL đã cấp không tự mất hiệu lực ngay khi logout/đổi assignment; không hứa thu hồi file đã tải. DocumentVersion gắn nội dung ổn định, không ghi đè object/version cũ hoặc tự lấy currentVersion thay phiên bản hợp đồng. Mapping loại tài liệu và policy–terms/version cần rà schema/migration trước triển khai. Khi chuyển sang AWS S3 giữ contract/nghiệp vụ, thay cấu hình/IAM, copy object và kiểm checksum, chạy lại compatibility tests; không triển khai AWS ở đợt local.

Seed phải sinh hoàn toàn synthetic cả policy lẫn PDF; job chuẩn bị file tách luồng người dùng và quyền runtime, kiểm checksum/mapping, retry/reconcile an toàn giữa DB và object storage. Không thêm upload/ingestion UI, Agent/RAG hay workflow chat trong đợt policy read/PDF. Đặc tả và checklist dùng chung tại [Customer/Staff Policy/PDF](../ui/customer/plans/05-documents-contract.md#hướng-triển-khai-policypdf-đã-thống-nhất--31102026); UI dùng Tailwind và không reload document khi xem/chọn/tải tài liệu.

Nguồn kỹ thuật đã đọc: [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence) phân biệt checkpoint theo thread với bộ nhớ dùng qua nhiều thread; [AgentCore sessions](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-sessions.html) mô tả vòng đời môi trường phiên. Các nguồn này không tự quyết định backend checkpoint cho dự án.

## Baseline local đang áp dụng

Cập nhật 25/10/2026. Các ADR local 0002–0007 đã được hợp nhất vào phần này và hướng dẫn docs/operations/getting-started.md theo yêu cầu dọn tài liệu. Đây là quyết định cho phần đã triển khai local, không phê duyệt các ADR-AI/cloud đề xuất trong tài liệu nguồn.

<a id="local-runtime"></a>
### Runtime và đóng gói

- npm workspaces Web/Core, một lockfile root; Node 24.18.0/npm 11.16.0, Next 16.4.3/React 19.3.1, Nest 12.2.0, TypeScript 6.0.2. Không thêm shared package/build runner.
- `.env` root là đầu mối cấu hình: Compose nội suy cổng, runtime Core, build args Web và MinIO; `.env.example` có cấu hình mặc định và bộ credential DB/MinIO synthetic local cố định được phép chia sẻ. Máy mới copy mẫu dùng bộ này; có thể thay trong `.env` riêng hoặc để trống để sinh một lần. Prepare kiểm khớp volume cũ, từ chối xung đột và không rotate ngầm. Chỉ job chuẩn bị nhận credential tương ứng; Web không nhận secret. Không `env_file` toàn bộ secret vào mọi service.
- Region S3-compatible local mặc định là `ap-southeast-1` để thống nhất Singapore; MinIO vẫn lưu dữ liệu trên máy. Việc này không tạo tài nguyên AWS hoặc quyết định topology cloud. SDK ký URL khi triển khai phải dùng cùng region với storage.
- Root Compose có Web/Core/Nginx/PostgreSQL/DbGate/MinIO. FE/BE local chỉ chạy trong Docker, đi qua gateway 8080; Web/Core không publish host port. Nginx có thêm listener 81, publish loopback 8081 cho Swagger và API Try it out cùng origin; SWAGGER_PORT đổi cổng host và allowlist tương ứng. Đã bỏ helper/command chạy Web/Core trên host và dependency concurrently; npm còn dùng cho build/check/tool quản trị. Cấu hình và lệnh dùng trong [hướng dẫn sử dụng](../operations/getting-started.md).
- DbGate thay pgAdmin, kết nối tự động bằng role chỉ đọc. Prepare/bootstrap/migrate/seed tách job; credential volumes tách role, consumer mount readonly. Prepare không bind mount hoặc tạo .local trong repo; DB đã có nhưng mất credential thì dừng để khôi phục, không tự sinh password mới.
- Docker seed image riêng; Core public runtime không có seed CLI, admin entrypoint hoặc UI tool. Tool admin chạy host, không được gateway proxy.
- File operator và bản xuất tài khoản MinIO của tool host nằm ngoài repo theo thư mục dữ liệu người dùng (`%LOCALAPPDATA%/LifeInsuranceAIAssistant` trên Windows). Helper nâng cấp sao chép operator cũ khi cần, giữ credential hiện có và không tự xóa `.local` cũ. Core chờ seed DB và storage-init thành công để `compose up --wait` chờ đủ các bước khởi tạo.
- Core chia theo tính năng với controllers/dto/services/module theo nhu cầu. AppModule hiện import Database/Auth/Customers/Policies/Products/Conversations/Realtime/Outbox/Notifications/Tickets (TK01 policy/version và TK02 Staff read APIs); AuthModule export AuthService cho các module kiểm quyền. AdminModule.register ghép AccountsModule.register với client admin_runtime chỉ tại entrypoint local, không public AppModule. Fixtures ở cli/ và test/support; Prisma schema là nguồn model, không thêm model TypeScript trùng lặp.

<a id="local-data-model"></a>
### Data model và bất biến

ORM Prisma 7.10.1 + adapter-pg, schema source ở apps/core/prisma/schema.prisma, SQL migrations trong apps/core/prisma/migrations. Client sinh vào src/generated/prisma, bị ignore; không sửa generated code hoặc migration đã apply.

Sau khi áp dụng đầy đủ migration Core và Agent, hệ thống có **35 bảng ứng dụng**. Bảng dưới liệt kê 25 bảng Prisma quản lý, gồm 24 bảng trong `business` và 1 bảng trong `rag`. Schema `agent_runtime` có 10 bảng lưu trạng thái chạy Agent và được quản lý bằng [migration riêng](../../apps/agent/migrations). [Mô hình dữ liệu](../specifications/Data_Model.md) mô tả các nhóm lưu trữ.

**Mốc lịch sử 14/11/2026.** Prisma có 20 model ứng dụng (16 nguồn + AuthSession + ConversationHandoff + ConversationCommandReceipt + TicketDraft) và 14 migrations. Migration mới nhất tại mốc này là `202611140001_ticket_request_fingerprint`, bổ sung fingerprint nullable/CHECK, không backfill. TicketDraft/source_draft_id/confirmed_content đã có từ migration trước. Phase 2 đã hoàn thiện validation/replay/CAS và snapshot cơ bản; tích hợp Agent, sáu nhóm/nguồn tiếp tục theo I07/T01/T02. AdminRequest đã bị loại bằng migration thứ ba, không xóa/sửa hai migration cũ; chống trùng quản trị dùng advisory lock + audit SUCCESS và unique constraints.

| Schema/bảng | Prisma model | Mục đích |
| --- | --- | --- |
| business.users | User | Email/mã tài khoản, role, hash mật khẩu, trạng thái và lời nhắc |
| business.customer_profiles | CustomerProfile | Hồ sơ Customer |
| business.staff_profiles | StaffProfile | Hồ sơ Staff |
| business.staff_assignments | StaffAssignment | Lịch sử phân công; chỉ một phân công active/Customer |
| business.auth_sessions | AuthSession | Hash session/CSRF, hết hạn và thu hồi |
| business.rate_limit_buckets | RateLimitBucket | Bộ đếm theo actor/nhóm endpoint |
| business.audit_logs | AuditLog | Actor user/operator/system, hành động và kết quả |
| business.insurance_products | InsuranceProduct | Danh mục sản phẩm |
| business.insurance_policies | InsurancePolicy | Hợp đồng và số liệu nghiệp vụ |
| business.documents | Document | Metadata và ownership tài liệu |
| business.document_versions | DocumentVersion | Phiên bản PDF, object key và checksum |
| business.conversations | Conversation | Hội thoại Customer/Staff Copilot theo Customer |
| business.messages | Message | Nội dung và metadata bằng chứng/tool, audience/sequence/command keys |
| business.conversation_handoffs | ConversationHandoff | Consent toàn bộ Customer-facing, assignment recipient và acceptance/revocation bất biến |
| business.conversation_command_receipts | ConversationCommandReceipt | Idempotency actor/operation/key, hash và resource reference; không Private response cache |
| business.support_tickets | SupportTicket | Ticket đã xác nhận, idempotency key |
| business.ticket_drafts | TicketDraft | Bản nháp Ticket chờ xác nhận |
| business.outbox_events | OutboxEvent | Sự kiện bền vững chờ xử lý |
| business.notifications | Notification | Thông báo in-app, trạng thái đọc/phát |
| business.conversation_notification_states | ConversationNotificationState | Chu kỳ thông báo và mốc đã đọc của hội thoại |
| business.agent_runs | AgentRun | Trạng thái lượt xử lý Agent do Core theo dõi |
| business.agent_attempts | AgentAttempt | Các lần thực hiện của lượt xử lý Agent |
| business.agent_run_events | AgentRunEvent | Sự kiện xử lý từ Agent do Core tiếp nhận |
| business.agent_request_nonces | AgentRequestNonce | Nonce dùng để chống phát lại request từ Agent |
| rag.rag_knowledge_chunks | RagKnowledgeChunk | Chunks và vector không cố định số chiều |

Các khác biệt/ràng buộc quan trọng so với nguồn:

1. Email chuẩn hóa lowercase/trim và unique; account_code STF-/CUS- phục vụ định danh, login chỉ email. Mật khẩu chỉ lưu hash; hồ sơ tối thiểu có thể thiếu birth/citizenId để không ép KYC khi cấp account.
2. CHECK và composite FK user_id/role giữ đúng loại profile. Cấp user/profile/assignment/audit atomic.
3. StaffAssignment có ended_at/operator_id và partial unique index một active/Customer; giữ lịch sử, Customer có thể chưa phân công. Service dùng locks/expectedVersion; user không tự đổi role/phân công.
4. Audit phân biệt USER/OPERATOR/SYSTEM; operator không giả làm business user. Metadata allowlist, không credential hoặc payload Private không cần thiết; retention vẫn cần thiết kế riêng.
5. AuthSession chỉ có token/CSRF verifier SHA-256, expiry sau created_at. Danh tính và quyền không được lấy từ LLM hoặc payload client.
6. Document version unique trong document; current_version phải thuộc đúng document. Private document ownership phải khớp Customer hợp đồng; không mặc định phiên bản hoặc suy ra scope retrieval chỉ từ bảng tồn tại.
7. Conversation bắt buộc Customer kể cả Staff Copilot theo nguồn hiện có; chưa triển khai Copilot chung không chọn Customer hoặc takeover concurrency.
8. Ticket.confirmed_at bắt buộc, không default NOW(); unique idempotency không thay kiểm tra xác nhận hợp lệ, quyền và transaction Ticket + outbox trong Core.
9. Outbox/Notification không tự đánh dấu delivered hoặc chọn Redis/SQS; chưa có worker/pipeline.
10. Prisma app hiện dùng vector không cố định số chiều. Embedding MVP đã chốt gemini-embedding-2 ở 1536 chiều. Cấu hình index và kiểm metadata tương thích tiếp tục theo G4. Chunk gắn đúng document/version; metadata không là nguồn cấp quyền.
11. FK RESTRICT/NO ACTION giữ dữ liệu/lịch sử; chưa có public hard-delete hoặc chính sách retention hoàn chỉnh. Không dùng hồ sơ thật đã che tên làm fixture.

| Role | Quyền |
| --- | --- |
| local_owner | Bootstrap local, tạo role/extension; không cấp cho Core/GUI |
| app_migrator | Chủ schema business/rag, chạy migration; không phải superuser/CREATEROLE |
| core_runtime | DML business, đọc trạng thái migration; không DDL, không ghi migration history, không truy cập rag |
| admin_runtime | DML business cho tool local, SELECT metadata migration để kiểm compatibility; không DDL/superuser/rag hoặc ghi migration history |
| db_viewer | SELECT 25 bảng ứng dụng trong `business` và `rag`. Không có quyền đọc metadata migration hoặc truy cập `agent_runtime` |
| rag_indexer | Indexer RAG offline: SELECT/INSERT/DELETE `rag`, không quyền business; không cấp cho Agent runtime |
| rag_retriever | Retrieval Agent: chỉ SELECT `rag`, không quyền business/ghi index |
| agent_migrator | Chủ schema `agent_runtime`, chạy migration Agent; không quyền business/rag |
| agent_runtime | DML `agent_runtime` (checkpoint, receipt, ledger, event); không DDL, business hay ghi rag. Core không có quyền trên schema này |

Credential ở volumes riêng; không tự rotate role password đã tồn tại hoặc dùng local_owner cho Core/tool. Không DDL/superuser cho runtime. Migration runner cập nhật quyền metadata để Core/tool kiểm compatibility.

<a id="local-api"></a>
### Auth và Business API local

04/11/2026 — Product catalog P01/A17 và document/access P02/A19 đã có, dùng chung Staff/Customer đã đăng nhập, không phụ thuộc assignment. P01 active/search tên-mã/page/snapshot; P02 PUBLIC/current active version/keyset và POST view/download `{}`. PRODUCT_READ120/phút/actor, PRODUCT_DOCUMENT_ACCESS30/phút/actor; access kiểm session/CSRF/publication trước và sau HEAD/sign, ghi audit rồi trả link. Storage nằm ngoài DB transaction, Core vẫn reader-only. Inactive product không ẩn hợp đồng lịch sử; policy giữ applied version. Staff Products UI đã triển khai; [P01](../ui/staff/plans/products/01-catalog-read-api.md)/[P02 contract/test](../ui/staff/plans/products/02-document-access.md). Không đổi schema/dependency; AccessScope thực chỉ PUBLIC/PRIVATE_POLICY.

- Bổ sung 31/10/2026: GET/PATCH /staff/me cho Staff tự đọc/sửa fullName và phone; trường định danh/quyền/phòng ban không được sửa. PATCH kiểm Origin/JSON/custom header/CSRF, giới hạn 30/15 phút/user, khóa user và kiểm lại phiên sau khóa; expectedUpdatedAt chống ghi đè, hồ sơ + audit atomic, phone trùng trả 409. Contract tại docs/ui/staff/account.md; Web đã nối form sửa.

- Prefix /api/v1, health/live + health/ready; Swagger dev có thể tắt, production không cho bật. Strict DTO/class-validator, không tự tin role/ID từ body/header. Lỗi chỉ mã/thông báo công khai + request ID/timestamp, không SQL/exception input; log allowlist metadata. Không cache auth/business hoặc lưu credential vào browser storage.
- Customer POST /auth/login; Staff POST /auth/staff/login; GET /auth/me; POST /auth/logout và /auth/change-password. Không public register/provision/reset/assignment.
- Quyết định MVP 07/11/2026: Customer/Staff dùng tài khoản được cấp sẵn; không yêu cầu tự đăng ký hoặc tích hợp cấp tài khoản từ phát hành hợp đồng. Chức năng auth/phiên vẫn do Core sở hữu, không Agent.
- Password mới bcrypt cost 12, salt tự sinh, tối thiểu 6 ký tự/tối đa 72 byte UTF-8, không trim/cắt ngầm. Verifier scrypt cũ chỉ để tương thích/nâng hash khi biết đúng password, không reset password đã đổi; legacy trên 72 byte giữ tới khi chủ động đổi.
- Session và CSRF token độc lập 32 byte random, DB chỉ hash. Cookie host-only HttpOnly/SameSite=Lax/Path=/api/v1, Secure khi production, TTL tuyệt đối 8 giờ. Login xoay phiên, logout thu hồi; self-change kiểm password cũ, khóa user và recheck session/hash, thu hồi mọi phiên rồi cấp phiên mới/tắt lời nhắc trong cùng transaction.
- Request ghi có Origin allowlist/JSON/X-Auth-Request, logout/change thêm X-CSRF-Token. CORS không thay auth/CSRF. Login limit DB 60/phút/socket IP + 10/15 phút/email, 5 password sai tạm khóa 15 phút; change limit 10/15 phút/user. Không trust X-Forwarded-For cho actor/IP.
- Customer GET /customers/me đọc own profile và Staff contact; Staff GET /staff/customers (page/pageSize) và /staff/customers/:id chỉ lọc active assignment. Role sai 403, ngoài quyền/không tồn tại detail cùng 404, query lạ/UUID sai 400. Response allowlist không có citizenId/hash/token/audit metadata.
- Read dùng RepeatableRead snapshot cho actor/status/assignment/data và list/count. Quyền đã commit có hiệu lực ở request kế tiếp; request đang mở có thể hoàn tất theo snapshot cũ. Customer chưa gán có UNASSIGNED; Staff bị khóa/tạm khóa thì STAFF_UNAVAILABLE và contact=null. Staff active vẫn xem Customer khóa nếu còn assignment; Customer khóa không tự đọc được.

<a id="local-admin"></a>
### Operator và quản trị local

- Entry riêng apps/core/src/admin/main.ts; UI HTML/CSS/JS ở apps/core/admin-ui, cùng origin 127.0.0.1:4100. Thay đề xuất React để không thêm workspace/dependencies hoặc đưa admin vào bundle Next. Chạy theo [hướng dẫn mục 5](../operations/getting-started.md#admin-tool).
- Operator local-operator là danh tính riêng, password bootstrap random/hash ở file private, không nằm trong business.users. Cookie li_ops_session HttpOnly/SameSite=Strict/Path=/ops/v1, TTL 30 phút memory; restart mất phiên. Host/Origin loopback, CSRF/JSON/custom header cho POST, CSP và không CORS bên ngoài. Login limit DB 10/15 phút/operator+socket, mutation 60/phút/session.
- Auto-code STF-/CUS- từ MAX số hiện có dưới advisory lock. User/profile/assignment/audit atomic. UUID requestId theo operator dùng advisory lock và audit SUCCESS chống trùng; retry trả 409, không replay password. Create/reset password chỉ trả một lần.
- Khóa/mở khóa/reset dùng expectedUpdatedAt + user row lock; stale 409. Khóa/mở khóa đều revoke sessions; reset đổi bcrypt, bật nhắc, giữ ACTIVE/LOCKED và không ép đổi lần đầu.
- Gán/chuyển/gỡ khóa user liên quan theo thứ tự ID; expectedVersion và partial index giữ một active. Staff/Customer phải active khi gán mới, Staff không tạm khóa; gỡ vẫn được khi Customer khóa. History + version + audit cùng transaction; Staff cũ mất quyền sau commit.
- Tool chỉ target local, credential admin_runtime qua stdin, kiểm schema compatibility; không tự mở RDS hoặc thêm public admin API. RDS/cloud cần yêu cầu riêng sau.

### Chuẩn hóa Policy ngày 30/10/2026

Theo yêu cầu người dùng, model InsurancePolicy và enum PolicyStatus thay tên Contract; bảng business.insurance_policies được đổi tên bằng migration thứ tư 202610300001_rename_insurance_policies. Quan hệ Prisma ở CustomerProfile/InsuranceProduct là policies. Giữ policy_number/policy_id/linked_policy_id và các FK hiện hữu; rename giữ dữ liệu và quyền trên bảng. Ba migration trước giữ nguyên; hiện runtime dùng tới migration thứ mười 202611050002_ticket_status_notifications và kiểm compatibility theo baseline hiện tại. Staff Policy/PDF đã có API/FE; Customer ownership API/PDF đã có trong main 05/11, đường dẫn UI dùng /policies.

### Realtime dữ liệu local

Đã có native WebSocket `/api/v1/realtime` cho invalidation account/profile/active assignment. Web dùng cookie phiên hiện tại, Origin allowlist; Core kiểm lại phiên và đọc snapshot RepeatableRead đúng scope. So sánh hash snapshot mỗi 2 giây, chỉ phát ready/invalidate/session-expired, không gửi payload Private; Web tải lại REST theo quyền. Có heartbeat, reconnect/backoff và giới hạn kết nối local. Nginx proxy Upgrade tại cùng path để cookie Path=/api/v1 được gửi đúng.

Đây là cơ chế đối chiếu định kỳ local qua WebSocket, chưa phải pipeline push theo commit/outbox, chưa benchmark production hoặc đồng bộ chat/Ticket/notification. Không quyết định queue/transport Core–Agent hay backend checkpoint. Không dùng channel này để ghi nghiệp vụ. Kiểm tra `node --test apps/core/test/realtime.test.cjs apps/core/test/http-foundation.test.cjs` sau build: 6 test pass; E2E qua gateway xác nhận profile synthetic tự cập nhật và không có payload hồ sơ trong frame.

### Baseline Web và tiến độ UI — 30/10/2026

Web dùng Next App Router/React/Tailwind 4 prefix `tw:`. Ngày 31/10/2026 đã chuyển toàn bộ style Web sang Tailwind theo yêu cầu người dùng, bỏ staff-workspace.css và các UI rules legacy trong globals.css; globals chỉ giữ import/font/theme. Quy ước duy trì ở apps/web/AGENTS.md. Login hai role và Staff workspace theo UI người dùng cung cấp, font Lexend tự host. Staff fullscreen, UI tiếng Anh; Customers list/detail riêng với policy làm vùng chính, account menu hai hành động và Personal information/Security cùng style. Customer Home/Products/Policies/PDF và shell/menu đã có trong main 05/11; profile vẫn chỉ đọc.

`/staff` redirect `/staff/customers`; group `/staff/(workspace)` giữ layout cho customers/inbox/policies/tickets và detail IDs. Page markers đăng ký route, nội dung lấy pathname/params/query trong workspace. Shared layout giữ socket khi chuyển route trong group; `/account` là entry riêng cho cả role. URL không cấp quyền, Core xác minh mỗi request. [Routes](../ui/staff/plans/00-staff-contract.md#điều-hướng) và [checklist tiến độ/gap](../ui/implementation-status.md) là tham chiếu trạng thái.

API đã nối: auth/session/password/logout, `GET /customers/me`, `GET /staff/customers` với page/pageSize/search và detail theo assignment. Source search từ 31/10 còn hỗ trợ fullName/accountCode/email/phone. Quyết định A ngày 13/11 chỉ giữ fullName/accountCode; bỏ email/phone trong Core filter/Swagger và Web placeholder theo CU01/CU02, chưa triển khai thay đổi. Giữ search literal, trim/tối đa 100 ký tự, không phân biệt hoa thường; lọc/count cùng snapshot trước phân trang, Web giữ bộ lọc trong URL và có Try again tại lỗi list/detail. Staff policy/document APIs đã bổ sung ở mục cập nhật 31/10 bên dưới; Customer owner policy/PDF đã có; tạo Ticket từ Agent và tích hợp Staff Copilot còn kế hoạch riêng; TK01–TK05 Staff Ticket read/Accept/UI/notification đã có; producer tạo/xác nhận từ Agent còn I07; Product API/UI, chat I01–I06 và handoff notifications đã có. Khung UI cho các phần đó không được coi là hoàn thành nghiệp vụ. Không còn preview hoặc fixture thành công Ticket/Claim; thao tác chưa có Core giữ disabled.

WebSocket invalidation local đã nêu ở trên chỉ phục vụ dữ liệu hiện có. Profile/list không refetch theo focus, dùng ready/invalidate và refresh nền để giữ nội dung; AuthScreen kiểm phiên nền khi focus/visible và lần kiểm gần nhất đã quá cửa sổ 30 giây (tối ưu 03/11); sự kiện được gộp khi request đang chạy. Initial/manual retry/invalidate/session-expired bỏ qua cửa sổ, ready chỉ áp freshness; expiry trong lúc pending có một lần kiểm tiếp để không bỏ sót. Đây không phải cache HTTP/auth phía Core và không có polling auth định kỳ. Xem Account trong tài liệu Staff. Quyền bị thu hồi được kiểm lại qua REST và xóa dữ liệu trên 401/403/404. Không coi snapshot 2 giây là cam kết độ trễ hay kiến trúc production đã duyệt.

Bổ sung 31/10/2026: Staff có API list/detail hợp đồng và catalog tài liệu theo active assignment; catalog dùng phiên bản ghim trong benefitsSnapshot.documents. Không trả storage key hoặc URL. Xem [contract](../ui/staff/plans/05-policies-contract.md).

31/10: Core PoliciesModule đã nối AWS SDK S3 với MinIO local để kiểm metadata và cấp signed GET URL view/download, readonly reader volume; ownership/assignment/phiên bản áp dụng và CSRF do Core kiểm. Staff Web nhúng PDF gốc, thông tin DB ở phần riêng; không trích xuất/OCR. Customer access đã có trong main 05/11; cloud không thuộc baseline này.

31/10: seed-dev đã tích hợp seed sản phẩm/policy/document/version/PDF synthetic sau migration và storage-init. Seed giữ advisory transaction lock, dùng admin_runtime + storage-writer; PDF ổn định có checksum và upload create-only, metadata DB atomic. Object đã upload khi DB rollback được tái sử dụng ở lần chạy lại; không xóa/ghi đè object khác. Public runtime không có CLI/font seed hoặc writer credential. Xem Getting Started 7.4.

## Ngoại lệ dữ liệu Private

Ngày 03/11/2026 người dùng cho phép lưu Git [bản hợp đồng đầy đủ đã khử định danh, có dữ liệu demo](../../data/private/manulife-demo-full-v1/README.md). Đây không phải dữ liệu sinh hoàn toàn giả lập; corpus chưa được duyệt và chưa nạp retrieval. Ranh giới quyền/phiên bản Core vẫn áp dụng.

## Cập nhật Ticket notification — 05/11/2026

TK05 mở rộng CHECK Notification.kind/typed target bằng migration thứ9, không thêm model. Outbox claim cả Conversation/Ticket với lease/retry/DLQ; notification dedup theo event/recipient, current assignment+Ticket recipient ở consumer/API/WS. A27/A28 dùng target CONVERSATION hoặc TICKET. WS Ticket chỉ eventId/type, không resource ID/private preview; FE REST resync/catch-up. Browser hai tab thật kiểm status/notification/read, không suy SLA từ một event synthetic. Producer TICKET_CREATED/immutable confirmation I07 vẫn chưa triển khai; xem [TK05](../ui/staff/plans/tickets/05-notification-events.md).

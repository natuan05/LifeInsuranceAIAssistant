# Việc 03 — Các phase triển khai Inbox

Ngày **03/11/2026**. **I01–I06 đã triển khai/kiểm chứng 04/11/2026; I07/C01 Copilot chưa implement.** Enum chat CLOSED đã loại ở migration trước; I01 là migration foundation riêng. [Spec chính](inbox/00-inbox-spec.md) · [API](00-staff-contract.md#api-theo-chức-năng) · [Kế hoạch chung](../../../project/next-steps.md).

## Truy vết data model và vị trí code theo phase

| Phase sở hữu | Bảng/dữ liệu chính và thao tác | Code cần rà từ root repo | Mức ảnh hưởng khi sửa |
| --- | --- | --- | --- |
| [I01 — Model, quyền và migration Inbox](inbox/01-model-permissions.md) | staff_assignments + customer_profiles + staff_profiles (Đọc); conversations + conversation_handoffs (Đọc); messages (Đọc); conversations + conversation_handoffs (Create/request/Accept/revoke ghi); messages + conversations (Append ghi, không sửa/xóa nội dung cũ); conversation_command_receipts (Thêm hoặc đọc để replay) | [apps/core/prisma/schema.prisma](<../../../../apps/core/prisma/schema.prisma>); [apps/core/prisma/migrations/](<../../../../apps/core/prisma/migrations>) | Cao — Generated client, mọi writer Conversation/Message |
| [I02 — Read API nhóm khách, danh sách cuộc và request metadata](inbox/02-inbox-read-api.md) | staff_assignments + customer_profiles + staff_profiles (Đọc); conversations + conversation_handoffs (Đọc) | [apps/core/src/conversations/controllers/staff-inbox.controller.ts](<../../../../apps/core/src/conversations/controllers/staff-inbox.controller.ts>); [apps/core/src/conversations/services/staff-inbox.service.ts](<../../../../apps/core/src/conversations/services/staff-inbox.service.ts>) | Cao — Inbox accordion/search/filter |
| [I03 — Customer entry, handoff, Accept và toàn bộ lịch sử](inbox/03-handoff-transcript.md) | staff_assignments + customer_profiles + staff_profiles (Đọc); conversations + conversation_handoffs (Đọc); messages (Đọc); conversations + conversation_handoffs (Create/request/Accept/revoke ghi); messages + conversations (Append ghi, không sửa/xóa nội dung cũ); conversation_command_receipts (Thêm hoặc đọc để replay); outbox_events (Thêm trong transaction nguồn; worker cập nhật trạng thái/lease) | [apps/core/src/conversations/controllers/customer-conversation.controller.ts](<../../../../apps/core/src/conversations/controllers/customer-conversation.controller.ts>); [apps/core/src/conversations/services/conversation-entry.service.ts](<../../../../apps/core/src/conversations/services/conversation-entry.service.ts>) | Cao — Customer chat và consent |
| [I04 — Giao diện Inbox Staff, accordion và chat cuộn](inbox/04-staff-inbox-ui.md) | staff_assignments + customer_profiles + staff_profiles (Đọc); conversations + conversation_handoffs (Đọc); messages (Đọc); conversations + conversation_handoffs (Ghi gián tiếp qua Accept I03) | [apps/web/src/components/staff-inbox.tsx](<../../../../apps/web/src/components/staff-inbox.tsx>); [apps/web/src/components/staff-inbox-directory.tsx](<../../../../apps/web/src/components/staff-inbox-directory.tsx>) | Trung bình — Staff shell và tab policy lookup |
| [I05 — Gửi tin chống trùng và giao diện Customer hai đầu](inbox/05-messaging-customer.md) | staff_assignments + customer_profiles + staff_profiles (Đọc); conversations + conversation_handoffs (Đọc); messages (Đọc); messages + conversations (Append ghi, không sửa/xóa nội dung cũ); conversation_command_receipts (Thêm hoặc đọc để replay); outbox_events (Thêm trong transaction nguồn; worker cập nhật trạng thái/lease) | [apps/core/src/conversations/services/conversation-sending.service.ts](<../../../../apps/core/src/conversations/services/conversation-sending.service.ts>); [apps/core/src/conversations/services/conversation-message.service.ts](<../../../../apps/core/src/conversations/services/conversation-message.service.ts>) | Cao — Staff/Customer send |
| [I06 — Realtime, outbox, thông báo handoff và thu hồi quyền](inbox/06-realtime-routing.md) | staff_assignments + customer_profiles + staff_profiles (Đọc); conversations + conversation_handoffs (Đọc); messages (Đọc); outbox_events (Thêm trong transaction nguồn; worker cập nhật trạng thái/lease); notifications (Consumer thêm handoff notification); messages + conversations (Append ghi, không sửa/xóa nội dung cũ) | [apps/core/src/outbox/services/outbox-dispatcher.service.ts](<../../../../apps/core/src/outbox/services/outbox-dispatcher.service.ts>); [apps/core/src/conversations/services/conversation-event.service.ts](<../../../../apps/core/src/conversations/services/conversation-event.service.ts>) | Cao — Chat và Ticket event consumer |

## 1. Quyết định đã chốt

**Chat mới sau Staff — quyết định 14/11/2026.** Cuộc cũ theo trạng thái và allowedActions hiện hành. Customer chọn New AI chat để mở cuộc mới có thread/context riêng. UI/send/realtime và source Copilot kiểm đúng conversation/grant, callback hoặc event cuộc cũ không gắn sang cuộc mới. New AI chat/create đã có, kiểm tích hợp Agent/Core còn P. [Quyết định chuẩn](../../../specifications/Agent_Design.md#new-ai-chat-after-staff).

- All / Requests / Active. AI_ACTIVE nằm trong All, không có filter riêng cho AI, Closed hoặc New.
- Bỏ toàn bộ counts/badge/tổng số và A07 summary; lazy load bằng hasMore/nextCursor.
- Thiết kế 23/11 đưa AI_ACTIVE vào All, cho Staff phụ trách xem toàn bộ transcript Customer-facing của cuộc đủ quyền ngay từ đầu, kể cả trong Requests.
- Staff lấy quyền gửi bằng Takeover ở AI_ACTIVE hoặc bằng Accept ở PENDING_HANDOFF. Direct giữ provenance từ lúc tạo.
- Tên/mã khách trong accordion; tiêu đề/thời gian từng cuộc giống danh sách chat, không CHT/preview/số cuộc ở bản đầu.
- ConversationStatus đã bỏ CLOSED qua migration 202611030001_remove_conversation_closed; TicketStatus.CLOSED giữ nguyên. Legacy Customer Support về AI_ACTIVE/controller NULL, audit giữ trạng thái/controller cũ, không tạo grant; Copilot CLOSED chưa review sẽ chặn migration.
- Handoff/Direct/Accept không tự tạo Ticket; Ticket do Agent gợi ý, Customer xác nhận rồi Core tạo riêng.

## 2. Điều đã chốt khác với implementation

I01–I06 đã triển khai luồng cũ: Direct hoặc Customer request + Accept mới mở transcript. Bảng phase, checklist hoàn thành và API E bên dưới ghi baseline runtime. Phần 6 ghi công việc còn P theo thiết kế 23/11.

[Inbox plan](inbox/00-inbox-spec.md) giữ nghiệp vụ/UX và spec tổng. File này là chỉ mục và contract chung; schema/API/thuật toán/test chi tiết nằm ở phase sở hữu bên dưới. Khi thay contract phải cập nhật phase sở hữu, spec tổng và API map, không giữ hai DTO khác nhau. SRS/model nguồn giữ để truy vết; [source review](../../../project/source-review.md#quyết-định-inbox-và-quyền-chat--03112026) ghi khác biệt.

Các thiết kế kỹ thuật mới là **phương án đề xuất để review**, chưa phải code/schema/endpoint đang chạy hoặc phê duyệt ADR Agent/cloud. Khi bắt đầu phase, rà code và migration mới kể từ mốc này, chốt gate của phase trước phần code phụ thuộc. Lượt này chỉ viết tài liệu, không seed/chạy migration/thêm dependency/đổi credential.

## 3. Chia phần triển khai theo thứ tự

| Phần | Nội dung tài liệu cần viết trước | Kết quả triển khai sau review | Gate |
| --- | --- | --- | --- |
| [I01 — Model/quyền](inbox/01-model-permissions.md) | Provenance, consent/acceptance, audience, sequence, receipt, migration | Policy/query chung và schema có constraints | Không tự grant legacy; TicketStatus giữ nguyên |
| [I02 — Read API](inbox/02-inbox-read-api.md) | A08/A09 groups/lazy/search/cursor, DTO không counts | API request metadata đúng quyền | AI riêng không lộ; pending A10 luôn deny |
| [I03 — Handoff/history](inbox/03-handoff-transcript.md) | Customer tạo AI/Direct/request, A11 Accept, A10 history, fence/reconcile | Request có nguồn thật, Accept/transcript đúng gate | Trước commit không đọc; sau commit gồm tin AI trước chuyển giao |
| [I04 — Staff UI](inbox/04-staff-inbox-ui.md) | All/Requests/Active, accordion, Accept, chat cuộn/mobile/focus/URL | UI với Core thật; composer chưa gửi | Không fixture quyền giả, không F5, không bảng metadata thay chat |
| [I05 — Send/Customer](inbox/05-messaging-customer.md) | A12/send/reconcile và UI Customer hai đầu | Chat Staff–Customer qua REST thật | Timeout không trùng, nháp/sequence/quyền đúng |
| [I06 — Realtime/routing](inbox/06-realtime-routing.md) | I06-A tin SYSTEM sau Accept; I06-B outbox local, recipient, reconnect/catch-up, notification handoff | Tin tiếp nhận bền vững và Inbox cập nhật liên tục | Retry Accept chỉ một SYSTEM; pending không lộ transcript |
| [I07 — Ticket riêng](tickets/06-agent-confirmation.md) | Draft/confirmation/create/list/accept, liên kết Inbox | Ticket độc lập, sau khi có contract Agent cần thiết | Ticket không mở quyền transcript; Copilot ngoài bộ phase |

**Đã có bảy file triển khai; I01–I06 hoàn tất; I07 và C01 Copilot còn kế hoạch.** Làm theo I01 → I02 → I03 → I04 → I05 → I06; I07 là nhánh nghiệp vụ tiếp theo, không là điều kiện để Customer nhờ Staff. Không gộp tất cả thành một thay đổi.

```mermaid
flowchart LR
  D[Enum CLOSED đã loại] --> I01[Model và quyền]
  I01 --> I02[Read API]
  I02 --> I03[Customer entry và Accept/history]
  I03 --> I04[Staff UI]
  I04 --> I05[Send và Customer UI]
  I05 --> I06[Realtime]
  I06 --> I07[Ticket riêng]
```

I01–I03 chưa phải chat UI hoàn chỉnh. I04 là mốc review bố cục/đọc/Accept. I05 chat hai đầu qua REST, cần tải lại vùng dữ liệu cho đến I06. I06 Inbox cập nhật liên tục. Agent sinh câu trả lời thật, checkpoint và Copilot theo CH02/CH03/CP01–CP04; không đánh dấu hoàn thành từ fixture AI hoặc GET history. Read marker đã có source, phần review theo N01/N02.

## 4. Nội dung bắt buộc của kế hoạch I01

- Enum CLOSED đã loại riêng; legacy về AI_ACTIVE/controller NULL có audit và lịch sử giữ nguyên, không có grant. I01 vẫn phải phân loại provenance/consent/acceptance; không dùng trạng thái hiện tại để cấp quyền hàng loạt.
- Thiết kế bằng chứng Customer cho phép chia sẻ toàn bộ lịch sử và Staff Accept; tách actor phụ trách khỏi actor được đọc/điều khiển.
- Provenance Direct vs AI, chặn đổi cờ Direct trên cuộc AI. Audience của Message/SYSTEM/citations và ranh giới Copilot/tool metadata.
- Quyền trước group/list/detail/messages/event và xử lý assignment đổi; không kế thừa acceptance mặc định.
- Schema/index/backfill/compatibility/migration mới và test permission âm/dương; không sửa migration đã apply hoặc xóa DB.
- Chốt thứ tự activity/sequence, không thêm conversationCode/counts chỉ để tô UI.

## 5. Nội dung bắt buộc của kế hoạch I02

- A08 group/lazy và A09 metadata đủ scope; filter all/requests/active, chỉ search tên-mã.
- Request subject/reason/time chỉ từ dữ liệu Customer đã cung cấp/xác nhận chia sẻ; không lấy title/message AI riêng.
- Cursor/hasMore/nextCursor, limit/order/stale response và error envelope; không total/count/statusCounts hoặc endpoint A07.
- Dataset synthetic tự dọn cho kiểm thử, không thêm bootstrap seed cá nhân hoặc yêu cầu người dùng reset dữ liệu.
- A10 phải có deny-before-Accept ngay từ đầu, không mở transcript tạm cho review FE.

## 6. Đặc tả mở rộng quyền đọc và Takeover — FR-006

| Phần | API và vị trí code | Luồng và kiểm thử |
| --- | --- | --- |
| Quyền đọc | A08–A10, `apps/core/src/conversations` (policy, Inbox, transcript và event routing) | Áp quyền trước group/cursor/recipient. Customer chưa phân công: bất kỳ Staff nào cũng có quyền xem transcript Customer-facing từ tin đầu tiên (`canView = true`). Customer đã phân công: chỉ Staff được phân công mới có quyền xem (`canView = true`). Mở xem trước không làm dừng AI và không báo Customer |
| Quyền điều khiển & Takeover | A11 Accept và A14 Takeover (`POST /staff/conversations/:id/takeover`), `apps/core/src/conversations` (command, handoff, send) và điểm tích hợp Agent | Khóa dòng, kiểm version (lệch trả 409), receipt chống trùng, cập nhật controller, tăng `controlVersion` và kích hoạt fence hủy dở agent run cùng transaction. Chèn 1 tin SYSTEM duy nhất vào transcript và mở quyền gửi (`canSend = true`) cho cả hai bên |
| Đánh dấu đã đọc | A13 (`POST /staff/conversations/:id/read`) dùng `ConversationMessageService.markAsRead` | Chỉ cập nhật `readAt` khi Staff có quyền trả lời hiện hành (`canSend = true`). Mở xem view-only (`canView = true, canSend = false`) tuyệt đối không cập nhật `readAt` |
| Phạm vi đổi phân công | Quản trị phân công | Các cơ chế chuyển tuyến và trạng thái chờ phức tạp khi đổi phân công được lược bỏ trong đợt triển khai này |
| UI hai đầu | `apps/web/src/components/staff-inbox.tsx`, `customer-conversations.tsx` và live refresh | Staff xem log và nhận tin đã commit trước khi gửi được. Customer thấy Staff tiếp quản trong cùng cuộc. Kiểm reload/reconnect, nháp/cursor và xóa dữ liệu khi mất quyền |

Đặc tả chi tiết và các ca nghiệm thu: xem [00-inbox-spec.md](inbox/00-inbox-spec.md#4-quyền-và-hành-vi-trạng-thái) và [03-handoff-transcript.md](inbox/03-handoff-transcript.md).

## 7. Những điểm kỹ thuật còn mở

Các file phase đã đưa ra phương án cụ thể. I03 đã áp dụng: AI dừng từ request commit; chưa có Staff/Staff khóa trả409 không tạo request vô chủ; reassignment thu hồi grant cũ và cần Customer xác nhận mới; Direct cũ ngừng gửi, có thể tạo Direct mới hoặc xin chuyển lịch sử qua request mới; legacy chưa chứng minh giữ LEGACY_REVIEW. I04 Staff UI và I05 send/Customer UI đã nối; I06 realtime đã có; Ticket TK01–TK05 read/Accept/UI/consumer đã có; I07 producer còn P.

## 8. Checklist

- [x] Ghi quyết định All/Requests/Active, không counts, không Closed cho chat đích.
- [x] Chốt đọc toàn bộ lịch sử theo phân công trước Accept/Takeover.
- [ ] Triển khai, kiểm thử và cập nhật API E/P theo mục 6.
- [x] Tách Ticket khỏi handoff, giữ đúng schema runtime/đích migration.
- [x] Đồng bộ spec chính và tài liệu liên quan; đã migration I01 và read API I02; I04 UI Inbox đã nối.
- [x] Viết bảy file phase có API/luồng/vị trí triển khai/test và checkpoint.
- [x] Review và triển khai I01, migration/policy/service tests đã pass. Các đề xuất cho endpoint/UI sau vẫn cần chốt trong phase sở hữu.
- [x] Implement/nghiệm thu I01 model/quyền/legacy/receipt/sequence/revocation.
- [x] Implement/nghiệm thu I02 groups/lazy/request metadata/search/cursor, không counts và không pending transcript.
- [x] Implement/nghiệm thu I03 Customer entry/consent/request/Accept/history/lookup.
- [x] I04 Staff Inbox: search/accordion/Accept/chat cuộn, browser mock và gateway E2E thật.
- [x] I05 send/reconcile và Customer UI qua REST thật.
- [x] I06-A: tin SYSTEM tiếp nhận lưu cùng transaction Accept; retry không trùng, không báo thành công trước commit.
- [x] I06-B: realtime/outbox/notification/catch-up và thu hồi quyền.
- [ ] C01: [Copilot riêng cho Staff](08-copilot-contract.md#c01--kế-hoạch-ai-copilot-riêng-cho-staff), chốt Core–Agent/checkpoint trước triển khai panel tra cứu/giải thích/tóm tắt; không soạn nháp Customer hoặc Use draft.
- [ ] Mở phạm vi/nghiệm thu I07 riêng, không chờ Ticket để dùng chat Staff.

## 9. Contract kỹ thuật dùng chung — đề xuất

### 9.1. HTTP và validation

Prefix `/api/v1`, session cookie và role/resource kiểm bởi Core từng request. GET/response ghi `Cache-Control: no-store`. Ghi: JSON, Origin allowlist, `X-Auth-Request: 1`, `X-CSRF-Token`; CSRF lấy từ session memory, không gọi `/auth/me` trước mỗi tin nhắn. Giữ auth refresh 30 giây đã hoàn thiện.

Dùng `AuthService.me(request,tx)`/`authorizeWrite(request,tx)` hiện có, thêm lock/recheck theo nghiệp vụ. UUID/unknown fields/limit kiểm chặt; không lấy actor/senderType/audience/staff grant từ body. Thời gian ISO UTC; sequence bigint trả chuỗi, controlVersion integer không âm. Text render an toàn, SQL bind parameter; không serialize raw Prisma entity.

### 9.2. Lỗi

Giữ `{statusCode,code,message,requestId,timestamp}`. Error code mới cần allowlist/error class tại `apps/core/src/http/http-foundation.ts`, không lộ SQL/validator value.

| HTTP/code đề xuất | Ý nghĩa và xử lý |
| --- | --- |
| 400 VALIDATION_ERROR / BAD_REQUEST / INVALID_CURSOR | DTO/cursor lỗi hoặc không khớp query; cho reset vùng danh sách |
| 401 UNAUTHORIZED | Clear Private/nháp và về đúng login |
| 403 FORBIDDEN / CSRF_INVALID | Sai role/điều kiện ghi; không tự gửi lại mutation |
| 404 NOT_FOUND | Không tồn tại/không đủ gate cùng envelope; clear vùng Private |
| 409 STALE_CONVERSATION | Revalidate metadata, giữ nháp, không tự lặp action |
| 409 IDEMPOTENCY_CONFLICT | Cùng key khác payload; không đổi key để né |
| 409 STAFF_UNAVAILABLE / ROUTING_CHANGED | Customer chưa có Staff hoặc assignment đổi; giữ nội dung |
| 409 HANDOFF_ALREADY_PENDING / ALREADY_ACCEPTED | Trùng action mới; cùng receipt hợp lệ trả replay |
| 429 RATE_LIMITED | Retry-After, không retry vòng lặp |
| 503 SERVICE_UNAVAILABLE | Retry đọc tại vùng, mutation timeout phải reconcile |

Chỉ trả conflict sau gate resource, không tiết lộ trạng thái AI riêng qua 409. Logs/audit không chứa content/query tên khách/token/tool payload/signed URL.

### 9.3. Idempotency và cursor

I01 sở hữu receipt/locks; I03 áp dụng create/request/Accept; I05 send; I07 Ticket. Unique actor+operation+UUID key; hash canonical DTO gồm expectedVersion gốc. Cùng key/payload trả resource đã commit sau recheck quyền; khác payload 409. Replay không check version gốc để chạy lại action, không lặp audit/outbox/message; mất quyền không phát lại response Private cached. Receipt chỉ resource reference/hash/minimal result. Timeout retry **cùng key và payload gốc**, không tạo action mới.

Cursor versioned base64url đề xuất, binding actor/resource/query/sort và keyset cuối, decode tối đa 2 KB và kiểm shape. Opaque không là mã hóa hoặc token cấp quyền; mọi page kiểm policy. Không cần thêm secret cursor để thay authorization. Tập tĩnh phải đủ/không trùng; tập live revalidate đầu danh sách/dedup khi thay đổi, không hứa snapshot xuyên nhiều request. Cursor/transcript/signed URL không lưu URL app/localStorage.

### 9.4. Test và vận hành

Tách unit, PostgreSQL integration, HTTP Core, browser mock network và E2E hai context thật. HTTP pass không là browser E2E; browser mock pass không chứng minh DB/outbox. Test Nest harness mới chạy trong test container, không mở Core/Web trên host theo cách một số test cũ đang dùng. Playwright/lint/typecheck/build runner được chạy host, ứng dụng ở Docker gateway.

Test fixtures synthetic gắn runId, dọn đúng ID/FK tự tạo; không seed bootstrap/personal data vào tài liệu chung, không reset DB/volume. DOM/network/log, screenshot/video/trace tắt. Nếu cần artifact kết quả chỉ một JSON tổng hợp rồi dọn sau khi báo chat, không Markdown report.

Lệnh hiện có: `npm run lint`, `npm run typecheck`, Docker build service đã đổi, browser scripts Account/Customers/Policies khi phạm vi ảnh hưởng. I01/I02/I03 tests/harness đã chạy được và có kết quả tại file phase; I04 đã có browser mock và gateway integration; I05 đã có send/browser/gateway tests; I06 đã có Core/browser/gateway tests; I07/Ticket còn cần thêm tests khi triển khai. Mỗi phase cập nhật Swagger/API map E/P và checklist đúng mức chứng minh.

### 9.5. Harness kiểm thử đã có từ I01

Đã bổ sung target `test` từ migrator trong `apps/core/Dockerfile` (dev dependencies + generated client + build), service `core-tests` chỉ thuộc Compose profile `tests`. Test harness đọc credential cần thiết từ volume readonly qua helper test trong container, không in secret hoặc xuất file host; không nhận toàn bộ `.env`/MinIO writer credentials.

HTTP test có thể khởi tạo Nest trên loopback của **test container**, requests từ cùng container và đóng app/client trong finally. PostgreSQL integration dùng actor/fixture IDs riêng, không dùng tài khoản team để đổi password/assignment. Migration test dùng schema test có prefix/ID được xác minh và cleanup riêng qua Docker PostgreSQL socket theo cách test migration hiện có, không mở HTTP server host. Tất cả helper mới phải dùng lâu dài trong test suite, không script tạm bỏ quên.

Lệnh **đã chạy được sau I01**: `docker compose --profile tests build core-tests`, rồi `docker compose --profile tests run --rm --no-deps core-tests node --test test/conversation-permissions.test.cjs` (thay đúng test file phase). Stack DB/migration cần sẵn sàng trước; test entrypoint không tự seed bootstrap hoặc rotate credentials. Playwright E2E vẫn nhắm gateway `http://localhost:8080`; test harness tạo/dọn fixtures bằng credential nội bộ, không thêm public test endpoint vào Core runtime.

Test race outbox không được claim event thật của người dùng: test worker nhận allowlist aggregate/event IDs chỉ trong harness, hoặc dùng DB test cô lập. Khác biệt test hook không đi vào public API/production routing. Cleanup chỉ ID/schema tạo trong run, dừng khi không chứng minh ownership; không xóa rộng dữ liệu/log/volumes.

**I04 đã nối** Staff Inbox/accordion/request/Accept và transcript cuộn bằng API thật. I05 public send và Customer chat UI đã nối qua REST. I06 realtime local đã hoàn tất; tiếp theo review C01 Copilot/I07 theo phạm vi người dùng chọn.

**Hiện trạng:** I04/I05 đã triển khai. I06-A SYSTEM và I06-B realtime đã triển khai; Copilot C01 là mốc riêng đã có kế hoạch trong S05, không tạo Ticket hoặc gửi trả lời khách tự động. Phạm vi Copilot chỉ Staff, chưa mở đợt sửa giao diện Customer.

## API và routes của chức năng

Bảng truy vết Axx được chuyển từ tài liệu tổng hợp; E/P giữ theo runtime, DTO/quyền/luồng/test chi tiết do các phase của chức năng sở hữu. Không thêm endpoint từ việc gom tài liệu.

| ID | Method/path | Phạm vi |
| --- | --- | --- |
| A08 E | GET /staff/inbox/customers; GET /staff/inbox/customers/:customerId/conversations | Nhóm/lazy list, filter all/requests/active, search tên-mã và cursor. Tab `all` bao gồm cả `AI_ACTIVE` (gắn nhãn đang được AI hỗ trợ). Customer chưa phân công: Staff bất kỳ thấy; Customer đã phân công: chỉ Staff được phân công thấy |
| A09 E | GET /staff/conversations/:conversationId | Metadata cuộc trò chuyện và DTO `allowedActions` tách bạch 4 cờ quyền: `canView`, `canAccept`, `canTakeover`, `canSend` |
| A10 E | GET /staff/conversations/:conversationId/messages | Đọc toàn bộ lịch sử Customer-facing từ tin đầu tiên khi có quyền `canView = true` (Customer chưa phân công hoặc Staff được phân công). Xem trước không làm dừng AI, không báo Customer và không cập nhật mốc đọc |
| A11 E | POST /staff/conversations/:conversationId/accept | Tiếp nhận yêu cầu chuyển giao từ Customer (`PENDING_HANDOFF`). Khóa atomic, cập nhật controller, tăng `controlVersion` và ghi nhận quyền gửi cùng transaction |
| A11 E (reconcile) | GET /staff/conversations/:conversationId/commands/:clientRequestId?operation=ACCEPT_HANDOFF | Receipt chính Staff; recheck current grant, 404 không chứng minh chưa commit |
| A14 E (FR-006) | POST /staff/conversations/:conversationId/takeover | Tiếp quản cuộc chat `AI_ACTIVE`. Body `{clientRequestId, expectedVersion}`, khóa dòng atomic, kiểm tra version (409 nếu lệch), gán controller sang Staff, fence hủy dở agent turn, tăng `controlVersion`, chèn 1 tin SYSTEM tiếp quản, mở quyền gửi cho cả 2 bên |
| A14 E (reconcile) | GET /staff/conversations/:conversationId/commands/:clientRequestId?operation=TAKEOVER_CONVERSATION | Tra cứu receipt takeover theo actorId và clientRequestId |
| A12 E | POST /staff/conversations/:conversationId/messages | clientMessageId/content/expectedVersion; chống trùng và ACK sau commit. Chỉ gửi được khi `canSend = true` |
| A12 E (reconcile) | GET /staff/conversations/:conversationId/messages/by-client-id/:clientMessageId | Tra tin của chính actor sau timeout, không gửi lại bằng key mới |
| A13 E | POST /staff/conversations/:conversationId/read; POST /conversations/:conversationId/read | Hai route dùng chung markAsRead. Core kiểm quyền trả lời hiện hành của Staff (`canSend = true`) trước khi cập nhật `readAt`. Mở xem view-only (`canView = true, canSend = false`) tuyệt đối không cập nhật mốc đọc |

| Route | Trạng thái |
| --- | --- |
| /staff/inbox | All/Requests/Active + accordion/search/lazy — I02/I04/I06 |
| /staff/inbox/:conversationId | Metadata/Accept/transcript/send đúng gate — I03–I06 |

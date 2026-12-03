# Mô hình Dữ liệu & Từ điển Dữ liệu (Data Model & Data Dictionary)

Hệ thống có **35 bảng ứng dụng**, gồm 24 bảng `business`, 1 bảng `rag` và 10 bảng `agent_runtime`. Đối chiếu theo [Prisma schema](../../apps/core/prisma/schema.prisma), [migration Core](../../apps/core/prisma/migrations) và [migration Agent](../../apps/agent/migrations).

> **Mốc lịch sử 16/11/2026.** Prisma có 21 model ứng dụng và 18 migrations tại mốc này. Migration mới nhất khi đó là `202611160004_reconcile_closed_notification_cycles`. Ticket có requestFingerprint và snapshot xác nhận. Notification có chu kỳ/watermark bền vững trong conversation_notification_states. Verify/reset bao phủ schema tại mốc Phase 5. Sáu nhóm/source registry Agent thuộc phạm vi triển khai riêng.

> **Cập nhật local 03/11/2026 — đã migration enum:** ConversationStatus chỉ còn AI_ACTIVE/PENDING_HANDOFF/STAFF_ACTIVE; TicketStatus.CLOSED giữ nguyên. Migration 202611030001_remove_conversation_closed chuyển Customer Support CLOSED cũ về AI_ACTIVE/controller NULL, bảo toàn lịch sử/liên kết/thời gian và audit trạng thái/controller cũ; không tạo consent/Accept/grant. Copilot CLOSED chưa review sẽ chặn migration và rollback. Assignment/assignedStaffId đơn lẻ không đủ quyền xem lịch sử AI: pending chỉ metadata, sau Accept mới toàn bộ transcript Customer-facing trong cuộc đó. Inbox không counts/conversationCode; handoff khác SupportTicket. [Spec](../ui/staff/plans/inbox/00-inbox-spec.md#2-data-model-hiện-có-và-đích-thay-đổi), [quyết định nguồn](../project/source-review.md#quyết-định-inbox-và-quyền-chat--03112026).

> **Mốc lịch sử30/10/2026:** Có17 bảng/4 migrations; sau enum03/11 là5, I01 là6, I06 là7, TK01 là8, TK05 notification constraints là9, mở rộng status notification là10. Staff policy/product/chat/notification APIs đã triển khai thêm sau mốc này; không dùng snapshot cũ đưa chúng về backlog. Dictionary/schema và [tiến độ](../ui/implementation-status.md) phân biệt bảng đã có với API/nghiệp vụ còn P. Nguồn bên dưới giữ truy vết, không sửa tài liệu online.

> Cập nhật local 25/10/2026 theo thống nhất: giữ 16 bảng nguồn và bổ sung bảng 17 `AUTH_SESSIONS` để quản lý phiên đăng nhập. Không dùng bảng `ADMIN_REQUESTS`. Các khác biệt triển khai còn lại được ghi trong [baseline data model](../architecture/overview.md#local-data-model); bản nguồn bên ngoài repo không tự thay đổi.

> **Đã chốt 30/10/2026:** [dữ liệu hợp đồng tối thiểu](Contract_Data_Design.md) giữ `product_id` cho sản phẩm chính, dùng `benefits_snapshot` cho danh sách mã bổ trợ và mức đầy đủ. Chi tiết khác tra qua RAG đúng quyền/phiên bản. Không bổ sung bảng/cột cho portfolio dev; Core read/PDF và seed synthetic đã có, validation thương mại/Agent vẫn theo kế hoạch riêng.

> **Hệ thống:** Enterprise Customer Service AI Agent — Bảo hiểm Nhân thọ (SRS-BHNT)  
> **Cơ sở dữ liệu:** PostgreSQL 16+ tích hợp pgvector. Dữ liệu nghiệp vụ nằm trong `business`, chỉ mục tài liệu trong `rag` và trạng thái xử lý Agent trong `agent_runtime` với role và migration riêng.

> Bổ sung local 03/11/2026: ERD và từ điển CONVERSATIONS dưới đây đã bỏ CLOSED theo Prisma/migration mới; nguồn online cũ từng có giá trị này, không sửa nguồn online.

> Cập nhật local 30/10/2026 theo yêu cầu người dùng: chuẩn hóa InsurancePolicy / INSURANCE_POLICIES / business.insurance_policies, enum PolicyStatus; giữ policy_number, policy_id, linked_policy_id. Áp dụng bằng migration mới 202610300001_rename_insurance_policies, không sửa lịch sử migration hoặc Google Docs nguồn.

---

## Sơ đồ dữ liệu và tích hợp

```mermaid
flowchart LR
    WEB["Web Customer / Staff"] -->|REST theo phiên, WebSocket| CORE["Core API"]
    CORE -->|Đọc và ghi nghiệp vụ| BUSINESS[("PostgreSQL · business")]
    CORE -->|Giao lượt AI| AGENT["Agent"]
    AGENT -->|Business API, phạm vi nguồn, callback| CORE
    AGENT -->|Checkpoint và kết quả lưu bền| RUNTIME[("PostgreSQL · agent_runtime")]
    AGENT -->|Truy xuất theo phạm vi Core cấp| RAG[("PostgreSQL · rag / pgvector")]
    INDEX["Pipeline nạp nguồn được phép"] -->|Nạp chỉ mục theo tài liệu và phiên bản| RAG
    CORE -->|Kiểm quyền và cấp liên kết có hạn| WEB
    WEB -->|Xem hoặc tải PDF qua liên kết được cấp| STORAGE[("Kho PDF · MinIO")]
    BUSINESS -->|Outbox sau commit| DISPATCH["Outbox dispatcher trong Core"]
    DISPATCH -->|Thông báo và cập nhật hội thoại| WEB
```

Core sở hữu dữ liệu nghiệp vụ, quyền truy cập và phiên bản PDF. Agent ghi trạng thái xử lý vào schema riêng và đọc dữ liệu nghiệp vụ qua API của Core. Ticket và outbox cùng được ghi trong giao dịch Core. Xem [bảng quyền đọc và ghi](#41-bảng-writer-và-nơi-chịu-ảnh-hưởng) và [hợp đồng API, sự kiện](../../contracts/README.md).

## I. Sơ đồ Quan hệ Thực thể (Entity Relationship Diagram - ERD)

```mermaid
erDiagram
    USERS ||--o| CUSTOMER_PROFILES : "1-1 (role = CUSTOMER)"
    USERS ||--o| STAFF_PROFILES : "1-1 (role = STAFF)"
    USERS ||--o{ AUDIT_LOGS : "actor_id"
    USERS ||--o{ AUTH_SESSIONS : "user_id"

    STAFF_PROFILES ||--o{ STAFF_ASSIGNMENTS : "staff_id (phụ trách)"
    CUSTOMER_PROFILES ||--o{ STAFF_ASSIGNMENTS : "lịch sử phân công, tối đa một active"
    INSURANCE_PRODUCTS ||--o{ INSURANCE_POLICIES : "product_id"
    CUSTOMER_PROFILES ||--o{ INSURANCE_POLICIES : "customer_id"

    INSURANCE_PRODUCTS ||--o{ DOCUMENTS : "product_id (PDF chung)"
    INSURANCE_POLICIES ||--o{ DOCUMENTS : "policy_id (PDF hợp đồng)"
    CUSTOMER_PROFILES ||--o{ DOCUMENTS : "owner_customer_id"
    DOCUMENTS ||--o{ DOCUMENT_VERSIONS : "document_id"
    CUSTOMER_PROFILES ||--o{ CONVERSATIONS : "customer_id (bắt buộc)"
    STAFF_PROFILES ||--o{ CONVERSATIONS : "assigned_staff_id (Staff được phân công; nullable)"
    INSURANCE_POLICIES ||--o{ CONVERSATIONS : "linked_policy_id"
    CONVERSATIONS ||--o{ CONVERSATIONS : "linked_context_conv_id (Staff Copilot)"

    CONVERSATIONS ||--o{ MESSAGES : "conversation_id"
    USERS ||--o{ MESSAGES : "sender_id"
    CONVERSATIONS ||--o{ SUPPORT_TICKETS : "conversation_id"
    CUSTOMER_PROFILES ||--o{ SUPPORT_TICKETS : "customer_id"
    STAFF_PROFILES ||--o{ SUPPORT_TICKETS : "assigned_staff_id"
    INSURANCE_POLICIES ||--o{ SUPPORT_TICKETS : "policy_id"
    SUPPORT_TICKETS ||--o{ NOTIFICATIONS : "ticket_id"
    CONVERSATIONS ||--o{ NOTIFICATIONS : "conversation_id"
    STAFF_PROFILES ||--o{ NOTIFICATIONS : "recipient_staff_id"
    CUSTOMER_PROFILES ||--o{ NOTIFICATIONS : "recipient_customer_id"
    DOCUMENTS ||..o{ RAG_KNOWLEDGE_CHUNKS : "document_id (Logic FK)"
    INSURANCE_POLICIES ||..o{ RAG_KNOWLEDGE_CHUNKS : "policy_id (Scoped Filter)"
    CUSTOMER_PROFILES ||..o{ RAG_KNOWLEDGE_CHUNKS : "owner_customer_id (Scoped Filter)"

    USERS {
        uuid id PK
        varchar email UK
        varchar phone UK
        varchar password_hash
        varchar role "CUSTOMER | STAFF"
        varchar status "ACTIVE | LOCKED"
        int failed_login_attempts
        timestamptz locked_until
        timestamptz created_at
        timestamptz updated_at
    }
    CUSTOMER_PROFILES {
        uuid user_id PK,FK "REFERENCES users(id)"
        varchar citizen_id UK "CCCD định danh KYC"
        varchar full_name
        date birth "Ngày sinh"
        text address
    }
    STAFF_PROFILES {
        uuid user_id PK,FK "REFERENCES users(id)"
        varchar full_name
        varchar department "Bộ phận CSKH"
    }
    STAFF_ASSIGNMENTS {
        uuid id PK
        uuid staff_id FK "REFERENCES staff_profiles(user_id)"
        uuid customer_id FK,UK "1 Customer chỉ gắn 1 Staff chịu trách nhiệm"
        boolean is_active
        timestamptz assigned_at
    }
    AUTH_SESSIONS {
        uuid id PK
        uuid user_id FK "REFERENCES users(id)"
        char token_hash UK "64 hex; không lưu token gốc"
        char csrf_token_hash "64 hex; không lưu token gốc"
        timestamptz created_at
        timestamptz expires_at
        timestamptz revoked_at "NULL khi chưa thu hồi"
    }
    RATE_LIMIT_BUCKETS {
        varchar client_token PK "Ghép"
        varchar endpoint_group PK "AUTH_LOGIN | AI_CHAT | PDF_DOWNLOAD"
        timestamptz window_start
        int request_count
        timestamptz blocked_until
    }
    AUDIT_LOGS {
        uuid id PK
        uuid actor_id FK "REFERENCES users(id) NULL"
        varchar actor_role "CUSTOMER | STAFF | AI_DELEGATED"
        varchar action
        varchar target_type
        uuid target_id
        jsonb metadata "Redacted logs NFR-002"
        timestamptz created_at
    }
    INSURANCE_PRODUCTS {
        uuid id PK
        varchar product_code UK
        varchar name
        text summary
        boolean is_active
        timestamptz created_at
    }
    INSURANCE_POLICIES {
        uuid id PK
        varchar policy_number UK "Số hợp đồng (HD-2026-08912)"
        uuid customer_id FK "REFERENCES customer_profiles(user_id)"
        uuid product_id FK "Sản phẩm chính: insurance_products(id)"
        varchar status "ACTIVE | LAPSED | MATURED | PENDING"
        numeric premium_amount "Số tiền đóng mỗi kỳ (vd 15tr)"
        varchar payment_frequency "ANNUAL | SEMI_ANNUAL | QUARTERLY | MONTHLY"
        date next_due_date "Ngày đến hạn đóng phí"
        date effective_date "Ngày bắt đầu có hiệu lực"
        date expiry_date "Ngày đáo hạn hợp đồng"
        numeric sum_assured "Mệnh giá bảo vệ"
        jsonb benefits_snapshot "Mã bổ trợ và mức đầy đủ; JSON có schema version"
        timestamptz created_at
    }
    DOCUMENTS {
        uuid id PK
        varchar title
        varchar access_scope "PUBLIC | PRIVATE_POLICY"
        uuid product_id FK "NULL"
        uuid policy_id FK "NULL"
        uuid owner_customer_id FK "REFERENCES customer_profiles(user_id) NULL"
        varchar current_version
        timestamptz created_at
    }
    DOCUMENT_VERSIONS {
        uuid id PK
        uuid document_id FK "REFERENCES documents(id)"
        varchar version_number
        varchar storage_bucket "MinIO hoặc S3 bucket"
        varchar storage_object_key "Presigned URL target"
        varchar checksum_sha256
        boolean is_active
        timestamptz created_at
    }
    CONVERSATIONS ||--o{ CONVERSATION_HANDOFFS : has_requests
    STAFF_ASSIGNMENTS ||--o{ CONVERSATION_HANDOFFS : routes
    USERS ||--o{ CONVERSATION_COMMAND_RECEIPTS : issues
    STAFF_ASSIGNMENTS ||--o{ CONVERSATIONS : direct_provenance
    CONVERSATIONS {
        uuid id PK
        varchar channel_type "CUSTOMER_SUPPORT | STAFF_COPILOT"
        uuid customer_id FK "NOT NULL"
        uuid assigned_staff_id FK "Staff được phân công (nullable)"
        uuid linked_context_conv_id FK "Self-FK cho Staff Copilot Sidebar"
        uuid linked_policy_id FK "NULL"
        varchar status "AI_ACTIVE | PENDING_HANDOFF | STAFF_ACTIVE"
        varchar support_origin "AI | DIRECT | LEGACY_UNKNOWN; Copilot NULL"
        uuid created_by_customer_id "NULL cho legacy/Copilot"
        varchar subject
        uuid direct_assignment_id FK
        int control_version
        bigint next_message_sequence
        timestamptz last_customer_facing_activity_at
        text ai_summary
        jsonb draft_ticket_payload "Lưu nháp trước khi confirm UC-005"
        timestamptz created_at
        timestamptz updated_at
    }
    MESSAGES {
        uuid id PK
        uuid conversation_id FK "REFERENCES conversations(id)"
        varchar sender_type "CUSTOMER | STAFF | AI_AGENT | SYSTEM"
        uuid sender_id FK "REFERENCES users(id) NULL"
        bigint sequence "Unique trong conversation"
        varchar audience "CUSTOMER_VISIBLE | INTERNAL | LEGACY_REVIEW"
        uuid client_message_id "Nullable, chống trùng user intent"
        uuid internal_message_id "Nullable, trusted AI/SYSTEM intent"
        text content
        jsonb citations
        jsonb tool_calls_metadata
        timestamptz created_at
    }
    CONVERSATION_HANDOFFS {
        uuid id PK
        uuid conversation_id FK
        uuid customer_id FK
        uuid assignment_id FK
        uuid recipient_staff_id FK
        varchar state "PENDING | ACCEPTED | REVOKED"
        varchar shared_subject
        varchar shared_reason
        varchar consent_scope
        varchar consent_text_version
        uuid confirmed_by_customer_id
        timestamptz confirmed_at
        uuid accepted_by_staff_id
        timestamptz accepted_at
        timestamptz revoked_at
        varchar revoke_reason
    }
    CONVERSATION_COMMAND_RECEIPTS {
        uuid id PK
        uuid actor_id FK
        varchar operation
        uuid client_request_id
        varchar request_hash
        uuid resource_id
        int result_version
        timestamptz created_at
    }
    SUPPORT_TICKETS {
        uuid id PK
        varchar ticket_code UK
        uuid conversation_id FK "REFERENCES conversations(id)"
        uuid customer_id FK "REFERENCES customer_profiles(user_id) NOT NULL"
        uuid assigned_staff_id FK "REFERENCES staff_profiles(user_id) NULL"
        uuid policy_id FK "NULL"
        varchar title
        text ai_summary
        jsonb extracted_details
        varchar status "OPEN | ASSIGNED | IN_PROGRESS | RESOLVED | CLOSED"
        int version "TK01: NOT NULL DEFAULT 0; >= 0"
        varchar idempotency_key UK "Chống tạo trùng NFR-005"
        uuid source_draft_id FK,UK "NULL"
        jsonb confirmed_content "NULL; snapshot schemaVersion=1"
        varchar request_fingerprint "NULL legacy; SHA-256 cho request mới"
        timestamptz confirmed_at
        timestamptz created_at
    }
    CUSTOMER_PROFILES ||--o{ TICKET_DRAFTS : customer_id
    CONVERSATIONS o|--o{ TICKET_DRAFTS : conversation_id
    INSURANCE_POLICIES o|--o{ TICKET_DRAFTS : policy_id
    TICKET_DRAFTS o|--o| SUPPORT_TICKETS : source_draft_id
    MESSAGES o|--o{ TICKET_DRAFTS : source_message_id
    TICKET_DRAFTS {
        uuid id PK
        uuid conversation_id FK "NULL"
        uuid customer_id FK
        uuid policy_id FK "NULL"
        int version "DEFAULT 1, >=1"
        varchar title
        text description
        varchar state "DRAFT | CONFIRMED | EXPIRED | SUPERSEDED"
        varchar payload_hash "NULL"
        jsonb handoff_payload "NULL, Agent draft"
        uuid source_message_id FK "NULL"
        uuid source_event_id "NULL"
        int source_action_index "NULL"
        timestamptz expires_at
        timestamptz created_at
        timestamptz updated_at
    }
    OUTBOX_EVENTS {
        uuid id PK
        varchar aggregate_type "TICKET | CONVERSATION"
        uuid aggregate_id
        varchar event_type "TICKET_COMMITTED | HANDOFF_REQUESTED"
        jsonb payload
        varchar status "PENDING | PROCESSING | PUBLISHED | FAILED_DLQ"
        int retry_count
        timestamptz next_attempt_at
        text last_error
        varchar lease_owner "NULL; I06 claim owner"
        timestamptz lease_expires_at "NULL; I06 recovery"
        timestamptz created_at
    }
    NOTIFICATIONS {
        uuid id PK
        uuid recipient_staff_id FK "REFERENCES staff_profiles(user_id)"
        uuid ticket_id FK "NULL"
        uuid conversation_id FK "NULL"
        varchar title
        varchar kind "NULL legacy | HANDOFF_REQUESTED | TICKET_CREATED | TICKET_ACCEPTED | TICKET_STATUS_CHANGED"
        text body
        boolean is_read
        varchar dedup_key UK "Chống gửi trùng ADR-CLOUD-003"
        timestamptz delivered_at
        timestamptz created_at
    }
    RAG_KNOWLEDGE_CHUNKS {
        uuid id PK
        uuid document_id "Logic FK sang documents"
        varchar document_version
        int chunk_index
        text content
        vector embedding
        varchar access_scope "PUBLIC | PRIVATE_POLICY"
        uuid product_id
        uuid policy_id
        uuid owner_customer_id
        int page_number
        jsonb metadata
    }
```

---

## II. Từ điển Dữ liệu Chi tiết (Data Dictionary)

### Bảng 1: `USERS`
> **Mục đích:** Lưu trữ tài khoản đăng nhập, mật khẩu mã hóa và trạng thái bảo mật của Khách hàng và Nhân viên (FR-001, NFR-001).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh duy nhất toàn hệ thống, tự động sinh `gen_random_uuid()`. |
| **account_code** | VARCHAR(32) | UK, NOT NULL | Mã tài khoản do Core cấp; Customer/Staff search và UI dùng chung, không dùng làm session actor. |
| **email** | VARCHAR(254) | UK, NOT NULL | Email đăng nhập; ví dụ synthetic `anh.customer@dev.example.invalid`, không cho tự sửa qua Staff/Customer profile PATCH. |
| **phone** | VARCHAR(20) | UK, NULLable | Thông tin liên hệ; hồ sơ cho phép null, xung đột unique trả lỗi an toàn. Không mặc định có OTP/login bằng phone. |
| **password_hash** | VARCHAR(255) | NOT NULL | Mật khẩu băm bảo mật (Argon2id hoặc Bcrypt). Tuyệt đối không lưu plain-text. |
| **role** | VARCHAR(20) | CHECK | Vai trò người dùng trong hệ thống: `'CUSTOMER'` (Khách hàng) hoặc `'STAFF'` (Nhân viên). |
| **status** | VARCHAR(20) | DEFAULT `'ACTIVE'` | Trạng thái tài khoản: `'ACTIVE'` (hoạt động) hoặc `'LOCKED'` (bị tạm khóa). |
| **failed_login_attempts** | INT | DEFAULT 0 | Số lần nhập sai mật khẩu liên tiếp (0 đến 10). Tự động reset về 0 khi đăng nhập thành công. |
| **locked_until** | TIMESTAMPTZ | NULLable | Thời điểm hết hạn khóa tài khoản (bị khóa tạm thời khi nhập sai quá số lần quy định). |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm khởi tạo tài khoản trên hệ thống. |
| **updated_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm cập nhật thông tin tài khoản gần nhất. |

---

### Bảng 2: `CUSTOMER_PROFILES`

**Projection liên hệ 14/11/2026.** Staff mặc định nhận email/phone đã che, Hiện/Ẩn dùng API reauthorize riêng trường và audit metadata. Chức năng đọc/projection dùng dữ liệu gốc hiện có, DTO/API reveal còn P trong CU01/CU02. policyNumber trong InsurancePolicy hiển thị đầy đủ theo scope đã duyệt riêng. [Policy liên hệ](../data/configuration-and-data.md#staff-contact-reveal), [số hợp đồng](../data/configuration-and-data.md#staff-policy-number).
> **Mục đích:** Hồ sơ định danh cá nhân và thông tin KYC pháp lý của khách hàng tham gia bảo hiểm (FR-002, NFR-002).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **user_id** | UUID | PK, FK composite với role, RESTRICT | Hồ sơ 1:1 với User có role CUSTOMER; không cascade xóa tài khoản/hợp đồng/lịch sử. |
| **role** | UserRole | NOT NULL, default CUSTOMER | Cùng user_id tham chiếu User(id,role), giữ phân biệt Customer/Staff. |
| **citizen_id** | VARCHAR(20) | UK, NULLable | Định danh pháp lý nếu có; không thuộc search Staff Customers/Policy Lookup hiện hành, không tự thêm vào DTO. |
| **full_name** | VARCHAR(255) | NOT NULL | Họ và tên đầy đủ có dấu của khách hàng (vd: Nguyễn Văn An). |
| **birth** | DATE | NULLable | Ngày sinh date-only; thiếu dữ liệu giữ null, không tự suy ngày sinh từ PDF. |
| **address** | TEXT | NULLable | Địa chỉ thường trú hoặc địa chỉ liên lạc nhận hồ sơ giấy tờ. |
| **assignment_version** | INT | NOT NULL, default 0 | Routing fence khi phân công đổi; không dùng làm version sửa hồ sơ Customer. Customer chỉ xem hồ sơ theo PF01. |

---

### Bảng 3: `STAFF_PROFILES`
> **Mục đích:** Hồ sơ nhân viên tư vấn và chuyên viên chăm sóc khách hàng (FR-002).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **user_id** | UUID | PK, FK composite với role, RESTRICT | Hồ sơ 1:1 với User có role STAFF; không cascade xóa assignment/notification/Ticket. |
| **role** | UserRole | NOT NULL, default STAFF | Cùng user_id tham chiếu User(id,role). |
| **full_name** | VARCHAR(255) | NOT NULL | Họ và tên đầy đủ của nhân viên CSKH (vd: Trần Thị Mai). |
| **department** | VARCHAR(100) | NULLable | Bộ phận do vận hành quản lý; Staff self PATCH không được sửa. |

---

### Bảng 4: `STAFF_ASSIGNMENTS`
> **Mục đích:** Lưu lịch sử phân công: một Customer có nhiều assignment theo thời gian, tối đa một assignment active. Không đồng nhất quan hệ phân công với grant đọc chat AI (FR-003, NFR-001).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh bản ghi phân công. |
| **staff_id** | UUID | FK, NOT NULL | Tham chiếu tới `staff_profiles(user_id)`: Nhân viên được giao quản lý khách. |
| **customer_id** | UUID | FK, NOT NULL; partial unique khi active | Tham chiếu CustomerProfile; giữ được nhiều row lịch sử, unique active thực thi bằng SQL migration, không UNIQUE toàn cột. |
| **is_active** | BOOLEAN | DEFAULT `TRUE` | Trạng thái phân công còn hiệu lực hay đã bàn giao. |
| **assigned_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm bắt đầu phân công quản lý. |
| **ended_at** | TIMESTAMPTZ | NULLable | Mốc kết thúc phân công; đổi assignment phải revoke grant Direct/handoff cũ theo transaction. |
| **operator_id** | VARCHAR(100) | NOT NULL | Operator thực hiện, không lấy identity từ LLM hoặc body Customer. |

---

### Bảng 5: `RATE_LIMIT_BUCKETS`
> **Mục đích:** Quản lý giới hạn tần suất gọi API theo Token Bucket, bảo vệ chống brute-force và lạm dụng gọi AI Agent / tải PDF.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **client_token** | VARCHAR(255) | PK (Ghép) | Định danh đối tượng: `'user:uuid'` đã xác thực; sự kiện hệ thống dùng định danh dịch vụ riêng. |
| **endpoint_group** | VARCHAR(50) | PK (Ghép) | Nhóm API bị giới hạn: `'AUTH_LOGIN'`, `'AI_CHAT'`, `'PDF_DOWNLOAD'`. |
| **window_start** | TIMESTAMPTZ | NOT NULL | Thời điểm bắt đầu tính cửa sổ thời gian giới hạn. |
| **request_count** | INT | DEFAULT 1 | Số lượng request đã thực hiện trong cửa sổ hiện tại. |
| **blocked_until** | TIMESTAMPTZ | NULLable | Thời điểm mở khóa nếu client bị tạm khóa do spam quá ngưỡng quy định. |

---

### Bảng 6: `AUDIT_LOGS`
> **Mục đích:** Nhật ký kiểm toán truy vết các hành vi nhạy cảm (xem hợp đồng, tải PDF, đăng nhập sai), tuân thủ NFR-002 và NFR-008.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã bản ghi nhật ký. |
| **actor_id** | UUID | FK, NULLable | Người thực hiện hành động (tham chiếu `users(id)`); NULL chỉ với sự kiện do hệ thống tạo. |
| **actor_role** | VARCHAR(50) | NOT NULL | Vai trò khi thao tác: `'CUSTOMER'`, `'STAFF'`, `'AI_DELEGATED'`. |
| **action** | VARCHAR(100) | NOT NULL | Tên hành vi: `'LOGIN_LOCKED'`, `'VIEW_POLICY'`, `'DOWNLOAD_PDF'`, `'CREATE_TICKET'`... |
| **target_type** | VARCHAR(100) | NULLable | Loại đối tượng đích bị tác động (vd: `'POLICY'`, `'TICKET'`, `'DOCUMENT'`). |
| **target_id** | UUID | NULLable | Mã định danh của đối tượng đích. |
| **metadata** | JSONB | NULLable | Dữ liệu ngữ cảnh đi kèm (IP, User-Agent, lý do). Đã che giấu (redacted) thông tin nhạy cảm theo NFR-002. |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm chính xác xảy ra hành vi. |

---

### Bảng 7: `INSURANCE_PRODUCTS`
> **Mục đích:** Danh mục các gói sản phẩm bảo hiểm chung do công ty cung cấp ra thị trường (thông tin công khai - FR-004, FR-008).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh gói sản phẩm bảo hiểm. |
| **product_code** | VARCHAR(50) | UK, NOT NULL | Mã sản phẩm kinh doanh duy nhất (vd: `'PRD_AN_KHANG_01'`, `'PRD_CARE_PLUS'`). |
| **name** | VARCHAR(255) | NOT NULL | Tên thương mại của gói bảo hiểm (vd: `'Bảo hiểm An Khang Hạnh Phúc'`). |
| **summary** | TEXT | NULLable | Tóm tắt quyền lợi chung trên tài liệu công khai để AI trả lời Customer và Staff. |
| **is_active** | BOOLEAN | DEFAULT `TRUE` | Trạng thái mở bán: `true` (đang kinh doanh), `false` (tạm dừng). |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Ngày sản phẩm được đưa lên hệ thống. |

---

### Bảng 8: `INSURANCE_POLICIES`
> **Mục đích:** Hợp đồng bảo hiểm cá nhân đã ký kết giữa khách hàng và công ty, bảo đảm quyền lợi pháp lý (FR-005, FR-008, UC-007).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh duy nhất của hợp đồng. |
| **policy_number** | VARCHAR(100) | UK, NOT NULL | Số hợp đồng chính thức để tra cứu (vd: `'HD-2026-08912'`). |
| **customer_id** | UUID | FK, NOT NULL | Tham chiếu `customer_profiles(user_id)`: Khách hàng đứng tên chủ sở hữu hợp đồng. |
| **product_id** | UUID | FK, NOT NULL | Tham chiếu `insurance_products(id)`: Sản phẩm chính của hợp đồng. |
| **status** | VARCHAR(50) | CHECK | Trạng thái: `'ACTIVE'` (hiệu lực), `'LAPSED'` (mất hiệu lực vì trễ phí), `'MATURED'` (đáo hạn), `'PENDING'` (chờ duyệt). |
| **premium_amount** | NUMERIC(15,2) | NULLable | Số tiền đóng phí định kỳ mỗi đợt (vd: 15.000.000 VNĐ). |
| **payment_frequency** | VARCHAR(50) | NULLable | Chu kỳ đóng phí: `'ANNUAL'` (năm), `'SEMI_ANNUAL'` (nửa năm), `'QUARTERLY'` (quý), `'MONTHLY'` (tháng). |
| **next_due_date** | DATE | NULLable | Ngày đến hạn đóng phí kỳ tiếp theo (để AI tra cứu nhắc nhở khách). |
| **effective_date** | DATE | NULLable | Ngày hợp đồng chính thức bắt đầu có hiệu lực bảo vệ. |
| **expiry_date** | DATE | NULLable | Ngày kết thúc hợp đồng / ngày đáo hạn nhận tiền tích lũy. |
| **sum_assured** | NUMERIC(15,2) | NULLable | Số tiền bảo hiểm (mệnh giá bảo vệ tối đa khi có sự kiện bảo hiểm xảy ra, vd: 1 tỷ VNĐ). |
| **benefits_snapshot** | JSONB | NULLable | Theo quyết định 30/10/2026: `schemaVersion`, `riders` là danh sách `product_code` bổ trợ không trùng, `ridersComplete` xác nhận danh sách đầy đủ. JSON thiếu/cũ không đồng nghĩa không có bổ trợ; Core kiểm tra mã danh mục khi nhập. |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm khởi tạo hợp đồng. |

---

### Bảng 9: `DOCUMENTS`
> **Mục đích:** Quản lý siêu dữ liệu và phạm vi bảo mật của các tài liệu file PDF trong hệ thống (ADR-DATA-002, NFR-007).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh tài liệu. |
| **title** | VARCHAR(255) | NOT NULL | Tên hiển thị tài liệu (vd: `'Quy tắc điều khoản chung 2026'`, `'Hợp đồng điện tử ký số HD-08912'`). |
| **access_scope** | VARCHAR(50) | CHECK | Phạm vi bảo mật: `'PUBLIC'` (công khai), `'PRIVATE_POLICY'` (hợp đồng cá nhân riêng tư). |
| **product_id** | UUID | FK, NULLable | Tham chiếu `insurance_products(id)` nếu là file tài liệu giới thiệu sản phẩm chung. |
| **policy_id** | UUID | FK, NULLable | Tham chiếu `insurance_policies(id)` nếu là file hợp đồng bảo hiểm cá nhân. |
| **owner_customer_id** | UUID | FK, NULLable | Tham chiếu `customer_profiles(user_id)`: Chủ sở hữu file (dùng để Core Backend kiểm tra quyền tải). |
| **current_version** | VARCHAR(20) | NULLable, FK composite | Publication hiện tại, FK (id,current_version) → DocumentVersion(document_id,version_number); không default hoặc MAX(version). Policy áp dụng version qua binding riêng, không tự nâng theo publication. |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Ngày tạo bản ghi tài liệu. |

---

### Bảng 10: `DOCUMENT_VERSIONS`
> **Mục đích:** Quản lý phiên bản vật lý của file PDF trên Object Storage (MinIO/S3), phục vụ tạo Presigned URL và kiểm tra toàn vẹn (ADR-DATA-002, NFR-007).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã phiên bản file. |
| **document_id** | UUID | FK, NOT NULL | Tham chiếu `documents(id)`: Thuộc tài liệu nào. |
| **version_number** | VARCHAR(20) | NOT NULL | Số hiệu phiên bản (vd: `'v1.0'`, `'v1.1'`). |
| **storage_bucket** | VARCHAR(100) | NOT NULL | Tên bucket lưu trữ trên MinIO/S3 (vd: `'insurance-docs-bucket'`). |
| **storage_object_key** | TEXT | NOT NULL | Đường dẫn định danh file trên Cloud Storage (vd: `'contracts/2026/HD_08912.pdf'`) để sinh Presigned URL. |
| **checksum_sha256** | VARCHAR(64) | NOT NULL | Dấu vân tay SHA-256 (64 ký tự hex) bảo đảm file không bị can thiệp sửa đổi và tránh nạp trùng RAG. |
| **is_active** | BOOLEAN | DEFAULT `TRUE` | Phiên bản này có đang được sử dụng chính thức không. |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm tải file lên Cloud Storage. |

---

### Bảng 11: `CONVERSATIONS`

**Quyết định chat mới 14/11/2026.** New AI chat tạo Conversation riêng qua create/receipt hiện có. Cuộc cũ giữ origin/handoff và quyền đọc/gửi theo policy hiện hành. Context/checkpoint gắn đúng conversation, grant của cuộc cũ không mở cuộc AI mới. Quyết định này dùng ba trạng thái chat đã có, không yêu cầu DDL Close hoặc metadata kết thúc. [Nghiệp vụ chuẩn](Agent_Design.md#new-ai-chat-after-staff).
> **Mục đích:** Quản lý phiên tương tác, chu trình chuyển giao giữa AI Bot và Nhân viên CSKH (FR-004, FR-005, FR-006, FR-007, UC-005, UC-006).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh phiên hội thoại. |
| **channel_type** | VARCHAR(50) | CHECK | Loại kênh: `'CUSTOMER_SUPPORT'` (Customer đã đăng nhập), `'STAFF_COPILOT'` (sidebar trợ lý AI). |
| **customer_id** | UUID | FK, NOT NULL | Tham chiếu `customer_profiles(user_id)`; bắt buộc NOT NULL. |
| **assigned_staff_id** | UUID | FK, NULLable | Staff tiếp quản phiên chat (Staff tiếp nhận phiên chat của Customer). |
| **linked_context_conv_id** | UUID | Self-FK, NULLable | Neo hội thoại Staff Copilot Sidebar vào ID cuộc chat chính để AI nắm bối cảnh hỗ trợ nhân viên (FR-007). |
| **linked_policy_id** | UUID | FK, NULLable | Tham chiếu `insurance_policies(id)` nếu cuộc chat xoay quanh hợp đồng cụ thể. |
| **status** | VARCHAR(50) | CHECK | Trạng thái: `'AI_ACTIVE'` (chat bot), `'PENDING_HANDOFF'` (chờ người nhận), `'STAFF_ACTIVE'` (nhân viên đang chat). Local đã bỏ CLOSED khỏi enum chat ngày 03/11/2026; không thay trạng thái Ticket. |
| **ai_summary** | TEXT | NULLable | Đoạn văn tóm tắt toàn bộ cuộc trao đổi do AI tự động tổng hợp sau khi hoàn tất. |
| **draft_ticket_payload** | JSONB | NULLable | Bản nháp thông tin Ticket do AI soạn trước, lưu tạm trong phiên trước khi khách xác nhận tạo Ticket (UC-005). |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm mở phiên chat. |
| **updated_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm có tin nhắn mới nhất trong phiên. |

---

### Bảng 12: `MESSAGES`

**Lưu lịch sử MVP — A đã chốt 14/11/2026.** Conversation/Message được giữ để xem lại, chưa đặt TTL/job tự xóa theo thời gian. API history vẫn lọc quyền và audience/cursor như contract hiện hành. Notification có retention 30 ngày riêng, checkpoint/biên nhận/kết quả Agent giữ trong MVP theo A ngày 14/11, log/audit/cache và production còn theo review. [Chính sách chuẩn](../data/configuration-and-data.md#mvp-chat-history-retention).
> **Mục đích:** Lưu trữ nội dung chi tiết từng tin nhắn qua lại trong phòng chat, kèm nguồn trích dẫn tài liệu của AI (FR-011, NFR-003).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh tin nhắn. |
| **conversation_id** | UUID | FK, NOT NULL, RESTRICT | Tham chiếu `conversations(id)`; không cascade xóa lịch sử Message khi xóa Conversation. |
| **sender_type** | VARCHAR(50) | CHECK | Người gửi: `'CUSTOMER'`, `'STAFF'`, `'AI_AGENT'`, hoặc `'SYSTEM'`. |
| **sender_id** | UUID | FK, NULLable | Tham chiếu `users(id)`. NULL nếu do AI Bot hoặc hệ thống tự động sinh. |
| **content** | TEXT | NOT NULL | Nội dung tin nhắn bằng văn bản thuần hoặc định dạng Markdown. |
| **citations** | JSONB | NULLable | Danh sách trích dẫn nguồn RAG mà AI dựa vào để trả lời (tên tài liệu, trang, đoạn trích) theo NFR-003. |
| **tool_calls_metadata** | JSONB | NULLable | Nhật ký Function Calling của AI (tên tool đã gọi, tham số và kết quả trả về từ Core Backend). |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm tin nhắn được gửi đi. |

---

### Bảng 13: `SUPPORT_TICKETS`
> **Mục đích:** Phiếu nghiệp vụ riêng của Customer qua form thủ công hoặc draft Agent được review/xác nhận theo Core. Source có API/draft/snapshot cơ bản, validation và nội dung bàn giao đầy đủ tiếp tục theo I07/T01/T02. Handoff/Accept dùng ConversationHandoff, Ticket có lifecycle riêng (FR-009, FR-010, UC-005, NFR-005).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh duy nhất của Ticket. |
| **ticket_code** | VARCHAR(50) | UK, NOT NULL | Mã phiếu nghiệp vụ ngắn gọn cho con người đọc (vd: `'TK-202610-0042'`) hiển thị cho khách tra cứu (UC-005). |
| **conversation_id** | UUID | FK, NULLable | Phiên chat gốc đã sinh ra Ticket này. |
| **customer_id** | UUID | FK, NOT NULL | Tham chiếu `customer_profiles(user_id)`; bắt buộc NOT NULL. |
| **assigned_staff_id** | UUID | FK, NULLable | Staff chịu trách nhiệm tiếp nhận và xử lý Ticket. |
| **policy_id** | UUID | FK, NULLable | Hợp đồng bảo hiểm cụ thể mà khách đang cần giải quyết vấn đề. |
| **title** | VARCHAR(255) | NOT NULL | Tiêu đề yêu cầu hỗ trợ (vd: `'Thắc mắc thủ tục chi trả bồi thường viện phí phẫu thuật'`). |
| **ai_summary** | TEXT | NULLable | Đoạn tóm tắt vấn đề của khách do AI viết để Staff mở ra đọc nhanh 10 giây nắm bối cảnh (FR-012). |
| **extracted_details** | JSONB | NULLable | Dữ liệu bóc tách có cấu trúc (loại viện phí, số tiền, ngày nằm viện...) dùng để điền form hoặc lọc báo cáo. |
| **status** | VARCHAR(50) | CHECK | Trạng thái: `'OPEN'` (mới tạo), `'ASSIGNED'` (đã phân công), `'IN_PROGRESS'` (đang xử lý), `'RESOLVED'`, `'CLOSED'`. |
| **idempotency_key** | VARCHAR(255) | UK, NOT NULL | Khóa chống tạo trùng Ticket khi người dùng click liên tục hoặc mạng retry (NFR-005). |
| **version** | INTEGER | NOT NULL DEFAULT 0, CHECK >=0 | TK01: token concurrency cho Ticket; legacy backfill0, không là bằng chứng consent/content đã xác nhận. Mutation TK03 sẽ increment atomic. |
| **confirmed_at** | TIMESTAMPTZ(3) | NOT NULL, Core ghi | Thời điểm xác nhận do Core ghi trong workflow tạo Ticket. |
| **source_draft_id** | UUID | UNIQUE, nullable, FK ticket_drafts(id), RESTRICT | Draft nguồn của Ticket, manual/legacy có thể null. |
| **confirmed_content** | JSONB | nullable | Snapshot cơ bản schemaVersion=1: source, title/description/policyId/policyNumber, contentHash, confirmedAt, draftId/draftVersion/textVersion. Core ghi trong transaction tạo; immutable qua API. Sáu nhóm summary/nguồn Agent tiếp tục theo I07. |
| **request_fingerprint** | VARCHAR(64) | nullable, CHECK null hoặc SHA-256 hex | Phase 2: hash actor + operation + input tạo Ticket đã chuẩn hóa; request mới bắt buộc có. Legacy giữ null, không backfill bằng nội dung hiện tại. |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm bản ghi được ghi bền vững vào cơ sở dữ liệu. |

---

### Bảng 14: `OUTBOX_EVENTS`
> **Mục đích:** Hiện thực hóa Transactional Outbox Pattern: Lưu sự kiện bất đồng bộ cùng transaction với Ticket, chống mất thông báo (ADR-CLOUD-003, NFR-005).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh sự kiện. |
| **aggregate_type** | VARCHAR(50) | NOT NULL | Loại đối tượng phát sinh sự kiện: `'TICKET'` hoặc `'CONVERSATION'`. |
| **aggregate_id** | UUID | NOT NULL | Mã ID của đối tượng phát sinh sự kiện (`ticket_id` hoặc `conversation_id`). |
| **event_type** | VARCHAR(100) | NOT NULL | Nguồn tham chiếu dùng TICKET_COMMITTED/HANDOFF_REQUESTED. Runtime TK05 dùng aggregateType=TICKET với TICKET_CREATED (consumer, producer I07 chưa có) và TICKET_ACCEPTED (TK03 emitter), payload schemaVersion/version; handoff giữ HANDOFF_REQUESTED. |
| **payload** | JSONB | NOT NULL | Metadata allowlist để Worker recheck DB/quyền; chat I06 chỉ schemaVersion/controlVersion/requestId nếu cần. Không chép content, tên khách, summary Private hoặc signed URL. |
| **status** | VARCHAR(50) | CHECK | Trạng thái gửi: `'PENDING'` (chờ worker), `'PROCESSING'` (đang gửi), `'PUBLISHED'` (thành công), `'FAILED_DLQ'` (lỗi vào hàng đợi chết). |
| **retry_count** | INT | DEFAULT 0 | Số lần thử gửi lại khi gặp lỗi mạng kết nối. |
| **next_attempt_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm cho phép Worker thử gửi lại lần tiếp theo. |
| **last_error** | TEXT | NULLable | Mã lỗi an toàn; I06 chỉ DISPATCH_FAILED, không raw SQL/content/secret. |
| **lease_owner** | VARCHAR(100) | NULLable | I06: worker sở hữu claim; chỉ owner còn hợp lệ được renew/mark. |
| **lease_expires_at** | TIMESTAMPTZ | NULLable | I06: lease30s, renew10s; reclaim khi hết hạn để phục hồi sau crash. |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Thời điểm ghi sự kiện vào Outbox. |

---

### Bảng 15: `NOTIFICATIONS`

**N01/N02:** Notification retention 30 ngày cho cả hai role/read-unread; cleanup khi khởi động và mỗi 24 giờ. Message.readAt độc lập Notification.isRead. Chu kỳ unread và watermark lưu trong conversation_notification_states; event MESSAGE_COMMITTED v2 xác định message/sequence hoặc mốc đọc. Đọc chuông không kết thúc chu kỳ; retry không tái bật unread và không đổi created_at.

> **Mục đích:** Lưu thông báo in-app hiển thị trên icon quả chuông (🔔) cho nhân viên CSKH (FR-013, NFR-006, ADR-CLOUD-003).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh thông báo. |
| **recipient_staff_id** | UUID | FK, NULLable | Tham chiếu staff_profiles(user_id); CHECK đúng một recipient Staff hoặc Customer. |
| **recipient_customer_id** | UUID | FK, NULLable | Tham chiếu customer_profiles(user_id); Customer owner của event theo N01/N02. |
| **ticket_id** | UUID | FK, NULLable | Tham chiếu `support_tickets(id)` nếu thông báo liên quan đến Ticket (click mở ticket). |
| **conversation_id** | UUID | FK, NULLable | Tham chiếu `conversations(id)` nếu thông báo liên quan đến cuộc chat cần tiếp nhận. |
| **title** | VARCHAR(255) | NOT NULL | Tiêu đề thông báo ngắn gọn (vd: `'Yêu cầu hỗ trợ mới: #TK-0042'`). |
| **kind** | VARCHAR(50) | NULLable, CHECK | HANDOFF_REQUESTED, TICKET_CREATED/TICKET_ACCEPTED/TICKET_STATUS_CHANGED cho Staff; STAFF_ACCEPTED_HANDOFF, SUPPORT_TICKET_CREATED, STAFF_MESSAGE_UNREAD cho Customer; CUSTOMER_MESSAGE_UNREAD cho Staff. Typed target và recipient theo migration 202611080001/202611090001. |
| **body** | TEXT | NULLable | Handoff I06 để null; title generic, không preview AI/private chat. |
| **is_read** | BOOLEAN | DEFAULT `FALSE` | Trạng thái đọc: `false` (chưa đọc, hiện chấm đỏ), `true` (đã click xem). |
| **dedup_key** | VARCHAR(255) | UK, NOT NULL | Khóa chống trùng (Idempotent Consumer) bảo đảm dù Worker retry thì nhân viên chỉ nhận 1 thông báo duy nhất. |
| **delivered_at** | TIMESTAMPTZ | NULLable | Chưa ghi delivery ACK ở I06; PUBLISHED của outbox không chứng minh client đã nhận/đọc. |
| **created_at** | TIMESTAMPTZ | DEFAULT `NOW()` | Mốc keyset notification cùng id, không lấy delivered_at làm thời gian sắp xếp. |

---

### Bảng 16: `RAG_KNOWLEDGE_CHUNKS`
> **Mục đích:** Kho tri thức RAG (schema `rag`) cho PostgreSQL full-text search + pgvector + RRF. Embedding MVP đã chốt gemini-embedding-2, 1536 chiều ngày 13/11/2026. Cấu hình index và nghiệm thu chất lượng/hiệu năng tiếp tục theo G4. Bảng đã có, pipeline/indexer/retrieval chưa được nghiệm thu từ baseline application. Prisma app dùng `Unsupported("public.vector")`. Profile MVP yêu cầu kiểm identity model/version/config và vector 1536 chiều ở cả lúc index lẫn query. Thay đổi schema/index vật lý được review riêng theo nhu cầu triển khai.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa & Nghiệp vụ chi tiết |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK | Mã định danh đoạn chunk vector. |
| **document_id** | UUID | Logic FK, NOT NULL | Khóa ngoại logic sang `business.documents(id)`. Không dùng FK vật lý để bảo đảm độc lập giữa 2 schema. |
| **document_version** | VARCHAR(20) | NOT NULL | Phiên bản của tài liệu lúc cắt chunk; luôn truy xuất theo cặp document/version Core cấp, không tự đổi sang current version. |
| **chunk_index** | INT | NOT NULL | Số thứ tự đoạn trong tài liệu (0, 1, 2...) để ghép lại văn bản khi cần. |
| **content** | TEXT | NOT NULL | Nội dung nguồn của chunk; cỡ chunk/overlap cần đo, không cố định từ ví dụ nguồn. Metadata prefix phục vụ tìm kiếm được giữ riêng, không coi là nguyên văn trích dẫn. |
| **embedding** | VECTOR | Index | Tọa độ không gian (vector) để đo tương đồng Cosine. |
| **access_scope** | VARCHAR(50) | CHECK | Phạm vi bảo mật: `'PUBLIC'`, `'PRIVATE_POLICY'`. Dùng để Pre-filter trước khi tìm vector (NFR-002). |
| **product_id** | UUID | NULLable | Mã sản phẩm nếu là chunk của tài liệu sản phẩm chung. |
| **policy_id** | UUID | NULLable | Mã hợp đồng nếu là chunk của hợp đồng cá nhân. |
| **owner_customer_id** | UUID | NULLable | ID khách hàng sở hữu (Core Backend lọc chỉ khách này hoặc Staff phụ trách mới được tìm kiếm). |
| **page_number** | INT | NULLable | Trang số mấy trong file PDF gốc, dùng để AI đính kèm trích dẫn citations. |
| **metadata** | JSONB | NULLable | Baseline chưa ép schema JSON. Task 7 đặc tả parent/child, section key, vị trí trang/anchor, explicit references/trạng thái phân giải, cảnh báo nguồn và corpus/model/config version; xem phần III. |

---

### Bảng 17: `AUTH_SESSIONS`

**Mục đích:** Quản lý phiên đăng nhập của Staff/Customer trong schema `business`. Một user có thể có nhiều phiên. Hỗ trợ thu hồi phiên khi logout, khóa tài khoản hoặc reset mật khẩu; không yêu cầu OTP hay ép đổi mật khẩu lần đầu.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Ý nghĩa |
| :--- | :--- | :--- | :--- |
| **id** | UUID | PK, DEFAULT `gen_random_uuid()` | Định danh phiên. |
| **user_id** | UUID | NOT NULL, FK → `business.users(id)`, ON DELETE RESTRICT | User sở hữu phiên. |
| **token_hash** | CHAR(64) | NOT NULL, UNIQUE, CHECK 64 ký tự hex thường | Hash token phiên; không lưu token gốc. |
| **csrf_token_hash** | CHAR(64) | NOT NULL, CHECK 64 ký tự hex thường | Hash token CSRF; không lưu token gốc. |
| **created_at** | TIMESTAMPTZ(3) | NOT NULL, DEFAULT `NOW()` | Thời điểm tạo phiên. |
| **expires_at** | TIMESTAMPTZ(3) | NOT NULL, CHECK `expires_at > created_at` | Hạn sử dụng phiên, do Core xác định. |
| **revoked_at** | TIMESTAMPTZ(3) | NULLable | Thời điểm thu hồi; NULL nghĩa chưa thu hồi. |

Index: UNIQUE `token_hash`, index `(user_id, revoked_at)` và index `expires_at`.

Phiên chỉ hợp lệ khi chưa hết hạn, chưa bị thu hồi và tài khoản còn được phép đăng nhập. Kiểm tra này và việc thu hồi phiên thuộc Core API; hiện đã có cấu trúc bảng, chưa triển khai luồng auth. Thời hạn phiên/cookie sẽ chốt khi làm auth. Không ghi token gốc vào log hoặc tài liệu.

### Bổ sung local I01 cho bảng 11 và 12 — 04/11/2026

| Bảng/cột | Kiểu/ràng buộc thực tế | Ý nghĩa |
| --- | --- | --- |
| conversations.support_origin | SupportOrigin nullable chỉ cho Copilot | AI/DIRECT/LEGACY_UNKNOWN; provenance bất biến |
| conversations.created_by_customer_id | UUID nullable | AI/Direct bằng customer_id; legacy/Copilot null, không giả chứng cứ |
| conversations.subject | varchar(180) nullable | AI subject riêng không xuất cho Staff pending |
| conversations.direct_assignment_id | Composite FK với customer_id | Đúng lần phân công lúc tạo Direct, không tự sống lại khi gán lại cùng Staff |
| conversations.control_version | integer >=0, default0 | Fence cho request/Accept/reassignment; không tăng theo message |
| conversations.next_message_sequence | bigint >=0, default0 | Counter cấp sequence trong cùng lock/transaction append |
| conversations.last_customer_facing_activity_at | timestamptz(3) nullable | Chỉ activity CUSTOMER_VISIBLE, không tool/Copilot |
| messages.sequence | bigint >0, unique(conversation_id,sequence) | Legacy backfill ổn định created_at/id, không sửa nội dung |
| messages.audience | MessageAudience NOT NULL | CUSTOMER_VISIBLE/INTERNAL/LEGACY_REVIEW; Copilot bắt buộc INTERNAL |
| messages.client_message_id | UUID nullable, unique với conversation_id/sender_id | Chỉ user sender CUSTOMER/STAFF; không body tự chọn actor |
| messages.internal_message_id | UUID nullable, unique với conversation_id | Trusted AI/SYSTEM chống trùng không giả Customer actor |

Một message không có cả hai command key. Audience/sequence không có default suy đoán cho writer cũ; writer mới phải ghi rõ. Legacy chưa review không hiện transcript, phân loại lại cần migration/tool có audit riêng. Callback auth bắt buộc cho service append/receipt replay; chưa có public API cho browser gọi các service này trực tiếp.

### Bảng 18: `CONVERSATION_HANDOFFS`

Local I01, không là SupportTicket. Prisma `ConversationHandoff`, bảng `business.conversation_handoffs`.

| Cột | Type/ràng buộc | Ý nghĩa |
| --- | --- | --- |
| id | UUID PK, gen_random_uuid | ID request |
| conversation_id, customer_id | UUID NOT NULL, composite FK conversations(id,customer_id) | Yêu cầu đúng Customer/cuộc |
| assignment_id, recipient_staff_id | UUID NOT NULL; composite FK cùng customer_id sang staff_assignments(id,customer_id,staff_id) | Recipient thuộc đúng assignment |
| state | HandoffState NOT NULL, default PENDING | PENDING/ACCEPTED/REVOKED, không status chat |
| shared_subject, shared_reason | varchar(180) NOT NULL/nonblank; varchar(1000) nullable | Metadata Customer đồng ý chia sẻ |
| consent_scope, consent_text_version | varchar(64/50) NOT NULL | ENTIRE_CUSTOMER_VISIBLE_CONVERSATION, handoff-v1 |
| confirmed_by_customer_id, confirmed_at | UUID bằng customer_id; timestamptz(3) default now | Bằng chứng actor/thời điểm server |
| accepted_by_staff_id, accepted_at | Cùng null hoặc đúng recipient/time >=confirmed_at | ACCEPTED bắt buộc có, PENDING không có |
| revoked_at, revoke_reason | Có khi và chỉ khi REVOKED, time không trước confirmation/acceptance | Giữ chứng cứ sau revoke |

Partial unique một state PENDING/ACCEPTED cho mỗi conversation. Consent fields/provenance bất biến; acceptance đã ghi không được sửa/xóa khi revoke, record REVOKED không mở lại. Index recipient/assignment/state/time/id và conversation/state. Grant chỉ khi state/assignment/user/control đúng policy; ghi được record DB không thay việc Customer xác nhận/Staff Accept qua workflow I03.

### Bảng 19: `CONVERSATION_COMMAND_RECEIPTS`

Local I01, Prisma `ConversationCommandReceipt`, bảng `business.conversation_command_receipts`.

| Cột | Type/ràng buộc | Ý nghĩa |
| --- | --- | --- |
| id | UUID PK, gen_random_uuid | Receipt internal |
| actor_id | UUID FK users(id), NOT NULL | Actor session |
| operation | varchar(50), allowlist | CREATE_AI/CREATE_DIRECT/REQUEST_HANDOFF/ACCEPT_HANDOFF/SEND_MESSAGE |
| client_request_id | UUID NOT NULL | Intent key, unique cùng actor_id/operation |
| request_hash | char(64), lowercase hex | Canonical DTO hash, gồm expectedVersion gốc |
| resource_id | UUID NOT NULL | Resource reference được service xác minh theo operation, không FK đa loại giả |
| result_version | integer >=0 | Version lúc command commit |
| created_at | timestamptz(3), default now | Thời điểm server |

Không lưu response Private nguyên khối. Cùng key/hash replay sau reauthorize; khác payload409. Receipt không cấp quyền, không phát lại dữ liệu sau revoke. Chưa TTL/xóa tự động. Message/receipt/audit/outbox commit cùng transaction; không thêm Ticket/read marker hoặc counts.

Bổ sung I06 04/11/2026: migration `202611040002_inbox_realtime` chỉ thêm lease/index và Notification.kind; không thêm bảng. SYSTEM sau Accept dùng Message hiện có, internalMessageId gắn handoffId, audience CUSTOMER_VISIBLE và sequence atomic. Inbox không có counts, notification.isRead không là transcript read receipt hoặc Accept.

### Bảng 20: `TICKET_DRAFTS`

Source `business.ticket_drafts`, Prisma `TicketDraft`, migration `202611130001_customer_ticket_drafts_and_confirmed_content` và `202612010001_agent_ticket_proposals`. Draft thuộc Customer, Core kiểm quyền/revision/hiệu lực trước xác nhận theo I07/T01/T02.

| Cột | Kiểu/ràng buộc | Ý nghĩa |
| --- | --- | --- |
| id | UUID PK, default gen_random_uuid | Định danh draft |
| customer_id | UUID NOT NULL, FK customer_profiles(user_id) | Customer sở hữu |
| conversation_id | UUID nullable, FK conversations(id) | Cuộc liên quan, Core kiểm cùng Customer |
| policy_id | UUID nullable, composite FK (policy_id,customer_id) → insurance_policies(id,customer_id) | Policy cùng Customer |
| version | INTEGER NOT NULL DEFAULT 1, CHECK >=1 | Revision của draft |
| title | VARCHAR(255) NOT NULL | Tiêu đề được review |
| description | TEXT NOT NULL | Nội dung được review |
| state | TicketDraftState NOT NULL DEFAULT DRAFT | DRAFT / CONFIRMED / EXPIRED / SUPERSEDED |
| payload_hash | VARCHAR(64) nullable | Hash nội dung theo revision; draft Agent gồm cả handoff_payload (khóa JSON sắp xếp) |
| handoff_payload | JSONB nullable | Draft Agent: summary sáu nhóm + nguồn Core đã đối chiếu; manual null |
| source_message_id | UUID nullable, FK messages(id) RESTRICT | Tin AI đã đề xuất draft |
| source_event_id | UUID nullable | Event RESULT tạo draft |
| source_action_index | INTEGER nullable, CHECK >=0 | Vị trí PROPOSE_TICKET trong RESULT |
| expires_at | TIMESTAMPTZ(3) NOT NULL | Hạn hiệu lực draft |
| created_at | TIMESTAMPTZ(3) NOT NULL DEFAULT now | Thời điểm tạo |
| updated_at | TIMESTAMPTZ(3) NOT NULL DEFAULT now, ORM @updatedAt | Thời điểm sửa draft |

Index (customer_id,state), (conversation_id,state), (source_message_id); unique (source_event_id,source_action_index). CHECK: ba cột nguồn Agent cùng null hoặc cùng có, và draft Agent phải có handoff_payload. SupportTicket.source_draft_id unique nullable tham chiếu draft, FK RESTRICT. Snapshot Ticket từ draft Agent giữ `handoff` + `handoffHash`. Nguồn handoff đang theo bản tạm của [contract 6.1](../../contracts/agent-v1.md#ticket-source-metadata-callback). Source đã có draft/API/snapshot cơ bản, validation xác nhận, replay/concurrency và tích hợp Agent theo checklist I07/T01/T02.

<a id="iii-mở-rộng-agentrag-dự-kiến--chưa-là-schema-đã-triển-khai"></a>
## III. Thiết kế lưu trữ Agent/RAG

Schema `agent_runtime` có 10 bảng ứng dụng được tạo trong [migration lưu bền Agent](../../apps/agent/migrations/001_durable_runtime.sql).

| Mục đích | Bảng |
| --- | --- |
| Nhận lượt chạy và kiểm quyền ghi theo thread | `run_receipts`, `thread_owners` |
| Lưu trạng thái graph | `checkpoints`, `checkpoint_blobs`, `checkpoint_writes` |
| Theo dõi và đặt trước ngân sách | `ledgers`, `reservations` |
| Lưu thứ tự và sự kiện chờ gửi về Core | `attempt_sequences`, `outbound_events` |
| Chống phát lại request có chữ ký | `request_nonces` |

**Logout/hết phiên — B chốt 14/11/2026.** Run đã được Core nhận tiếp tục theo actor/target/grant tin cậy đã lưu và quyền hiện hành, trạng thái auth_sessions vẫn dùng cho Web/API/WS. Re-login không đổi owner của run hoặc sao chép task sang actor mới. Tích hợp transaction accept/logout, discovery và quyền service/run còn P theo CH02/Auth. [Chính sách chuẩn](Agent_Design.md#agent-logout-session-policy).

**Dữ liệu khôi phục Agent trong MVP — A đã chốt 14/11/2026.** Giữ checkpoint, biên nhận xử lý và kết quả/sự kiện do Agent lưu để khôi phục, chống trùng và đối soát, gồm dữ liệu đã giao/ACK. MVP chưa đặt TTL hoặc lịch tự xóa các bản ghi này theo thời gian. Quyền đọc/ghi, trạng thái run/attempt, writer fence và điều kiện giao lại tiếp tục theo protocol. Cơ chế lưu bền hiện có tại schema agent_runtime. Lịch ACK/retry và quyền/fence theo contract, Notification/nonce/log có chính sách riêng. [Chính sách chuẩn](../data/configuration-and-data.md#mvp-agent-recovery-retention).

Bảng dưới ghi lại yêu cầu thiết kế tại mốc 06/11/2026 theo [Agent Design](Agent_Design.md), [plan Tasks 2–4, 6–8](../agent/plans/2026-10-31-agent-rag-implementation.md) và [contract Task 1 đề xuất G1](../../contracts/agent-v1.md). DDL, số bảng và quyền thực tế theo mã nguồn migration và bootstrap.

| Nhóm lưu trữ | Owner / yêu cầu dữ liệu | Phần phải đặc tả trước code |
| --- | --- | --- |
| Lượt xử lý, attempt và sự kiện nhận ở Core | Gắn conversation/tin nguồn, trạng thái QUEUED/RUNNING/COMPLETED/FAILED/CANCELLED, attempt hiện hành, thứ tự, dispatch và dedup/fingerprint. Lưu linked-history view Copilot tại lúc Core nhận câu hỏi. | Ánh xạ `Turn` trong CH02 và `Run` trong plan Agent thành cùng một khái niệm; không tạo hai lifecycle độc lập. Kết nối Conversation/Message/receipt/outbox đã có; unique một lượt hoạt động/hội thoại và event dedup theo protocol G2. |
| Receipt nhận việc và quyền ghi Agent | Nhận run bền vững trước ACK; claim/lease, thread/attempt/writer epoch để chặn writer cũ. | Schema/role/pool/migration riêng; mọi đường ghi checkpoint, kể cả pending writes của thư viện, phải qua fence. Không FK/join/transaction chung sang business/rag. |
| Checkpoint graph và ledger ngân sách | Checkpoint lưu context/work có version. Ledger theo tin nhắn lưu reservation trước external call; retry/attempt mới không cấp lại budget đã tiêu hoặc chưa rõ kết quả. | Chọn thư viện/checkpointer version, schema payload và quy trình rebuild. `ConversationContext`/`MessageWork` là payload state, không mặc định thành bảng/cột business riêng. Counters trong checkpoint không thay ledger. |
| Kết quả cuối và sự kiện chờ giao ở Agent | Final record, immutable event, sequence/completion và ACK để gửi lại sau restart mà không chạy lại model/tool. | Tính nguyên tử, fingerprint và recovery theo G2/G3, retention MVP đã chốt A ngày 14/11, không dùng outbox business hiện có như checkpoint store hoặc transaction chung giữa Core và Agent. |
| Corpus/metadata RAG | Stable child/parent/section keys, document/version, pages/anchor, raw reference/đích/trạng thái, cảnh báo nguồn; checksum, dataset/model/config version và số chiều. | Đặc tả cách lưu parent content/reference và metadata trong cấu trúc hiện có trước khi quyết định thêm bảng/cột. Nạp atomic theo document/version/profile; không trộn vector khác model. Chọn FTS/vector indexes sau đo, chưa mặc định HNSW/BM25. |

Core là nguồn lịch sử nghiệp vụ và quyền hiện hành. Summary/pending trong checkpoint không thay lịch sử gốc hoặc cấp quyền; `ExecutionContext` được code dựng từ request tin cậy, không lưu nguyên khối vào checkpoint hay gửi model. Dữ liệu Private trong state/index vẫn chịu kiểm quyền và chính sách lưu/xóa; Git approval không đồng nghĩa RAG approval.

<a id="iii-bản-đồ-tác-động-khi-triển-khai-chức-năng"></a>
## IV. Bản đồ tác động khi triển khai chức năng

Đối chiếu schema app hiện hành và service Core; dictionary nguồn cũ không phải lý do nới FK hoặc thêm API chưa có. **Đọc** là đọc nghiệp vụ, **ghi** gồm tác động phụ trợ như quota/audit; phase UI mô tả ghi gián tiếp qua API. Mức ảnh hưởng theo [quy ước UI](../ui/README.md#quy-ước-data-model-vị-trí-code-và-mức-ảnh-hưởng). Ma trận này là đặc tả phụ thuộc, không là báo cáo test hoặc kế hoạch chạy tất cả migration.

### 4.1. Bảng, writer và nơi chịu ảnh hưởng

Các bảng thuộc `business` trừ hàng RAG. Tên file trong cột writer tính từ `apps/core/src/`; không đưa quyền DB cho Web hoặc Agent.

| Bảng | Cột/khóa quan trọng | Writer hoặc nguồn thay đổi | Reader và phạm vi ảnh hưởng | Mức ảnh hưởng khi sửa |
| --- | --- | --- | --- | --- |
| users | id/account_code/email/phone/role/status/password_hash/updated_at, unique email/phone/account_code | auth/services/auth.service.ts; accounts/services/account-management.service.ts; CLI dev-accounts | Auth, profile hai role, labels Customers/Inbox/Tickets; khóa tài khoản/đổi password ảnh hưởng phiên và realtime | Cao — kiểm login/role/phone unique và session cũ |
| customer_profiles | user_id/role/full_name/birth/address/assignment_version | Account provisioning/profile writers; assignment mutation tăng routing fence | Customer self/Home, Staff Customers/Policy/Ticket/Inbox | Cao — Customer chỉ đọc; Staff projection đích chỉ năm sinh/tỉnh-thành đã xác minh, thiếu thì null; source còn birth/address, chưa có metadata xác minh/tỉnh-thành riêng; CU01-T05. assignment_version dùng cho routing |
| staff_profiles | user_id/role/full_name/department | Staff self full_name qua Auth; operator quản lý department | Header/contact, SYSTEM Accept, assignment và notification recipient | Cao — User/profile cùng transaction, không tự sửa department từ self PATCH |
| staff_assignments | id/staff_id/customer_id/is_active/ended_at, partial unique active + composite FK | accounts/services/account-management.service.ts | Customers, Policies, chat Direct/handoff, Ticket scope/notifications | Cao — cùng Staff gán lại không phục hồi grant của assignment cũ |
| auth_sessions | user_id/token_hash/csrf_token_hash/expires_at/revoked_at | Auth login/logout/change-password | Mọi REST/WS cần session và CSRF; không xuất hashes | Cao — token/cookie rotation khác profile update |
| rate_limit_buckets | PK client_token/endpoint_group, window_start/request_count/blocked_until | Auth/conversation/product/Ticket quota helpers | Cả API đọc và ghi nếu endpoint có quota; không phải unread/count nghiệp vụ | Trung bình — upsert atomic, không rollback quota chỉ vì read bị từ chối |
| audit_logs | actor/action/target/outcome/request_id/metadata | Auth/business commands/PDF access và maintenance guard | Truy vết mutation/cấp quyền; không dùng audit làm grant hoặc confirmation nội dung | Cao — không chép PII/body/PDF/signed URL; atomic theo command sở hữu |
| insurance_products | product_code unique, name/summary/is_active | Provision/import/CLI dev-policies; runtime catalog chỉ đọc | Products hai role, Policy product relation, document publication | Trung bình — deactivate catalog không sửa policy lịch sử |
| insurance_policies | customer_id/product_id/policy_number/status, premium/date fields, benefits_snapshot, unique id/customer_id | Import/CLI dev-policies; runtime Staff/Customer API chỉ đọc | Owner policy, Staff Lookup/Customers/Inbox quick lookup, exact PDF binding | Cao — Decimal/date/null, không ghi lại từ PDF hoặc AI summary |
| documents | product_id/policy_id/owner_customer_id/access_scope/current_version | Import/CLI dev-policies | Products PUBLIC/current; policy applied catalog; retrieval metadata | Cao — FK policy/owner cùng Customer, không có Document.kind |
| document_versions | document_id/version_number unique, checksum_sha256/storage_bucket/storage_object_key/is_active | Import/CLI dev-policies + upload object tương ứng | PDF HEAD/sign/GET, immutable applied version và nguồn retrieval | Cao — DB/object storage không chung transaction; không overwrite version cũ |
| conversations | owner/channel/origin/direct_assignment_id/linked_policy_id/linked_context_conv_id/status/control_version/next_message_sequence | conversation-entry/handoff/message/revocation services | Customer AI riêng, Staff Requests/Active, transcript/realtime; Copilot dùng INTERNAL | Cao — không CLOSED, không suy grant từ assigned_staff_id/status |
| messages | conversation_id/sequence/audience/sender_id/type/client_message_id/internal_message_id/content/citations | conversation-message.service.ts append dưới lock | Transcript hai role, cursor catch-up và future Agent context | Cao — unique sequence/command keys, LEGACY_REVIEW/INTERNAL không lộ transcript |
| conversation_handoffs | conversation/customer/assignment/recipient/state, consent fields, accepted/revoked evidence | conversation-handoff.service.ts; conversation-revocation.ts | Pending shared metadata, accepted whole CUSTOMER_VISIBLE history, routing notifications | Cao — không sửa consent/provenance hoặc xóa acceptance khi revoke |
| conversation_command_receipts | actor_id/operation/client_request_id unique, request_hash/resource_id/result_version | conversation-command.service.ts trong command transaction | Reconcile/replay create/request/Accept/send sau kiểm quyền lại | Cao — resource_id không FK đa loại; không dùng làm receipt Ticket |
| support_tickets | owner/recipient/policy/conversation links, status/version/idempotency_key/confirmed_at | ticket.service.ts status commands; Agent confirmation producer I07 còn P | Staff list/detail/allowed actions, notification target; Customer confirmation P | Cao — status+version+audit/outbox atomic; legacy ai_summary không là confirmedContent |
| outbox_events | aggregate/type/payload/status/retry/next_attempt/lease | Business producer cùng transaction; outbox-dispatcher.service.ts claim/retry/mark | Conversation/Ticket event consumers và realtime invalidation | Cao — retry/lease không chứng minh browser đã nhận, payload không transcript |
| notifications | recipient_staff_id/recipient_customer_id/typed target/kind/is_read/dedup_key | Conversation/Ticket consumers; notifications.service.ts read/read-all/cleanup | Chuông Staff/Customer và target scope | Cao — đúng một recipient, read chuông không kết thúc chu kỳ chat, tin mới cùng chu kỳ giữ id/bật unread (source cần sửa); retention 30 ngày chung Customer/Staff theo N01/N02 |
| rag.rag_knowledge_chunks | document_id/document_version/chunk_index unique, scope/owner/policy/embedding | Pipeline/Agent owner, ngoài phạm vi triển khai Staff/Customer hiện tại | Retrieval đúng quyền/exact version; Core runtime không có grants schema rag | Cao — không tự chunk/embedding lại khi sửa UI hoặc seed business |

### 4.2. Tác động xuyên module phải ghi trong phase

| Thay đổi | Điều phải giữ | Nơi cần kiểm lại |
| --- | --- | --- |
| Sửa hồ sơ Staff | User.phone + StaffProfile.full_name + User.updated_at/audit; không rotate session chỉ vì sửa tên | Account editor, actor/header/contact và conflict hai phiên |
| Customer đọc hồ sơ | Projection own profile đúng actor; phân công thay đổi theo routing fence | Customer Home/Account, Staff contact và realtime invalidation |
| Đổi phân công | Giữ lịch sử assignment, tăng routing fence/revoke chat grant cũ cùng transaction | Customers/Policies/Ticket scope, Inbox REST/WS, pending notifications; không tự đổi recipient Ticket |
| Request/Accept chat | Consent/receipt/status/control + audit/outbox, Accept thêm SYSTEM message và sequence | Customer dialog/transcript, Staff Requests/Active, no duplicate khi retry, revoke giữa chừng |
| Gửi tin | Message + sequence/activity + receipt/audit/outbox atomic; không tăng control_version vì tin thường | Shared composer/transcript, before/after cursor, reconnect catch-up |
| Đổi status Ticket | Ticket.status/version CAS + audit/outbox, không sửa ConversationStatus/consent | Staff list/detail/dropdown, reopen, notification consumer và target scope |
| Công bố tài liệu Products | Current composite FK đúng document/version, PUBLIC/owner null, product active | Staff/Customer catalog/viewer và cấp URL khi current đổi; policy giữ applied version cũ |
| Thay fixture policy/PDF | Cùng nguồn JSON/checksum cho DB và PDF; CLI có quyền riêng, bootstrap không reset dữ liệu đã sửa | Shared seed idempotency, 2/2/0 portfolio, object checksum, policy-only maintenance reference cleanup |
| Nới quyền/đổi DTO chung | Projection allowlist và API spec cùng thay đổi, không return raw Prisma relation | Staff và Customer callers, Swagger/client types, tests scope trước count/cursor |

### 4.3. Schema còn đề xuất và giới hạn migration

**Đề xuất lưu summary Ticket Agent sau xác nhận phương án A:** TicketDraft.handoffPayload (handoff_payload JSONB nullable) chứa summary sáu nhóm và registry nguồn Core kiểm soát. Khi confirm, sao chép payload vào SupportTicket.confirmedContent cùng nội dung/version đã duyệt. Đã có cột/migration `202612010001_agent_ticket_proposals`, mapping và projection theo [I07](../ui/staff/plans/tickets/06-agent-confirmation.md#ticket-handoff-content). Manual/legacy không tự nhận dữ liệu xác minh. Hash/revision phải bao phủ nội dung và nguồn.

| Phạm vi P | Bảng/cột chưa có | Điều kiện trước code | Ảnh hưởng cần đánh giá |
| --- | --- | --- | --- |
| Ticket I07/T01 | TicketDraft, sourceDraftId/confirmedContent/hash/version evidence | Chốt snapshot bất biến/expiry/consume/idempotency, explicit Customer confirmation | Legacy Ticket giữ UNVERIFIED, Staff read/status không bị đổi nghĩa; source/outbox atomic |

| Agent turns/Copilot tasks | Core task/turn record và checkpoint protocol | Phối hợp owner Agent chốt service identity/fence/task schema; chưa triển khai trong đợt này | Business commit khác checkpoint; không nới ConversationStatus hoặc cấp DB business cho Agent |

Không chỉnh migration đã apply, tự backfill consent/confirmed snapshot từ AI text, cascade xóa lịch sử hoặc reset volumes để làm một phase chạy được. UI-only không tự kéo theo DDL. Dictionary phải ghi hiện trạng từ Prisma/SQL; kế hoạch P vẫn giữ P cho đến khi có code và migration tương ứng.

### Conversation notification state — Application Phase 4

Bảng `business.conversation_notification_states`, migration `202611160001_notification_cycles`. Khóa duy nhất `(recipient_user_id, conversation_id, kind)`; state giữ theo vòng đời conversation, độc lập retention Notification.

| Cột | Kiểu | Ràng buộc / ý nghĩa |
| --- | --- | --- |
| id | UUID | PK, gen_random_uuid() |
| recipient_user_id | UUID | NOT NULL, FK users; CASCADE khi xóa user |
| conversation_id | UUID | NOT NULL, FK conversations; CASCADE khi xóa conversation |
| kind | VARCHAR(50) | STAFF_MESSAGE_UNREAD hoặc CUSTOMER_MESSAGE_UNREAD |
| read_through_sequence | BIGINT | NOT NULL DEFAULT 0, CHECK >=0; mốc đã đọc chat |
| last_processed_sequence | BIGINT | NOT NULL DEFAULT 0, CHECK >=0; chống phát lại |
| cycle_start_sequence | BIGINT | NULL hoặc CHECK >0; đầu chu kỳ |
| active_notification_id | UUID | Nullable FK notifications, ON DELETE SET NULL |
| updated_at | TIMESTAMPTZ(3) | NOT NULL; thời điểm cập nhật |

Core khóa routing/conversation và kiểm grant trước khi cập nhật state. Backfill giữ notification hiện có, không bỏ qua tin chưa đọc có event legacy đang chờ. Migration `202611160002_repair_notification_baselines` sửa baseline chưa được runtime cập nhật, tách chu kỳ đã đọc và giữ watermark đã tiến lên.

Migration `202611160003_reconcile_published_notification_gaps` tạo event reconciliation v2 cho gap PUBLISHED có bằng chứng trong retention; giữ nguyên event nguồn và không lùi state runtime đã tiến lên.

Migration `202611160004_reconcile_closed_notification_cycles` giữ notification cũ đã đọc, phục hồi chu kỳ mới theo bằng chứng readAt/sequence và không lùi watermark runtime.

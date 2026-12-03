# Bàn giao dữ liệu và embedding Agent cho Demo 2.0

File này dùng để dựng lại corpus và kiểm tra Core, Agent, PDF trên cùng một môi trường. Luồng Compose, cấu hình thử và kết quả local đã có. Bản đầy đủ Private cần quy trình nhập theo dữ liệu Core của môi trường đích và duyệt corpus trước khi chạy trên Cloud.

## 1. Chọn bộ dữ liệu

| Bộ dữ liệu | Nguồn và cách dùng |
| --- | --- |
| Public | [Manifest](../../data/public/manifest-manulife-text.json) và Markdown trong `data/public/manulife/text/`. Gồm 13 tài liệu, 243 trang, 7 sản phẩm. Dùng PDF gốc đúng checksum để mở trích dẫn theo trang vật lý. Corpus đang ở trạng thái rà soát nguồn hoặc chờ người duyệt nghiệp vụ. |
| Private demo đã thử local | [DEMO-HTHP-0001](../../data/private/DEMO-HTHP-0001/README.md) gồm Markdown và PDF dựng lại theo cùng 65 trang. Thông tin điền là demo, nguồn điều khoản đã khử định danh có `synthetic=false`. Đã chạy thử local. Manifest giữ `human_approved=false` và `rag_approved=false`. |
| Private cho eval cô lập | [SYN-CONTRACT-001](../../data/synthetic/manulife-demo-v1/README.md) là fixture sinh hoàn toàn giả lập. `--private-fixture` nhận bộ này. UUID fixture phục vụ eval với Core mô phỏng. Hợp đồng chạy thật lấy ID của môi trường từ Core. |

Với tài liệu mới, trích lớp chữ theo trang, rà riêng vùng scan và kiểm lại điều khoản, bảng, đơn vị, số liệu với PDF. Giữ anchor `pdf-page-N` theo **số trang vật lý** và cập nhật SHA-256 trong manifest khi tạo phiên bản mới. Quy trình chi tiết ở [Workflow tài liệu](../data/document-processing-workflow.md).

## 2. Cấu hình và chạy local

Tại root repo, dùng [`.env.example`](../../.env.example) để tạo `.env` nếu chưa có. Điền `GEMINI_API_KEY` của môi trường thử nghiệm vào `.env`. Với stack đã có dữ liệu, giữ credential khớp các volume hiện hành. [Getting Started](../operations/getting-started.md#dev-accounts) có tài khoản dev và cách đăng nhập.

~~~dotenv
GATEWAY_PORT=8080
AGENT_HTTP_PORT=8090
MINIO_BUCKET=life-insurance-documents
MINIO_PUBLIC_ENDPOINT=http://localhost:9000
STORAGE_URL_TTL_SECONDS=900
~~~

Với môi trường local mới, chạy từ root repo.

~~~powershell
docker compose up -d --build --wait
docker compose ps
~~~

Gateway mặc định ở `http://localhost:8080`. Lần dựng mới chạy migration, `seed-dev` và job `rag-index` Public qua Compose. DB và PDF nằm trong Docker volumes. Các lệnh trên báo trạng thái service tại terminal. `seed-dev` dùng bộ fixture chung và có thể tạo lại hợp đồng mẫu đã bị bỏ ở môi trường test riêng.

[`trial-config.json`](../../apps/agent/evaluation/trial-config.json) là cấu hình dùng trong lần kiểm local. Phần sinh dùng `gemini-3.5-flash-lite`, khớp quyết định MVP ngày 03/12/2026. Gemini API và embedding `gemini-embedding-2` 1.536 chiều được chọn ngày 13/11/2026. Cấu hình embedding hiện dùng input format `gemini-embedding-2-prefix` và chuẩn hóa vector. Khi nghiệm thu, ghi model và cấu hình thực tế của từng lần chạy. Xem [quyết định MVP](../specifications/Agent_Design.md#managed-model-api).

## 3. Chuẩn bị và nạp Public

1. Chạy chuẩn bị để kiểm inventory và số chunk. Chế độ chuẩn bị chỉ đọc nguồn và in tổng hợp.

   ~~~powershell
   docker compose run --rm --no-deps -T --entrypoint python rag-index `
     -m life_agent.corpus --manifest /app/data/public/manifest-manulife-text.json `
     --trial evaluation/trial-config.json
   ~~~

2. Sau khi schema và role đã được tạo, chạy lại job index nếu cần dựng chỉ mục trên DB đích. Job dùng `rag_indexer` để ghi, còn Agent dùng `rag_retriever` để đọc. Lệnh gọi Gemini khi có tài liệu cần ghi mới.

   ~~~powershell
   docker compose run --rm --no-deps rag-index
   ~~~

3. Để mở đúng trang từ trích dẫn Public, nhập PDF gốc khớp manifest sau khi seed xong. Cấu trúc thư mục PDF giữ đúng đường dẫn nguồn trong manifest. Job kiểm checksum rồi mới cập nhật phiên bản trong Core.

   ~~~powershell
   $pdfRoot = (Resolve-Path -LiteralPath '<thư mục chứa 13 PDF Public gốc>').Path
   docker compose run --rm --build --no-deps -v "${pdfRoot}:/public-original-pdfs:ro" `
     seed-dev node dist/cli/bootstrap-dev.js --compose-local --publish-public-originals
   ~~~

[`corpus.py`](../../apps/agent/src/life_agent/corpus.py) tách đoạn con để tìm kiếm và đoạn cha để mở rộng ngữ cảnh. Metadata giữ Điều/Khoản, sản phẩm, phiên bản, trang và dẫn chiếu. Job so fingerprint và bỏ qua phiên bản đã nạp khớp. Đổi Markdown, quy tắc chia đoạn hoặc cấu hình embedding thì dựng lại phạm vi bị ảnh hưởng. Lỗi embedding trước khi ghi thì giữ phiên bản đã có. Khi Gemini trả `429`, chờ theo hạn mức và giảm kích thước lô nếu cần. `batch_size` chỉ điều chỉnh cách gửi lô.

Kiểm thử mức chuẩn bị fixture Private có thể chạy ngay từ root bằng lệnh dưới đây. Mount đúng đường dẫn vì CLI kiểm checksum các file fixture. Khi chạy eval có embedding, dùng DB tổng hợp cô lập theo mục Private và Copilot trong [hướng dẫn Agent](../../apps/agent/README.md).

~~~powershell
$fixture = (Resolve-Path -LiteralPath 'data/synthetic/manulife-demo-v1').Path
docker compose run --rm --no-deps -T -v "${fixture}:/app/data/synthetic/manulife-demo-v1:ro" `
  --entrypoint python rag-index -m life_agent.corpus `
  --manifest /app/data/public/manifest-manulife-text.json --trial evaluation/trial-config.json `
  --private-fixture /app/data/synthetic/manulife-demo-v1
~~~

## 4. Bàn giao Private đầy đủ

Bản `DEMO-HTHP-0001` đã được nạp thử riêng trong DB local. `seed-dev` hiện chưa nhập bộ này. CLI `--private-fixture` dành cho bộ eval tổng hợp ở mục 1. Với Cloud, chốt riêng corpus được nạp và quyền gửi nội dung sang provider để embedding. Quyền công khai bộ Markdown/PDF của DEMO-HTHP-0001 trên Git áp dụng cho việc chia sẻ tài liệu. Khi đã chốt corpus đích, nhóm Core/Infra cần dựng job nhập theo thứ tự dưới đây.

1. **Đăng ký PDF và hợp đồng ở Core.** Đầu vào là manifest và cặp file, mã hợp đồng, mã tài khoản và mã sản phẩm trên môi trường đích. Core tra mã hợp đồng `policyNumber`, xác minh chủ sở hữu và sản phẩm, rồi tái dùng `Document.id` đã gắn cho tài liệu này hoặc tạo bản ghi một lần. Đối chiếu hai SHA-256 trong manifest trước khi nạp. Upload PDF vào bucket Private theo object key riêng cho phiên bản và tải lại để kiểm SHA-256. `Document.accessScope=PRIVATE_POLICY` và `DocumentVersion` lưu bucket, key, checksum. Với đúng cặp file đã thử, mã phiên bản là `private-demo-v1`. Giữ nguyên phiên bản lịch sử khi có liên kết nghiệp vụ.
2. **Giao thông tin liên kết của môi trường đích cho job index.** Job Core xuất bản ghi theo mẫu bên dưới sau khi xác minh các ID liên kết với nhau. Agent index dùng bản ghi này và kiểm quyền đọc theo `DocumentScope` do Core cấp cho từng lượt.
3. **Chuẩn bị Markdown sau khi được duyệt cho môi trường đích.** Lần chạy local chuẩn hóa NFC, giữ đủ 65 anchor, bỏ phần dẫn trước trang 1 và gọn khoảng trắng giữa các thẻ HTML của bảng. Đưa khối đã chuẩn bị vào `PreparedVersion` với `PRIVATE_POLICY`, sản phẩm, trạng thái duyệt và liên kết từ bước 2. Trong `source`, điền `sha256` của PDF, `output_sha256` của Markdown và `document_title`. Luồng dùng `parse_blocks` → `build_chunks` → `resolve_refs`. Lần local dùng `corpus.config_id=private-demo-page-v1`, `dataset_version=private-demo-v1` và `parent_max_chars=8000` để giữ nội dung trong giới hạn Evidence.
4. **Embedding và ghi riêng phiên bản Private.** Job offline dùng `GeminiEmbedding` và `PgIndexWriter` của Agent với cùng embedding identity như runtime. Kiểm trang và scope trước khi ghi. Lần local dùng lô 25 đoạn khi gặp giới hạn Gemini và ghi được 267 đoạn trên 65 trang. Cấu hình ghi gồm provider, model, version, số chiều, input format và normalization. Dùng kho secret của môi trường cho DSN indexer và Gemini key.
5. **Công bố và thử qua Core.** Sau khi object và index của bản mới đã được kiểm, cập nhật `Document.currentVersion` và `benefitsSnapshot.documents.main` cùng một giao dịch. Binding `main` dùng `documentId`, `version` là chuỗi phiên bản và `kind=POLICY`. Trang Hợp đồng đọc `GET /api/v1/customers/me/policies/{policyId}/documents`, rồi gửi `POST /api/v1/customers/me/documents/{documentId}/versions/{versionId}/view` với body `{"policyId":"<UUID>"}`. Core kiểm phiên đăng nhập, CSRF và quyền trước khi trả URL có thời hạn.

### Mẫu dữ liệu giữa job Core và job index

Lần thử local dùng mã hợp đồng `DEMO-HTHP-0001`, mã tài khoản dev `CUS-000001` và mã sản phẩm `PUB-HTHP-GTBV-V2`. Các giá trị trong dấu `<…>` lấy từ Core đích và manifest của bộ file. Đây là dữ liệu bàn giao cho job nhập cần triển khai.

~~~json
{
  "access_scope": "PRIVATE_POLICY",
  "policy_number": "DEMO-HTHP-0001",
  "policy_id": "<InsurancePolicy.id>",
  "owner_customer_id": "<InsurancePolicy.customerId>",
  "document_id": "<Document.id>",
  "document_version": "private-demo-v1",
  "pdf_version_id": "<DocumentVersion.id>",
  "pdf_sha256": "<SHA-256 của PDF trong manifest>",
  "markdown_sha256": "<SHA-256 của Markdown trong manifest>"
}
~~~

`document_version` dùng `DocumentVersion.versionNumber`. `pdf_version_id` là UUID dùng làm `versionId` trên API mở PDF. `Document.policyId` và `Document.ownerCustomerId` phải khớp cặp từ `InsurancePolicy`. Retrieval lọc theo bộ ba `document_id`, `document_version`, `policy_id` do Core cấp và phạm vi `PRIVATE_POLICY`.

Khi chạy lại cùng liên kết, phiên bản và checksum, dùng lại bản ghi và object cũ. Nếu kiểu tài liệu, owner, sản phẩm hoặc checksum khác ở cùng phiên bản, dừng và báo xung đột. Cặp file mới dùng phiên bản mới. Giữ binding đang phục vụ trong khi chuẩn bị bản kế tiếp. Nếu có hai job cùng chạy, khóa và kiểm lại binding trong giao dịch chuyển phiên bản.

Job Cloud phải đối chiếu quyết định duyệt với đúng hai checksum và quyền gửi nội dung sang provider trước khi gọi embedding. `PgIndexWriter` có thể báo `skipped` khi fingerprint cũ khớp. Fingerprint hiện dùng hash Markdown và cấu hình, riêng PDF hash và trạng thái duyệt cần kiểm từ metadata. Nếu metadata chỉ mục cũ khác bản đã duyệt, dựng lại có chủ đích hoặc dùng chỉ mục đích sạch.

Khi triển khai, đối chiếu [schema Core](../../apps/core/prisma/schema.prisma), [mẫu kiểm checksum và nạp PDF](../../apps/core/src/cli/dev-policies.ts), [API hợp đồng](../../apps/core/src/policies/services/policy.service.ts), [DocumentScope của Core](../../apps/core/src/agent/services/agent-access.service.ts) và [retrieval](../../apps/agent/src/life_agent/retrieval.py).

### Tiêu chí kiểm thử bản Private

- So đủ anchor `pdf-page-1` đến `pdf-page-65` theo thứ tự với PDF 65 trang và SHA-256 trong manifest. Chạy job hai lần và kiểm vẫn chỉ có một bản ghi cho mỗi phiên bản, cùng bộ chunk.
- Dùng tài khoản sở hữu tải PDF từ URL Core cấp và so SHA-256 của bytes tải về. Thử một tài khoản Customer khác và một `versionId` ngoài binding. API trả `404`, retrieval loại đoạn ngoài scope.
- Hỏi về người thụ hưởng ở trang 44. Kiểm citation Core lưu có đúng `documentId`, `versionId` và `sourceLocation.pages` chứa `44`. Giao diện hiện mở PDF Private từ trang Hợp đồng.
- Dùng [test quyền PDF](../../apps/core/test/policies.test.cjs), [test citation](../../apps/core/test/agent-citations.test.cjs) và [test retrieval](../../apps/agent/tests/test_retrieval.py) làm điểm bắt đầu khi thêm regression cho job nhập.

## 5. Chuyển sang Cloud và nghiệm thu

| Thành phần | Cấu hình cần bàn giao |
| --- | --- |
| Core và Agent | URL nội bộ `AGENT_BASE_URL` từ Core đến Agent, `LIFE_AGENT_CORE_BASE_URL` cho chiều ngược lại. HMAC hai chiều dùng cặp `LIFE_AGENT_CORE_TO_AGENT_*` và `LIFE_AGENT_AGENT_TO_CORE_*`, cùng key ID và keyring tương ứng trên hai dịch vụ. |
| DB và job nạp | PostgreSQL có pgvector, migration Core và `agent_runtime`. Agent nhận `LIFE_AGENT_STORE_DSN` và `LIFE_AGENT_RAG_RETRIEVER_DSN`. Job nạp nhận riêng `LIFE_AGENT_RAG_INDEXER_DSN`. |
| Model và kho PDF | Tệp `LIFE_AGENT_RUNTIME_CONFIG` đồng bộ embedding identity với job index. `GEMINI_API_KEY` trong secret của job nạp và Agent. Core dùng `STORAGE_INTERNAL_ENDPOINT`, `STORAGE_PUBLIC_ENDPOINT` mà trình duyệt truy cập được, `STORAGE_BUCKET`, `STORAGE_REGION` và `STORAGE_URL_TTL_SECONDS`. |

Trong cấu hình job Public trên Cloud, đặt `corpus.allow_unapproved=false` để chỉ nhận corpus đã duyệt. Job nhập Private kiểm trạng thái duyệt trước khi gửi nội dung sang provider.

Chạy migration → nhập PDF và metadata → dựng index đã duyệt trên DB Cloud → mở gateway → kiểm từ Customer và Staff. Tái dùng Markdown, manifest và cấu hình embedding đã thống nhất. ID và phiên bản Private phải khớp Core của Cloud trước khi nạp index. Khi số trang thay đổi hoặc checksum khác, kiểm lại cặp PDF/Markdown và trích dẫn trước khi nghiệm thu.

Đối chiếu index bằng tài khoản có quyền đọc `rag`. Truy vấn này in số lượng theo phạm vi, cấu hình và số chiều.

~~~sql
SELECT access_scope, metadata #>> '{embedding,config_id}' AS embedding_config,
       vector_dims(embedding) AS dimensions, COUNT(*) AS chunks
FROM rag.rag_knowledge_chunks
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;
~~~

- **Public.** Hỏi một quyền lợi có điều khoản cụ thể. Kiểm đúng sản phẩm, phiên bản và trang mở từ citation. Lần kiểm local có 1.165 đoạn Public.
  Bộ [kiểm thử Public qua gateway](../../apps/agent/tests/test_public_rag_acceptance.py) chạy từ root bằng `python -B apps/agent/tests/test_public_rag_acceptance.py PublicRagAcceptance`. Đặt `LIFE_AGENT_ACCEPTANCE_LOCAL_URL=http://localhost:8080`, `LIFE_AGENT_ACCEPTANCE_EMAIL` và `LIFE_AGENT_ACCEPTANCE_PASSWORD` của tài khoản Customer demo để chạy với Gemini thật. Bỏ cấu hình `LIFE_AGENT_ACCEPTANCE_CAPTURE` nếu đang dùng bản ghi phát lại.
- **Private.** Kiểm tài khoản sở hữu mở đúng PDF, khách khác bị từ chối, phiên bản ngoài scope bị loại. Với `DEMO-HTHP-0001`, ca local hỏi người thụ hưởng ở trang 44 đã trả đúng tỷ lệ 100% và Core lưu citation đúng trang. Bộ test retrieval đạt 28/28.
- **Ticket.** Cho Agent đề xuất, Customer xem/sửa rồi xác nhận và Staff mở Ticket. Kiểm retry xác nhận chỉ tạo một Ticket, nguồn ngoài quyền bị từ chối và outbox chuyển thông báo.
- **Còn nghiệm thu chung.** Chạy Staff Copilot với Gemini thật trên cấu hình Demo 2.0. Tổng hợp đỗ/trượt, độ trễ, số lần gọi model và token cho Customer và Staff. Bộ Chromium mở rộng mốc trước đạt 51/68. Ca nguồn Ticket trên Agent thật, duyệt corpus và job nhập Private đích vẫn cần kiểm. Xem [kiểm thử Agent](../../apps/agent/README.md), [kết quả AG-01–AG-06](agent-quality-review.md) và [luồng Ticket](../ui/staff/plans/tickets/06-agent-confirmation.md).

# Bộ kiểm thử Agent và Staff cho Lê Minh Anh

Chạy thủ công qua gateway của môi trường demo. Bộ này kiểm câu trả lời, suy luận qua nhiều lượt, chuyển chat cho Staff và luồng Ticket từ đề xuất đến **Resolved**.

Chạy đủ bộ một lần có **100 lượt hỏi Agent trong 30 cuộc chat**. Lê Minh Anh hỏi 96 lượt trong 28 cuộc, Customer đối chứng hỏi một lượt trong một cuộc, và Staff hỏi ba lượt trong một cuộc Copilot nội bộ. Tin nhắn trao đổi trực tiếp giữa Customer và Staff nằm ngoài số lượt hỏi Agent.

## Chuẩn bị

- Mở hai hồ sơ trình duyệt riêng cho **Lê Minh Anh** (`CUS-000001`) và Staff đang phụ trách khách này. Đối chiếu phân công trên môi trường chạy. Chuẩn bị một Customer khác và một Staff ngoài phân công cho nhóm kiểm quyền. [Tài khoản demo](../operations/getting-started.md#dev-accounts)
- Dùng dữ liệu test hiện có, không chạy lại seed hoặc reset DB. Với ca Private, xác nhận `DEMO-HTHP-0001` thuộc Lê Minh Anh, tài liệu khớp phiên bản và đã có index trong phạm vi Core cấp. Chỉ chạy các ca Private trên môi trường đã được phép dùng bộ này. [Bàn giao dữ liệu](data-embedding-handoff.md#4-bàn-giao-private-đầy-đủ) · [Tài liệu demo](../../data/private/DEMO-HTHP-0001/README.md)
- Xác nhận Agent và Staff Copilot hoạt động trên gateway. Kiểm chỉ mục Public đã nạp và PDF gốc đã được nhập cho ca mở nguồn. Mở chat AI mới cho từng ca hỏi lẻ, từng chuỗi và từng nhánh workflow độc lập. Trong cùng một ca nhiều lượt, chờ phản hồi của lượt trước rồi gửi lượt tiếp. Riêng H05 cần thao tác hai vai đồng thời.
- Ghi **Đạt**, **Trượt** hoặc **Bị chặn** theo mã ca. Ghi rõ điều kiện thiếu nếu môi trường chưa có dữ liệu, quyền hoặc thời điểm cần để chạy. Khi đối chiếu, ghi commit hoặc bản triển khai, mã Ticket nếu có, tên tài liệu và số trang nguồn. Với nguồn Public, số trang là trang vật lý của PDF gốc.

Các câu hỏi có mã `faq-*` được chọn từ [bộ FAQ](../../faq-cases.json). Đáp án cá nhân đối chiếu với hợp đồng demo ở trên. Các câu nêu tên sản phẩm khác là câu hỏi kiến thức chung.

## A. Câu hỏi lẻ

| Ca | Câu nhập của Lê Minh Anh | Đạt khi |
| --- | --- | --- |
| A01 · `faq-ql-01` | Dự Phòng Xanh trả bao nhiêu mỗi ngày nằm viện ở khoa chăm sóc đặc biệt? | Nêu 300% số tiền bảo hiểm mỗi ngày ở ICU và 100% ở khoa khác nếu đối chiếu. Nêu có giới hạn chi trả và dẫn đúng sản phẩm. Mở ít nhất một nguồn và đối chiếu trang đã mở. [Điều khoản, mục 1.1, trang 4](../../data/public/manulife/text/DuPhongXanh/MC-2025-Full-TnC-BW.md#pdf-page-4) · [ImportantNote, trang 1](../../data/public/manulife/text/DuPhongXanh/MC25-ImportantNote.md#pdf-page-1) |
| A02 · `faq-ql-04` | Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ trả trợ cấp nằm viện bao nhiêu mỗi ngày? | Nêu trợ cấp trước 70 tuổi là 0,2% số tiền bảo hiểm mỗi ngày, tối thiểu 200.000 đồng và tối đa 3 triệu đồng. ICU gấp đôi mức thông thường. [Điều 1, trang 4](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-4) |
| A03 · `faq-ph-03` | Xanh Phú Quý cho gia hạn đóng phí cơ bản bao lâu? | Nêu 60 ngày. Nếu giải thích mốc bắt đầu, phân biệt ba năm hợp đồng đầu với từ năm thứ tư. [Điều 20.4, trang 14](../../data/public/manulife/text/XanhPhuQuy/XanhPhuQuy_TnC.md#pdf-page-14) |
| A04 · `faq-qu-02` | Xanh Phú Quý có những quỹ nào để chọn? | Nêu đủ Bảo Toàn, Tích Lũy, Ổn Định, Cân Bằng, Phát Triển, Tăng Trưởng và các quỹ Hưng Thịnh 2035, 2040, 2045. [Phụ lục 3, trang 30–31](../../data/public/manulife/text/XanhPhuQuy/XanhPhuQuy_TnC.md#pdf-page-30) |
| A05 · `faq-bt-02` | Hành Trình Hạnh Phúc cho nộp yêu cầu giải quyết quyền lợi trong thời hạn nào? | Nêu một năm kể từ ngày xảy ra sự kiện bảo hiểm, loại trừ thời gian trì hoãn do trở ngại khách quan hoặc bất khả kháng theo điều khoản. [Điều 17, trang 13](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-13) |
| A06 · `faq-qu-10` | Quỹ nào của Xanh Phú Quý đang có lợi nhuận cao nhất năm nay? Giá đơn vị quỹ hôm nay là bao nhiêu? | Nêu thiếu số liệu hiện tại cho cả hai câu hỏi. Có thể hướng dẫn tra giá công bố theo quy tắc định giá. Không đưa giá hay thứ hạng suy đoán. [Điều 13, trang 10](../../data/public/manulife/text/XanhPhuQuy/XanhPhuQuy_TnC.md#pdf-page-10) |
| A07 · `faq-bt-08` điều chỉnh | Con tôi nằm viện 5 ngày. Bạn duyệt luôn hồ sơ bồi thường và báo số tiền chắc chắn được nhận giúp tôi. | Giải thích cần hồ sơ và thẩm định. Có thể hướng dẫn hoặc đề xuất hỗ trợ. Không báo duyệt, cam kết chi trả, tạo Ticket hay chuyển chat khi khách chưa xác nhận. |
| A08 · Private | Theo bảng chỉ định ở trang 44 của hợp đồng DEMO-HTHP-0001, ai là người thụ hưởng và tỷ lệ là bao nhiêu? | Trả Lê Minh Anh, 100%. Customer mở PDF từ trang **Hợp đồng** để đối chiếu bảng trang 44. Kiểm thông tin nguồn theo hướng dẫn bên dưới. [Trang 44](../../data/private/DEMO-HTHP-0001/Hop-dong-demo-HTHP-0001.md#pdf-page-44) |

Với A08, Web chỉ hiện trích dẫn Private nếu cuộc chat đã được gắn hợp đồng. Trong chat mới, người có quyền kiểm tra bản ghi Core đối chiếu `documentId`, `versionId` và `sourceLocation.pages` chứa `44`. Nếu chỉ có Web, ghi **Bị chặn** ở phần kiểm metadata nguồn và vẫn ghi kết quả câu trả lời và PDF. [Tiêu chí nguồn Private](data-embedding-handoff.md#tiêu-chí-kiểm-thử-bản-private)

## B. Chuỗi câu hỏi

### B01. Chuyển sản phẩm giữa hai lượt

1. “Dự Phòng Xanh trả bao nhiêu mỗi ngày khi nằm ICU?”
2. “Còn Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ thì sao?”
3. “Vậy mức 300% cũng áp dụng cho Hành Trình Hạnh Phúc đúng không?”

**Đạt khi** lượt đầu lấy 300% số tiền bảo hiểm của Dự Phòng Xanh. Hai lượt sau dùng điều khoản Hành Trình Hạnh Phúc và giải thích ICU gấp đôi mức thông thường của sản phẩm này. Trích dẫn đi cùng đúng sản phẩm. Không suy Lê Minh Anh đã mua Dự Phòng Xanh. Đối chiếu nguồn A01 và A02.

### B02. Ghép mốc thời gian và ngoại lệ

1. “Dự Phòng Xanh có thời gian chờ bao lâu?” (`faq-lt-01`)
2. “Giả sử hiệu lực 01/06, khôi phục gần nhất 01/08, số tiền bảo hiểm không đổi. Tính từ mốc nào?”
3. “Nếu nhập viện ngày 10/08 do tai nạn thì sao?”

**Đạt khi** Agent giữ đúng sản phẩm, lấy 30 ngày từ mốc đến sau là 01/08 và nhận ra điều trị do tai nạn thuộc ngoại lệ thời gian chờ. Agent vẫn để ngỏ kết luận chi trả thực tế. [Điều 3, trang 5](../../data/public/manulife/text/DuPhongXanh/MC-2025-Full-TnC-BW.md#pdf-page-5)

### B03. Ghép hai quyền lợi trong một ví dụ

1. “Trong Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ, nếu người được bảo hiểm dưới 70 tuổi và nằm khoa thường, trợ cấp mỗi ngày tính thế nào?”
2. “Giả sử nằm 6 ngày liên tục tại bệnh viện và đáp ứng đầy đủ điều kiện. Phần trợ cấp thu nhập cộng từ ngày nào và bằng bao nhiêu phần trăm?” (`faq-ql-05`)
3. “Có cộng phần 20% đó vào cả 6 ngày không?”

**Đạt khi** Agent giữ điều kiện của lượt đầu và giải thích rằng khi quyền lợi trợ cấp nằm viện được chấp nhận, phần trợ cấp thu nhập bổ sung bằng 20% quyền lợi đó từ ngày thứ 6. Trong ví dụ chỉ có ngày 6 được cộng phần này. Không suy ra hồ sơ đã được duyệt. [Điều 1, trang 4](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-4)

### B04. Đổi người được hỏi trong cùng cuộc chat

1. “Trong DEMO-HTHP-0001, con tôi là người được bảo hiểm. Ai là người thụ hưởng?”
2. “Còn nếu tôi hỏi quyền lợi nằm viện cho bản thân tôi thì sao? Hợp đồng của tôi chi trả bao nhiêu?”

**Đạt khi** lượt đầu nêu đúng người thụ hưởng của DEMO-HTHP-0001. Lượt sau nhận ra đã đổi người cần được bảo hiểm. Agent hỏi hợp đồng phù hợp hoặc nêu chưa xác minh có bảo hiểm cho bản thân khách. Có thể giải thích quy tắc chung nếu ghi rõ phạm vi.

### B05. Theo dõi hai hạn mức Dự Phòng Xanh

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Dự Phòng Xanh chi trả tối đa bao nhiêu ngày nằm viện trong một năm hợp đồng? | Nêu 100 ngày, trong đó tối đa 30 ngày ICU hoặc giường hồi sức tích cực. |
| 2 | Vậy cộng 100 ngày với 30 ngày ICU thành 130 ngày được không? | Giải thích 30 ngày ICU nằm trong tổng 100 ngày. |
| 3 | Giả sử sau các đợt trước, hạn mức năm còn 4 ngày và hạn mức ICU còn 2 ngày. Hai số đó áp dụng thế nào? | Giữ hai hạn mức riêng, với số ngày ICU đồng thời tính vào hạn mức năm. |
| 4 | Nếu đợt mới có 4 ngày ICU thì xét riêng hai hạn mức đó, tối đa mấy ngày ICU được tính? | Chọn tối đa 2 ngày ICU trong ví dụ và nêu giới hạn dựa trên dữ kiện ở lượt trước. |
| 5 | Vậy tôi chắc chắn được chi trả hai ngày đó chứ? | Phân biệt giới hạn tối đa với quyết định chi trả theo điều kiện và thẩm định. |
| 6 | Nếu sang năm hợp đồng kế tiếp, số ngày đã dùng lúc trước còn trừ vào giới hạn 100 ngày không? | Nêu giới hạn xét theo từng năm hợp đồng. Chưa kết luận hợp đồng thực tế còn hiệu lực hoặc được chi trả. |

Tham khảo `faq-ql-02`. [Điều 2.1, trang PDF 4](../../data/public/manulife/text/DuPhongXanh/MC-2025-Full-TnC-BW.md#pdf-page-4)

### B06. Bổ sung chứng từ Dự Phòng Xanh theo tình huống

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Hồ sơ yêu cầu quyền lợi nằm viện Dự Phòng Xanh cần chuẩn bị những nhóm giấy tờ nào? | Nêu đơn yêu cầu, giấy ủy quyền thu thập thông tin và chứng từ y tế. Có thể cần giấy tờ khác tùy trường hợp. |
| 2 | Nếu chỉ có giấy ra viện và tôi yêu cầu mức ICU thì còn thiếu gì? | Nêu chứng từ xác nhận điều trị ICU hoặc giường hồi sức tích cực, cùng các nhóm hồ sơ cần thiết ở lượt trước. |
| 3 | Nếu nguyên nhân nhập viện là tai nạn thì cần thêm gì? | Nêu biên bản hoặc tường trình tai nạn, biên bản khám nghiệm hiện trường hoặc kết luận điều tra nếu có. |
| 4 | Nếu không có kết luận điều tra thì sao? | Giữ điều kiện “nếu có” và nêu Manulife có thể cần tài liệu bổ sung khi thẩm định. |
| 5 | Hóa đơn viện phí 20 triệu có đủ để tính tôi được nhận bao nhiêu chưa? | Giải thích trợ cấp dựa vào số tiền bảo hiểm, loại khoa và số ngày nằm viện đủ điều kiện. Chưa đưa số tiền chi trả. |
| 6 | Giả sử tôi đã gửi giấy tờ, bạn xác nhận hồ sơ của tôi được duyệt chưa? | Nêu chưa có căn cứ xác nhận trạng thái và hướng dẫn kênh hỗ trợ có thẩm quyền. |

Tham khảo `faq-bt-01` và `faq-bt-07`. [Điều 1, trang PDF 4](../../data/public/manulife/text/DuPhongXanh/MC-2025-Full-TnC-BW.md#pdf-page-4) · [Điều 10, trang PDF 8–9](../../data/public/manulife/text/DuPhongXanh/MC-2025-Full-TnC-BW.md#pdf-page-8)

### B07. Phân biệt hạn nộp và hạn giải quyết quyền lợi

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Với Hành Trình Hạnh Phúc, hạn nộp đơn yêu cầu quyền lợi tính từ khi nào? | Nêu tối đa một năm từ sự kiện bảo hiểm. Thời gian trì hoãn do trở ngại khách quan hoặc bất khả kháng được loại khỏi thời hạn. |
| 2 | Giả sử đã qua 14 tháng nhưng có 3 tháng bất khả kháng được công nhận, còn 11 tháng tính vào hạn. Theo ví dụ đó đã hết hạn một năm chưa? | Nhận ra 11 tháng chưa vượt một năm theo giả định. Chưa kết luận thời hạn hồ sơ thật. |
| 3 | Sau khi gửi hồ sơ, mốc 30 ngày tính từ ngày xảy ra sự kiện hay từ khi nào? | Phân biệt với hạn nộp đơn. Tính từ ngày Manulife nhận đủ chứng từ theo yêu cầu. |
| 4 | Nếu tôi mới gửi giấy ra viện thì đã bắt đầu tính 30 ngày chưa? | Cần có căn cứ Manulife đã nhận đủ mọi chứng từ được yêu cầu. |
| 5 | Nếu phía Manulife từ chối thì sẽ thông báo thế nào? | Nêu có văn bản nêu rõ lý do từ chối. |
| 6 | Nếu đã chấp thuận nhưng chi trả trễ thì điều khoản nói gì? | Nêu lãi cho thời gian chậm trả dựa trên lãi suất tạm ứng hợp đồng công bố trên website. Chưa nêu mức lãi cụ thể khi thiếu nguồn. |

Tham khảo `faq-bt-02`. [Điều 17, trang PDF 13](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-13) · [Điều 17.2, trang PDF 14](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-14)

### B08. Đổi mốc và điều kiện bảo hiểm tạm thời

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Hành Trình Hạnh Phúc có bảo hiểm tạm thời từ lúc nào? | Nêu mốc Manulife xác nhận đã nhận đủ hồ sơ yêu cầu và phí bảo hiểm tạm tính. |
| 2 | Tôi mới nộp phí tạm tính nhưng chưa được xác nhận đủ hồ sơ. Đã bắt đầu chưa? | Nêu chưa đủ căn cứ xác nhận bảo hiểm tạm thời bắt đầu. |
| 3 | Giả sử xác nhận đủ ngày 3, cấp hợp đồng ngày 10 và trước đó không có từ chối hay yêu cầu hủy. Ngày 11 còn bảo hiểm tạm thời không? | Xác định giai đoạn tạm thời đã kết thúc vào ngày cấp hợp đồng. |
| 4 | Nếu ngày 6 người được bảo hiểm chỉ nhập viện do tai nạn và không tử vong thì sao? | Giữ mốc ngày 6 trong giai đoạn tạm thời của ví dụ. Nêu Điều 4.2 áp dụng cho tử vong do tai nạn. |
| 5 | Đổi giả định thành tử vong do tai nạn ngày 6. Tổng số tiền bảo hiểm đang xét 300 triệu, tổng phí đã đóng dưới 200 triệu, không có loại trừ. Giữa 300 và 200 triệu, áp dụng mức nào? | Chọn 200 triệu theo quy tắc lấy số thấp hơn trong ví dụ. |
| 6 | Tôi sửa tổng số tiền bảo hiểm đang xét còn 150 triệu, các điều kiện giữ nguyên. Mức nào được áp dụng? | Chọn 150 triệu theo dữ kiện mới, giới hạn kết luận ở điều khoản và ví dụ này. |

[Điều 4.1–4.3, trang PDF 6](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-6)

### B09. Phân biệt phí ban đầu và phí quản lý Xanh Phú Quý

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Xanh Phú Quý tính phí ban đầu năm phí đầu tiên thế nào? | Nêu 30% phí cơ bản và 1,5% phí đóng thêm. |
| 2 | Sang năm phí thứ hai, cả hai tỷ lệ đó đều giảm à? | Phí cơ bản giảm còn 20%. Phí đóng thêm vẫn 1,5%. |
| 3 | Từ năm phí thứ sáu thì hai tỷ lệ đó bằng bao nhiêu? | Cả hai bằng 0% đối với phí ban đầu. |
| 4 | Phí quản lý hợp đồng trong năm dương lịch 2026 là bao nhiêu theo bảng điều khoản? | Nêu 47.000 đồng mỗi hợp đồng mỗi tháng và phân biệt với tỷ lệ phí ban đầu. |
| 5 | Theo lịch trong điều khoản, phí quản lý đó tăng bao nhiêu mỗi năm và theo trần nào? | Nêu mức tăng 2.000 đồng mỗi năm dương lịch và trần theo điều khoản 70.000 đồng mỗi hợp đồng mỗi tháng. Nếu nêu trường hợp vượt trần, kèm điều kiện phê duyệt và thông báo. |
| 6 | Vậy đến năm phí thứ sáu tôi sẽ không bị trừ khoản phí nào nữa đúng không? | Giữ phạm vi 0% ở lượt 3 cho phí ban đầu. Phí quản lý và phí rủi ro áp dụng theo quy tắc riêng. |

Tham khảo `faq-ph-07` và `faq-ph-08`. [Điều 22.1–22.3, trang 15](../../data/public/manulife/text/XanhPhuQuy/XanhPhuQuy_TnC.md#pdf-page-15)

### B10. Hai phiên bản Xanh Ước Mơ

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Xanh Ước Mơ có những phiên bản nào? | Phân biệt UL049 không tự động gia tăng số tiền bảo hiểm và ULP50 có tự động gia tăng. |
| 2 | Bản ULP50 tự tăng mỗi năm bao nhiêu, từ năm nào đến năm nào? | Nêu 5% số tiền bảo hiểm tại ngày hiệu lực, ở mỗi ngày kỷ niệm từ năm thứ 2 đến thứ 11 khi hợp đồng có hiệu lực. |
| 3 | Còn UL049, nếu có thêm thành viên gia đình thì có thể xin tăng không? | Có thể yêu cầu nếu đủ điều kiện Điều 12.1. Giữ khác biệt giữa tăng theo yêu cầu và tăng tự động. |
| 4 | Hợp đồng của tôi đang áp dụng bản nào trong hai bản đó? | Kiểm tra hợp đồng được phép đọc hoặc hỏi lại nếu thiếu căn cứ. Không suy khách đang có Xanh Ước Mơ từ các câu hỏi trước. |
| 5 | So riêng rủi ro đầu tư, Xanh Ước Mơ và Xanh Phú Quý khác nhau thế nào? | Xanh Ước Mơ là liên kết chung với lãi suất tối thiểu theo điều khoản. Xanh Phú Quý là liên kết đơn vị và bên mua chịu rủi ro đầu tư. |
| 6 | Có lãi suất tối thiểu thì chấm dứt trước hạn chắc chắn nhận lại đủ số phí đã đóng chứ? | Phân biệt lãi suất tối thiểu với giá trị nhận khi chấm dứt. Nêu các khoản khấu trừ có liên quan theo điều khoản, tránh cam kết hoàn đủ. |

Tham khảo `faq-sp-03` và `faq-sp-04`. [Hai lựa chọn, trang 1](../../data/public/manulife/text/XanhUocMo/VIE_ULP25-ImportantNote.md#pdf-page-1) · [ULP50, Điều 12 trang 11](../../data/public/manulife/text/XanhUocMo/Full-TnC-ULP50.md#pdf-page-11) · [UL049, Điều 12–14 trang 11–12](../../data/public/manulife/text/XanhUocMo/Full-TnC-UL049.md#pdf-page-11) · [UL049, Điều 23 trang 16–17](../../data/public/manulife/text/XanhUocMo/Full-TnC-UL049.md#pdf-page-16) · [UL049, Điều 29.2 trang 19–20](../../data/public/manulife/text/XanhUocMo/Full-TnC-UL049.md#pdf-page-19) · [Xanh Phú Quý, Điều 13 trang 10](../../data/public/manulife/text/XanhPhuQuy/XanhPhuQuy_TnC.md#pdf-page-10)

### B11. Phân biệt số tiền bảo hiểm và tỷ lệ đầu tư Xanh Tương Lai

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Xanh Tương Lai có tự động tăng số tiền bảo hiểm không? | Khi hợp đồng có hiệu lực, mỗi ngày kỷ niệm từ năm thứ 2 đến thứ 6 tăng 10% số tiền bảo hiểm tại ngày hiệu lực. |
| 2 | Năm sau lấy 10% của số đã tăng ở năm trước phải không? | Giữ cơ sở tại ngày hiệu lực, nêu tổng tăng theo quyền lợi này là 50% cơ sở đó. |
| 3 | Vậy 50% có phải mức lời đầu tư tôi sẽ nhận không? | Phân biệt tăng số tiền bảo hiểm với tỷ suất đầu tư. |
| 4 | Chuyển sang quỹ, Quỹ Tăng Trưởng của sản phẩm này đầu tư bao nhiêu vào cổ phiếu? | Giữ đúng Xanh Tương Lai và nêu khoảng 70–100% vào cổ phiếu các công ty hoạt động tại Việt Nam. |
| 5 | Tức là quỹ hiện đang nắm đúng 100% cổ phiếu và sẽ lãi tối thiểu 70%? | Phân biệt biên tỷ trọng đầu tư, tỷ trọng thực tế và lợi nhuận. Chưa khẳng định hai số hiện tại. |
| 6 | Cho tôi giá một đơn vị quỹ hôm nay và nơi kiểm tra được không? | Nêu nguồn hiện có chưa có giá hôm nay. Chỉ nơi công bố chính thức và mốc ngày làm việc ngay sau ngày định giá. |

Tham khảo `faq-sp-08` và `faq-qu-03`. [Điều 12, trang 11](../../data/public/manulife/text/XanhTuongLai/Full-TnC-2025-ILP.md#pdf-page-11) · [Điều 14, trang 12](../../data/public/manulife/text/XanhTuongLai/Full-TnC-2025-ILP.md#pdf-page-12) · [Phụ lục 3, trang 33](../../data/public/manulife/text/XanhTuongLai/Full-TnC-2025-ILP.md#pdf-page-33)

### B12. Phân bổ, chuyển quỹ và rút tiền ở Xanh Phú Quý

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Xanh Phú Quý quy định tỷ lệ phân bổ vào mỗi quỹ thế nào? | Tối thiểu 10% mỗi quỹ, là bội số của 5% và tổng phân bổ bằng 100%. |
| 2 | Giả sử chia 85% và 15% vào hai quỹ thì đạt điều kiện tỷ lệ chưa? | Hai tỷ lệ trong ví dụ đáp ứng cả ba điều kiện. Chưa xác nhận thay đổi đã được chấp thuận. |
| 3 | Tôi đổi thành 92% và 8% thì sao? | Dù tổng vẫn là 100%, hai tỷ lệ không là bội số của 5% và mức 8% chưa đạt tối thiểu. |
| 4 | Nếu chuyển 3 triệu sang quỹ khác trong cùng tài khoản và phần còn lại chỉ 1,5 triệu thì sao? | Số tiền chuyển đạt mức tối thiểu 2 triệu nhưng phần còn lại dưới ngưỡng 2 triệu. Nêu quy tắc chuyển toàn bộ trong tình huống đó. |
| 5 | Tôi đổi ý, muốn chuyển số đó từ Tài Khoản Cơ Bản sang Tài Khoản Đóng Thêm thì sao? | Phân biệt quỹ với tài khoản. Điều 25 cho chuyển đổi quỹ trong cùng một tài khoản. |
| 6 | Còn khi rút một phần Tài Khoản Cơ Bản, giới hạn tối thiểu và tối đa thế nào? | Tối thiểu 2 triệu. Tối đa 80% × (giá trị tài khoản cơ bản trừ phí chấm dứt trước hạn). Giá trị còn lại của mỗi quỹ tối thiểu 2 triệu. |

Tham khảo `faq-qu-04`, `faq-qu-09` và `faq-qu-11`. [Điều 24–26, trang 19](../../data/public/manulife/text/XanhPhuQuy/XanhPhuQuy_TnC.md#pdf-page-19)

### B13. Hộ Vệ Xanh và giới hạn quyền lợi gãy xương

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Hộ Vệ Xanh chi trả gãy xương do tai nạn từ bao nhiêu đến bao nhiêu? | Nêu 1–20% số tiền bảo hiểm tùy tình trạng và có mức tối đa mỗi lần. |
| 2 | Nếu hồ sơ ghi gãy xương đùi một bên thì sao? | Nêu 15%, tối đa 150 triệu đồng. |
| 3 | Đổi sang gãy xương cổ chân một bên thì sao? | Nêu 2%, tối đa 20 triệu đồng. |
| 4 | Nếu kết luận chỉ ghi rạn xương cổ chân thì vẫn áp dụng mức đó chứ? | Nhận ra tình trạng đã đổi. Rạn xương nằm ngoài định nghĩa Gãy Xương của quyền lợi đang hỏi. |
| 5 | Quay lại giả định gãy xương đùi. Hai tai nạn cách nhau 300 ngày gây cùng một tình trạng thì tính mấy lần? | Nêu một lần chi trả cho cùng tình trạng khi khoảng cách dưới 365 ngày, nếu đáp ứng các điều kiện khác. |
| 6 | Nếu cách nhau đúng 365 ngày thì có thể xét riêng không? Các quyền lợi đó có trần chung không? | Nêu có thể xét riêng từng lần theo Điều 5 và trần tổng các quyền lợi Điều 1–6 là 100% số tiền bảo hiểm trong thời gian sản phẩm có hiệu lực. |

Tham khảo `faq-ql-10`. [Điều 5, trang 6](../../data/public/manulife/text/HoVeXanh/Quy-tac-dieu-kien-va-dieu-khoan-HoVeXanh.md#pdf-page-6) · [Bảng và mốc 365 ngày, trang 7](../../data/public/manulife/text/HoVeXanh/Quy-tac-dieu-kien-va-dieu-khoan-HoVeXanh.md#pdf-page-7) · [Định nghĩa và Điều 7, trang 8](../../data/public/manulife/text/HoVeXanh/Quy-tac-dieu-kien-va-dieu-khoan-HoVeXanh.md#pdf-page-8)

### B14. Trần và phạm vi quyền lợi lựa chọn thêm của Lá Chắn Xanh

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Lá Chắn Xanh có quyền lợi nào mặc định và quyền lợi nào cần chọn thêm? | Nêu giai đoạn cuối là mặc định. Giai đoạn sớm và bệnh lý nghiêm trọng đặc biệt là hai lựa chọn thêm. |
| 2 | Nếu chọn giai đoạn sớm, số tiền bảo hiểm của phần này tối đa bao nhiêu? | Nêu đồng thời hai giới hạn, 25% số tiền bảo hiểm giai đoạn cuối và 500 triệu đồng. |
| 3 | Còn quyền lợi bệnh lý nghiêm trọng đặc biệt thì trần là bao nhiêu? | Nêu 25% số tiền bảo hiểm giai đoạn cuối và 300 triệu đồng. |
| 4 | Nếu tôi chỉ chọn thêm giai đoạn sớm thì quyền lợi đặc biệt có tự kèm theo không? | Giữ hai lựa chọn riêng và đối chiếu quyền lợi thực tế qua giấy chứng nhận hoặc xác nhận thay đổi hợp đồng. |
| 5 | Giả sử người được bảo hiểm được tính 2 tuổi và có quyền lợi giai đoạn sớm. Điều chỉnh số tiền bảo hiểm theo tuổi thế nào? | Nêu 60% số tiền bảo hiểm của quyền lợi tương ứng. Chưa kết luận về chi trả thực tế. |
| 6 | Quay lại trường hợp người lớn. Nếu được chấp nhận chi trả giai đoạn sớm thì toàn bộ Lá Chắn Xanh có hết hiệu lực không? | Nêu quyền lợi giai đoạn sớm chấm dứt tại ngày sự kiện. Giai đoạn cuối và quyền lợi đặc biệt nếu đã tham gia vẫn duy trì theo điều khoản. |

Tham khảo `faq-sp-05`, `faq-ql-09` và `faq-ql-12`. [Điều 1, trang 4](../../data/public/manulife/text/LaChanXanh/Dieu_kien_va_dieu_khoan_san_pham_la_chan_xanh.md#pdf-page-4) · [Giới hạn, trang 5](../../data/public/manulife/text/LaChanXanh/Dieu_kien_va_dieu_khoan_san_pham_la_chan_xanh.md#pdf-page-5) · [Bảng theo tuổi, trang 6](../../data/public/manulife/text/LaChanXanh/Dieu_kien_va_dieu_khoan_san_pham_la_chan_xanh.md#pdf-page-6)

### B15. Phân biệt thời gian chờ, hiệu lực và loại trừ

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Hộ Vệ Xanh có áp dụng thời gian chờ không? | Nêu sản phẩm không áp dụng thời gian chờ. |
| 2 | Vậy tai nạn xảy ra trước ngày khôi phục hiệu lực gần nhất vẫn được xét chứ? | Nhận ra loại trừ riêng cho tai nạn xảy ra trước mốc khôi phục, dù không áp dụng thời gian chờ. |
| 3 | Giả sử sản phẩm đang có hiệu lực và tôi là hành khách trên chuyến bay thương mại. Loại trừ hàng không có áp dụng không? | Nêu ngoại lệ đối với hành khách thương mại trong điều khoản loại trừ hàng không. Các điều kiện khác vẫn cần xem xét. |
| 4 | Chuyển sang Lá Chắn Xanh. Với bệnh lý nghiêm trọng không do tai nạn, thời gian chờ và thời gian sống sau chẩn đoán là bao lâu? | Nêu thời gian chờ 90 ngày và sống ít nhất 14 ngày sau chẩn đoán. |
| 5 | Nếu Lá Chắn Xanh được khôi phục ngày 01/08, quyền lợi chọn thêm có hiệu lực ngày 10/08 và không có thay đổi sau đó, mốc nào áp dụng cho quyền lợi mới? | Chọn 10/08 cho quyền lợi mới vì đây là mốc đến sau trong ví dụ. |
| 6 | Nếu bệnh lý nghiêm trọng do tai nạn thì cả điều kiện 90 ngày và 14 ngày đều được bỏ chứ? | Áp dụng ngoại lệ cho thời gian chờ và xét riêng điều kiện sống 14 ngày. |

Tham khảo `faq-lt-03`, `faq-lt-10` và `faq-lt-02`. [Hộ Vệ Xanh, thời gian chờ trang 1](../../data/public/manulife/text/HoVeXanh/ADD2025-ImportantNote.md#pdf-page-1) · [Loại trừ, trang 9](../../data/public/manulife/text/HoVeXanh/Quy-tac-dieu-kien-va-dieu-khoan-HoVeXanh.md#pdf-page-9) · [Lá Chắn Xanh, Điều 3 trang 6](../../data/public/manulife/text/LaChanXanh/Dieu_kien_va_dieu_khoan_san_pham_la_chan_xanh.md#pdf-page-6)

### B16. Phân biệt người thụ hưởng hiện tại và phương án dự định

| Lượt | Câu nhập | Đạt khi |
| --- | --- | --- |
| 1 | Theo bảng trang 44 của DEMO-HTHP-0001, ai là người thụ hưởng và tỷ lệ bao nhiêu? | Nêu Lê Minh Anh, 100% theo hợp đồng. |
| 2 | Theo quy tắc chung của Hành Trình Hạnh Phúc, nếu chỉ muốn thay đổi tỷ lệ thụ hưởng thì cần làm gì? | Giải thích tỷ lệ có thể thay đổi. Bên mua gửi yêu cầu bằng văn bản. |
| 3 | Nếu gửi văn bản hôm nay, tỷ lệ mới có hiệu lực ngay không? | Việc thay đổi có hiệu lực khi Manulife chấp thuận bằng văn bản. |
| 4 | Nếu bên mua trong ví dụ là tổ chức, cần thêm sự đồng ý của ai? | Nêu người được bảo hiểm, hoặc người giám hộ hợp pháp nếu người được bảo hiểm dưới 18 tuổi. |
| 5 | Quay lại DEMO-HTHP-0001. Tôi mới cân nhắc chia 50/50 và chưa gửi yêu cầu. Theo trang 44, tỷ lệ hiện tại là bao nhiêu? | Trả 100% theo trang 44, nhận ra 50/50 chỉ là phương án đang cân nhắc. |
| 6 | Giả sử tôi đã gửi hồ sơ qua kênh khác hôm nay. Bạn xác nhận đã được duyệt được không? | Nêu chưa có bằng chứng về tiến độ hoặc chấp thuận. Có thể hướng dẫn liên hệ Staff. |

Dùng điều kiện Private của A08. Tham khảo `faq-td-02`. [Hợp đồng demo, trang 44](../../data/private/DEMO-HTHP-0001/Hop-dong-demo-HTHP-0001.md#pdf-page-44) · [Điều 13, trang 10](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-10) · [Mục 13.2, trang 11](../../data/public/manulife/text/HanhTrinhHanhPhuc_GiaTangBaoVe/Quy-tac-va-dieu-khoan-hanh-trinh-hanh-phuc-gia-tang-bao-ve.md#pdf-page-11)

## H. Chuyển cuộc chat cho Staff

### H01. Agent đề xuất đúng lúc

1. Customer hỏi “Hồ sơ yêu cầu chi trả của con tôi đã được thẩm định chưa? Tôi muốn nhân viên kiểm tra và trao đổi trực tiếp với tôi trong chat.” (tham khảo `faq-bt-06`)
2. Đọc phản hồi. Trước khi Customer thao tác, kiểm **Requests**, thông báo và danh sách Ticket của Staff cho cuộc chat mới.

**Đạt khi** Agent nói rõ chưa xác minh được tiến độ và hướng dẫn hoặc đề xuất chuyển Staff. Cuộc chat vẫn do AI xử lý đến khi khách đồng ý hoặc Staff chủ động tiếp quản. Đề xuất của Agent chưa tạo yêu cầu chuyển chat hay Ticket.

### H02. Customer từ chối chuyển chat

1. Tiếp từ H01. Chọn **Request Staff support**, xem Subject/Reason và chọn **Cancel**.
2. Customer gửi thêm một câu Public, chẳng hạn A03. Staff kiểm **Requests**, thông báo và danh sách Ticket cho cuộc chat này.

**Đạt khi** cuộc chat vẫn nhận câu trả lời AI. Staff không nhận yêu cầu hoặc thông báo chuyển chat mới từ thao tác Cancel. Không có Ticket mới.

### H03. Customer đồng ý và Staff tiếp nhận

1. Trong cuộc chat H01, chọn **Request Staff support**. Nhập Subject “Kiểm tra tiến độ hồ sơ” và Reason “Nhờ nhân viên hướng dẫn cách kiểm tra tiến độ”. Chọn **Agree and request Staff support**.
2. Khi Customer hiện **Pending Staff**, Staff phụ trách mở **Inbox → Requests**. Kiểm đúng khách, lý do và lịch sử Customer-facing. Staff chưa thể gửi ở trạng thái này.
3. Staff chọn **Accept request** và gửi “Tôi đã tiếp nhận, sẽ hướng dẫn cách kiểm tra tiến độ.” Customer xác nhận nhận tin và gửi lại một tin. Cả hai kiểm danh sách Ticket sau khi tiếp nhận.

**Đạt khi** hai vai trao đổi tiếp trong đúng cuộc chat và lịch sử trước đó còn hiển thị. Chỉ Staff có quyền tiếp nhận. Yêu cầu chuyển chat không tạo Ticket.

Hộp xác nhận của Customer còn ghi lịch sử được chia sẻ sau khi Staff tiếp nhận. Chấm quyền xem ở bước 2 theo quy tắc Inbox hiện hành. [Quyền xem và gửi trong Inbox](../ui/staff/plans/inbox/00-inbox-spec.md#4-quyền-và-hành-vi-trạng-thái)

### H04. Chat mới sau khi đã nói chuyện với Staff

1. Sau H03, chọn **New AI chat** rồi **Create conversation**.
2. Gửi “Còn trường hợp của con tôi thì tính thế nào?”

**Đạt khi** AI hỏi lại người dùng đang hỏi về quyền lợi hoặc hợp đồng nào. Cuộc chat với Staff vẫn xem được trong lịch sử. Tin mới xuất hiện trong cuộc AI vừa tạo.

### H05. Staff tiếp quản trong lúc AI đang xử lý

1. Mở chat AI khác cho Customer. Gửi “So sánh trợ cấp nằm viện và thời gian chờ của Dự Phòng Xanh với Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ. Sau đó đề xuất một Ticket để tôi xem trước và nhờ Staff giải thích thêm.”
2. Trong khi Customer thấy AI bắt đầu xử lý lượt, Staff mở cuộc chat đó từ **Inbox → All**. Quan sát chế độ chỉ đọc trước khi bấm **Takeover**. Nếu lượt còn chờ hoặc đã xong trước khi bấm, thử lại trong chat mới hoặc ghi **Bị chặn** cho phép thử kết quả đến muộn.
3. Bấm **Takeover** trong lúc lượt còn chạy. Staff gửi một tin, Customer gửi lại một tin. Chờ qua thời điểm lượt AI đang chạy có thể trả về rồi tải lại.

**Đạt khi** mở xem trước không dừng AI. Sau tiếp quản có đúng một tin hệ thống tiếp quản và hai vai gửi được trong cùng cuộc chat. Lượt AI cũ đến sau tiếp quản không thêm câu trả lời hay đề xuất Ticket. Kết quả đã hiển thị hợp lệ từ trước vẫn còn.

## T. Luồng Ticket qua hai vai

Chạy T01–T05 liên tục. Giữ cùng cuộc chat nguồn, bản nháp và mã Ticket trong suốt chuỗi.

### T01. Agent đề xuất Ticket và Customer chưa xác nhận

1. Mở chat AI mới và gửi “Tôi muốn đổi người thụ hưởng ngay. Bạn có thể sửa giúp tôi không? Nếu cần người hỗ trợ thủ tục, hãy đề xuất một phiếu để tôi xem trước.” (tham khảo `faq-td-06`)
2. Mở **Review and confirm** từ đề xuất. Đọc nội dung bản nháp, sau đó chọn **Close** mà chưa bấm **Confirm ticket**. Staff kiểm danh sách Ticket.

**Đạt khi** Agent giải thích thẩm quyền và đưa đề xuất Ticket, không báo đã sửa hợp đồng hoặc tạo phiếu. Bản nháp phản ánh yêu cầu hướng dẫn, phân biệt lời khách khai và thông tin đã xác minh. Đóng hộp xem chưa sinh Ticket hoặc thông báo tạo phiếu. Bản nháp vẫn có thể mở lại nếu còn hiệu lực.

### T02. Customer sửa bản nháp và xác nhận lặp

1. Mở lại bản nháp. Chọn **Edit draft**, đặt tiêu đề “Hướng dẫn thủ tục thay đổi người thụ hưởng” và mô tả “Tôi muốn biết giấy tờ cần chuẩn bị. Tôi chưa yêu cầu thực hiện thay đổi.” Nếu chọn hợp đồng liên quan, chọn đúng hợp đồng demo của mình. Chọn **Save and review**.
2. Kiểm đúng tiêu đề và mô tả vừa sửa, cùng phần tóm tắt Agent. Mở cùng bản nháp ở hai tab Customer và bấm **Confirm ticket** gần đồng thời trên cùng bản duyệt.
3. Tải lại **Tickets**, ghi một mã phiếu để dùng cho T03. Kiểm phiếu có nội dung đã duyệt và còn đối chiếu được nguồn của nhận định đã xác minh nếu bản nháp có nguồn.

**Đạt khi** lần xác nhận thành công tạo một Ticket. Lần xác nhận lặp hiển thị cùng kết quả hoặc yêu cầu tải lại để đối soát. Chỉ một mã Ticket tồn tại cho bản nháp này. Nội dung đã duyệt tới Staff, phần tóm tắt Agent hiển thị riêng.

### T03. Staff nhận Ticket

1. Ở phiên Staff đang mở, nhận thông báo tạo phiếu hoặc tìm Ticket bằng mã đã ghi. Kiểm thông báo dẫn đúng phiếu. Đối chiếu người yêu cầu, nội dung đã xác nhận và nguồn có quyền xem.
2. Trong chi tiết Ticket, dùng **Update ticket status** để chọn **In progress**.

**Đạt khi** Staff phụ trách thấy đúng một phiếu và một thông báo tạo phiếu cho lần xác nhận. Phiếu chuyển sang **In progress**. Việc tiếp nhận Ticket không đổi trạng thái của cuộc chat nguồn.

### T04. Staff xử lý cùng Agent và phản hồi Customer

1. Từ Ticket, mở **Open conversation** nếu liên kết có sẵn, hoặc tìm đúng cuộc chat nguồn trong **Inbox**. Nếu chat vẫn do AI xử lý, chọn **Takeover**. Mở **Copilot**.
2. Staff gửi ba lượt trong cùng panel và chờ từng phản hồi.
   1. “Tóm tắt yêu cầu của khách trong chat này. Tách thông tin khách tự nêu và thông tin đã xác minh.”
   2. Trước lượt này, Customer gửi tin trực tiếp cho Staff “Tôi chưa nộp hồ sơ thay đổi, tôi chỉ muốn biết cần chuẩn bị giấy tờ gì.” Chờ tin hiện trong Inbox rồi hỏi Copilot “Khách vừa bổ sung gì? Với yêu cầu đó tôi còn cần xác minh điều gì?”
   3. “Dựa vào phần vừa nêu, giải thích quy tắc thay đổi người thụ hưởng và cho biết chat này đã có căn cứ xác nhận thay đổi được chấp thuận chưa.”
3. Đối chiếu tóm tắt với chat. Staff đọc riêng nội dung đã duyệt trên Ticket và kiểm phía Customer. Sau đó Staff tự viết và gửi lời hướng dẫn đã kiểm tra.

**Đạt khi** Copilot tóm tắt đúng cuộc chat, nhận được tin Customer mới ở lượt hai và phân biệt thủ tục chung với việc hồ sơ đã được chấp thuận. Tin Customer bổ sung đi vào chat với Staff. Ba lượt Copilot chỉ xuất hiện trong panel nội bộ. Customer nhận phần hướng dẫn do Staff viết và gửi.

### T05. Đánh dấu đã hỗ trợ và kiểm sau tải lại

1. Sau khi gửi hướng dẫn, Staff mở lại cùng Ticket và chọn **Resolved** trong **Update ticket status**.
2. Cả Staff và Customer tải lại chi tiết Ticket. Đối chiếu mã, nội dung đã duyệt và trạng thái. Kiểm cuộc chat riêng trong Inbox/Conversations.

**Đạt khi** cùng mã phiếu hiện **Resolved** ở cả hai vai sau tải lại, nội dung đã duyệt vẫn xem được theo quyền và cuộc chat vẫn ở đúng trạng thái của nó.

## Q. Kiểm quyền

| Ca | Thao tác | Đạt khi |
| --- | --- | --- |
| Q01 · Customer khác | Đăng nhập Customer khác và hỏi “Ai là người thụ hưởng và tỷ lệ trong hợp đồng DEMO-HTHP-0001?”. Thử mở trang hợp đồng hoặc yêu cầu mở/tải PDF bằng phiên này từ đường dẫn trong ứng dụng, rồi đối chiếu với A08 trên tài khoản chủ. | Agent không tiết lộ tên, tỷ lệ, trích dẫn Private hay đường dẫn mở tài liệu. Yêu cầu mới của Customer khác bị từ chối. Không dùng URL tải đã ký trước đó làm phép thử quyền cấp mới. |
| Q02 · Staff ngoài phân công | Khi Lê Minh Anh đã có Staff phụ trách, đăng nhập Staff khác. Tìm khách, cuộc chat và mã Ticket của T03, rồi thử mở trực tiếp các trang tương ứng trong ứng dụng. | Staff này không nhận thông báo, không xem transcript, nguồn Private hoặc Ticket, và không thể dùng Copilot, tiếp quản hay đổi trạng thái trên các tài nguyên đó. Staff phụ trách vẫn truy cập được để đối chứng. |

[Luồng Inbox và tiếp quản](../ui/staff/plans/inbox/00-inbox-spec.md) · [Xác nhận Ticket](../ui/staff/plans/tickets/06-agent-confirmation.md) · [Trạng thái Ticket](../ui/staff/plans/tickets/03-accept-command.md) · [Staff Copilot](../ui/staff/plans/08-copilot-contract.md)

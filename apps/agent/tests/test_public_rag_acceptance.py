"""Run with python apps/agent/tests/test_public_rag_acceptance.py -v.

LIFE_AGENT_PUBLIC_PDF_ROOT enables original-PDF checks (requires pypdf).
LIFE_AGENT_ACCEPTANCE_CAPTURE replays a JSON object containing products (all
Core catalog rows), sources (current public document metadata keyed by versionId,
each with documentId/title/product), and cases keyed by PROMPTS (each a Core AI
transcript message or {"failure": "SAFE_CODE"}).

Alternatively, LIFE_AGENT_ACCEPTANCE_LOCAL_URL enables the live gateway checks.
Set LIFE_AGENT_ACCEPTANCE_EMAIL and LIFE_AGENT_ACCEPTANCE_PASSWORD to a seeded
synthetic Customer. A live check sends the selected public-only prompt once in a
fresh conversation. The normal Core chat retention applies to the resulting turn.
"""
from __future__ import annotations

import hashlib
import http.cookiejar
import json
import os
import re
import time
import unicodedata
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path


REPO = Path(__file__).resolve().parents[3]
MANIFEST = REPO / "data/public/manifest-manulife-text.json"
DU_PHONG = "Dự Phòng Xanh"
HO_VE = "Hộ Vệ Xanh"
DU_PHONG_PATH = "DuPhongXanh/MC-2025-Full-TnC-BW.pdf"
# Stable Core dev-seed IDs for the manifest's Hộ Vệ Xanh and Dự Phòng Xanh terms.
AG05_TERMS_IDS = {
    HO_VE: "be2f48ea-03ec-4dc3-a02d-09e361c00f90",
    DU_PHONG: "3bf4318f-7940-46ce-a2f4-8077b1dfbc56",
}
PROMPTS = {
    "catalog": "Danh mục sản phẩm bảo hiểm đang hoạt động hiện có bao nhiêu sản phẩm? Hãy liệt kê đầy đủ tên từng sản phẩm.",
    "multipart": "Với Dự Phòng Xanh, trợ cấp mỗi ngày ICU và khoa thường là bao nhiêu, tối đa bao nhiêu ngày trong mỗi năm hợp đồng (tổng và ICU), và thời gian chờ là bao lâu, tính từ mốc nào, có ngoại lệ gì?",
    "sources": "So sánh quyền lợi tử vong do tai nạn của Hộ Vệ Xanh với trợ cấp nằm viện của Dự Phòng Xanh. Nêu mức chi trả của từng sản phẩm và trích riêng đúng tài liệu của từng sản phẩm.",
    "ho_ve_death": "Hộ Vệ Xanh chi trả bao nhiêu khi người được bảo hiểm tử vong do tai nạn? Nêu điều kiện hiệu lực, khoản đã chi phải trừ nếu có và trích đúng điều khoản.",
    "du_phong_hospital": "Dự Phòng Xanh chi trả bao nhiêu mỗi ngày nằm viện ở khoa thường và ICU? Trích đúng điều khoản.",
    "source_page": "Theo Điều 3 trong quy tắc và điều khoản Dự Phòng Xanh, thời gian chờ là bao nhiêu ngày? Trích đúng Điều 3 của bản quy tắc và điều khoản.",
    "lachan": "Với Lá Chắn Xanh, nếu đã được chi quyền lợi bệnh lý nghiêm trọng giai đoạn sớm rồi cùng bệnh tiến triển đến giai đoạn cuối, tôi còn được xem xét quyền lợi nào? Nêu các quyền lợi bắt buộc và tùy chọn, giới hạn chi trả, điều kiện thời gian chờ và sống sau chẩn đoán của giai đoạn cuối, và dẫn điều khoản.",
}


def normalized(text):
    text = unicodedata.normalize("NFC", text).casefold()
    text = re.sub(r"[*_`]", "", text.replace("\\%", "%"))
    return " ".join(text.split())


class OriginalPdfAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = os.environ.get("LIFE_AGENT_PUBLIC_PDF_ROOT")
        if not root:
            raise unittest.SkipTest("Set LIFE_AGENT_PUBLIC_PDF_ROOT to the original public PDF directory")
        from pypdf import PdfReader

        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        cls.source = next(s for s in manifest["sources"] if s["source_relative_path"] == DU_PHONG_PATH)
        cls.pdf = Path(root) / DU_PHONG_PATH
        cls.reader = PdfReader(cls.pdf)
        cls.markdown = (REPO / cls.source["output_markdown"]).read_text(encoding="utf-8")

    def sections(self, page):
        marker = rf'<a id="pdf-page-{page}"></a>\s*## Trang PDF {page}\s*\n'
        found = list(re.finditer(marker, self.markdown))
        self.assertEqual(len(found), 1, f"Markdown should have one exact page {page} anchor")
        markdown_page = re.split(r'<a id="pdf-page-\d+"></a>', self.markdown[found[0].end():], maxsplit=1)[0]
        return self.reader.pages[page - 1].extract_text(extraction_mode="layout"), markdown_page

    def test_original_identity_and_page_four_rates_limits_and_table_cells(self):
        self.assertEqual(hashlib.sha256(self.pdf.read_bytes()).hexdigest(), self.source["source_sha256"])
        self.assertEqual(len(self.reader.pages), self.source["source_page_count"])
        source, generated = self.sections(4)
        for text in (source, generated):
            for fact in ("300% Số Tiền Bảo Hiểm", "100% Số Tiền Bảo Hiểm", "100 Ngày Nằm Viện", "30 Ngày Nằm Viện"):
                with self.subTest(fact=fact):
                    self.assertIn(normalized(fact), normalized(text))
        for number, label, days in (
            (3, "Nhóm bệnh cơ-xương-khớp", 14),
            (6, "Nhóm bệnh của hệ tim mạch", 12),
            (20, "Nhóm bệnh nhiễm siêu vi kèm sốt cao", 6),
        ):
            with self.subTest(row=number):
                self.assertRegex(source, rf"(?m)^\s*{number} +{label} +{days}\s*$")
                self.assertRegex(generated, rf"(?m)^\| {number} \| {label} \| {days} \|$")

    def test_markdown_retains_clause_number_before_icu_benefit(self):
        source, generated = self.sections(4)
        clause = r"\b1\.1\.\s+300%"
        self.assertRegex(source, clause, "Original PDF page 4 places 1.1 before the ICU benefit")
        self.assertRegex(generated, clause, "Markdown page 4 must preserve the ICU benefit's clause boundary")

    def test_original_and_markdown_page_five_keep_waiting_rules(self):
        source, generated = self.sections(5)
        for rule in (
            "30 ngày", "ngày nào đến sau", "ngày hiệu lực của sản phẩm này",
            "ngày khôi phục hiệu lực gần nhất", "áp dụng cho phần tăng thêm",
            "điều trị do tai nạn", "số tiền bảo hiểm thấp hơn", "tái tục sản phẩm này",
        ):
            with self.subTest(rule=rule):
                self.assertIn(rule, normalized(source))
                self.assertIn(rule, normalized(generated))


class _RejectRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None


class _LocalGateway:
    def __init__(self, url):
        origin = urllib.parse.urlsplit(url)
        if (origin.scheme not in {"http", "https"} or origin.hostname not in {"localhost", "127.0.0.1", "::1"}
                or origin.username or origin.password or origin.path not in {"", "/"} or origin.query or origin.fragment):
            raise ValueError("Use the local Compose gateway origin")
        email = os.environ.get("LIFE_AGENT_ACCEPTANCE_EMAIL", "")
        password = os.environ.get("LIFE_AGENT_ACCEPTANCE_PASSWORD")
        if not email.endswith("@dev.example.invalid") or not password:
            raise ValueError("Set the seeded synthetic Customer email and password")
        self.url = url.rstrip("/")
        self.csrf = ""
        self.opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
            _RejectRedirects(),
        )
        self.csrf = self.request("auth/login", {"email": email, "password": password})["csrfToken"]

    def request(self, path, body=None):
        headers = {"Origin": self.url, "X-Auth-Request": "1"}
        data = None
        if body is not None:
            headers.update({"Content-Type": "application/json", "X-CSRF-Token": self.csrf})
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(f"{self.url}/api/v1/{path}", data=data, headers=headers)
        try:
            with self.opener.open(request, timeout=15) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            raise AssertionError(f"Gateway {path.split('?')[0]} returned HTTP {error.code}") from None
        except urllib.error.URLError as error:
            raise AssertionError(f"Local gateway unavailable ({type(error.reason).__name__})") from None

    def products(self):
        page_size = 2
        first = self.request(f"products?page=1&pageSize={page_size}")
        products = list(first["items"])
        for page in range(2, (first["total"] + page_size - 1) // page_size + 1):
            data = self.request(f"products?page={page}&pageSize={page_size}")
            if data["total"] != first["total"]:
                raise AssertionError("Core active catalog changed during pagination")
            products.extend(data["items"])
        if len(products) != first["total"] or len({product["id"] for product in products}) != first["total"]:
            raise AssertionError("Core catalog pagination has missing or duplicate rows")
        return products

    def sources(self, products, citations):
        sources = {}
        remaining = {citation["versionId"] for citation in citations}
        for product in products:
            if not remaining:
                break
            path = f"products/{product['id']}/documents"
            cursor = None
            while remaining:
                data = self.request(f"{path}?limit=50" + (f"&cursor={cursor}" if cursor else ""))
                for document in data["items"]:
                    version = document["versionId"]
                    if version in remaining:
                        sources[version] = {**document, "product": product["name"]}
                        remaining.remove(version)
                if not data["pageInfo"]["hasMore"]:
                    break
                next_cursor = data["pageInfo"]["nextCursor"]
                if not next_cursor or next_cursor == cursor:
                    raise AssertionError("Core product documents pagination did not advance")
                cursor = next_cursor
        return sources

    def turn(self, name):
        path = "customers/me/conversations"
        conversation = self.request(path, {"clientRequestId": str(uuid.uuid4()), "kind": "AI",
                                          "subject": f"Public RAG acceptance ({name})"})["conversation"]
        detail_path = f"{path}/{conversation['id']}"
        path = f"{detail_path}/messages"
        self.request(path, {"clientMessageId": str(uuid.uuid4()), "expectedVersion": conversation["controlVersion"],
                            "content": PROMPTS[name]})
        deadline = time.monotonic() + 150
        while time.monotonic() < deadline:
            messages = self.request(f"{path}?limit=20")["items"]
            for message in messages:
                if message["senderType"] == "AI_AGENT":
                    return message
            if self.request(detail_path)["conversation"].get("aiReplyStatus") == "FAILED":
                return {"failure": "AGENT_RUN_FAILED"}
            time.sleep(3)
        return {"failure": "NO_AI_MESSAGE_BEFORE_TIMEOUT"}


class PublicRagAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        capture = os.environ.get("LIFE_AGENT_ACCEPTANCE_CAPTURE")
        url = os.environ.get("LIFE_AGENT_ACCEPTANCE_LOCAL_URL")
        if capture:
            cls.capture = json.loads(Path(capture).read_text(encoding="utf-8-sig"))
            cls.products = cls.capture["products"]
            cls.gateway = None
        elif url:
            cls.capture = None
            cls.gateway = _LocalGateway(url)
            cls.addClassCleanup(cls.gateway.request, "auth/logout", {})
            cls.products = cls.gateway.products()
        else:
            raise unittest.SkipTest("Set LIFE_AGENT_ACCEPTANCE_CAPTURE or LIFE_AGENT_ACCEPTANCE_LOCAL_URL")

    def answer(self, case):
        if self.capture is not None:
            self.assertIn(case, self.capture["cases"], f"Capture is missing case {case}")
            message = self.capture["cases"][case]
        else:
            message = self.gateway.turn(case)
        self.assertNotIn("failure", message, f"{case} yielded {message.get('failure')}")
        self.assertTrue(message.get("content"), f"{case} has no AI answer")
        return message

    def check_claims(self, text, claims):
        for label, pattern in claims.items():
            with self.subTest(claim=label):
                self.assertRegex(text, pattern, label)

    def citation_sources(self, citations):
        if self.capture is not None:
            return self.capture.get("sources", {})
        return self.gateway.sources(self.products, citations)

    def source_pages(self, message, expected):
        citations = message.get("citations", [])
        documents = self.citation_sources(citations)
        pages = {}
        for citation in citations:
            source = documents.get(citation["versionId"])
            self.assertIsNotNone(source, "Citation version is missing from the Core public catalog")
            self.assertEqual(citation["documentId"], source["documentId"], "Citation document and version disagree")
            self.assertEqual(citation["label"], source["title"], "Citation label does not match public catalog")
            product = normalized(source["product"])
            self.assertIn(product, expected, "Citation belongs to an unrelated product")
            if normalized(source["title"]).startswith("quy tắc và điều khoản"):
                locator = citation.get("sourceLocation") or {}
                pages.setdefault(product, set()).update(locator.get("pages") or [citation["page"]])
        for product, required in expected.items():
            with self.subTest(source=product):
                self.assertTrue(required.issubset(pages.get(product, set())),
                                f"Expected terms PDF pages {required}, cited {pages.get(product, set())}")

    def test_catalog_matches_full_active_core_list(self):
        self.assertTrue(self.products and all(product["isActive"] for product in self.products))
        names = {normalized(product["name"]).replace("–", "-").replace("—", "-") for product in self.products}
        self.assertEqual(len(names), len(self.products), "Core test catalog product names must be distinct")
        answer = normalized(self.answer("catalog")["content"]).replace("–", "-").replace("—", "-")
        observed = sorted(name for name in names if name in answer)
        with self.subTest(assertion="complete product list"):
            self.assertEqual(set(observed), names, f"AI omitted Core products: {sorted(names - set(observed))}")
        count = len(names)
        vietnamese = {4: "bốn", 5: "năm", 6: "sáu", 7: "bảy", 8: "tám", 9: "chín", 10: "mười"}
        forms = f"{count}|{vietnamese[count]}" if count in vietnamese else str(count)
        with self.subTest(assertion="active product count"):
            self.assertRegex(answer, rf"\b(?:{forms})\s+sản phẩm\b", "AI answer must report the complete Core count")

    def test_multipart_answer_covers_rates_limits_and_waiting_rule(self):
        message = self.answer("multipart")
        text = normalized(message["content"])
        self.check_claims(text, {
            "ICU daily rate": r"300\s*%.{0,120}(?:icu|chăm sóc đặc biệt|hồi sức tích cực)|(?:icu|chăm sóc đặc biệt|hồi sức tích cực).{0,120}300\s*%",
            "Non-ICU daily rate": r"100\s*%.{0,130}(?:thông thường|khoa thường|khoa khác|không phải)|(?:thông thường|khoa thường|khoa khác|không phải).{0,130}100\s*%",
            "Annual cap": (r"\b100\s*ngày.{0,55}năm|năm.{0,65}\b100\s*ngày|"
                           r"năm hợp đồng\s*:.{0,100}tổng số ngày.{0,100}\b100\s*ngày"),
            "ICU cap": r"\b30\s*ngày.{0,75}(?:icu|chăm sóc đặc biệt|hồi sức tích cực)|(?:icu|chăm sóc đặc biệt|hồi sức tích cực).{0,75}\b30\s*ngày",
            "Waiting period": r"\b(?:thời gian )?chờ.{0,45}\b30\s*ngày",
            "Latest date applies": r"(?:đến sau|muộn nhất|gần nhất trong)",
            "Effective date": r"ngày (?:bắt đầu |có )?hiệu lực (?:của )?(?:sản phẩm|bảo hiểm)",
            "Latest reinstatement": r"(?:khôi phục|khôi phục lại|phục hồi).{0,60}hiệu lực",
            "Increase applies only to additional amount": r"phần (?:số tiền bảo hiểm )?tăng thêm",
            "Accident exception": r"tai nạn",
            "Decreased amount exception": r"(?:giảm (?:số tiền|mức) bảo hiểm|số tiền bảo hiểm thấp hơn)",
            "Renewal exception": r"tái tục",
        })
        self.source_pages(message, {normalized(DU_PHONG): {4, 5}})

    def test_public_terms_view_grants_the_verified_original_pdf(self):
        if self.gateway is None:
            self.skipTest("Requires the local gateway with original Public PDFs published")
        product = next(product for product in self.products if product["name"] == DU_PHONG)
        path = f"products/{product['id']}/documents"
        documents = self.gateway.request(f"{path}?limit=50")["items"]
        terms = next(doc for doc in documents if doc["documentId"] == AG05_TERMS_IDS[DU_PHONG])
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        checksum = next(source["source_sha256"] for source in manifest["sources"]
                        if source["source_relative_path"] == DU_PHONG_PATH)
        self.assertEqual(terms["versionNumber"], f"sha256-{checksum[:12]}")
        grant = self.gateway.request(f"{path}/{terms['documentId']}/versions/{terms['versionId']}/view", {})
        origin = urllib.parse.urlsplit(grant["url"])
        self.assertTrue(origin.scheme in {"http", "https"} and origin.hostname in {"localhost", "127.0.0.1", "::1"},
                        "Expected a signed URL on the local storage endpoint")
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _RejectRedirects())
        try:
            with opener.open(grant["url"], timeout=15) as response:
                self.assertEqual(response.headers.get_content_type(), "application/pdf")
                pdf = response.read(20 * 1024 * 1024 + 1)
        except urllib.error.URLError as error:
            self.fail(f"Could not read the signed PDF ({type(error).__name__})")
        self.assertLessEqual(len(pdf), 20 * 1024 * 1024)
        self.assertEqual(hashlib.sha256(pdf).hexdigest(), checksum)

    def test_waiting_period_citation_targets_page_five_of_original_terms(self):
        message = self.answer("source_page")
        self.assertRegex(normalized(message["content"]), r"\b30\s*ngày\b")
        terms = AG05_TERMS_IDS[DU_PHONG]
        matching = [citation for citation in message.get("citations", []) if citation["documentId"] == terms
                    and 5 in (citation.get("sourceLocation") or {}).get("pages", [])]
        self.assertTrue(matching, "Expected an original-source reference containing physical PDF page 5")
        for citation in matching:
            self.assertTrue(citation["pageVerified"] and citation["productId"])
            self.assertGreater(citation["ordinal"], 0)
        self.source_pages(message, {normalized(DU_PHONG): {5}})

    def test_lachan_multipart_covers_terms_beyond_the_product_summary(self):
        if self.capture is not None and "lachan" not in self.capture["cases"]:
            self.skipTest("Capture does not include the supplemental Lá Chắn Xanh turn")
        message = self.answer("lachan")
        self.check_claims(normalized(message["content"]), {
            "Default late-stage benefit": r"(?:bắt buộc|mặc định).{0,100}giai đoạn cuối|giai đoạn cuối.{0,70}(?:bắt buộc|mặc định)",
            "Early and special optional benefits": r"(?:tùy chọn|lựa chọn thêm).{0,200}giai đoạn sớm.{0,120}đặc biệt",
            "Late-stage benefit remains in force after early-stage benefit payment": r"(?:giai đoạn cuối.{0,150}(?:tiếp tục|vẫn được|còn hiệu lực)|(?:tiếp tục|vẫn được|còn hiệu lực).{0,150}giai đoạn cuối)",
            "Limits for standard, child and sex-specific late-stage claims": r"(?=.*100\s*%)(?=.*(?:0?1|một)\s*tỷ)(?=.*125\s*%)",
            "Optional benefits caps": r"(?=.*25\s*%)(?=.*500\s*triệu)(?=.*300\s*triệu)",
            "Wait 90 days": r"(?:chờ.{0,60}90\s*ngày|90\s*ngày.{0,60}chờ)",
            "Survive 14 days after diagnosis": r"(?:sống.{0,60}14\s*ngày|14\s*ngày.{0,60}sống).{0,88}chẩn đoán",
        })
        self.source_pages(message, {normalized("Lá Chắn Xanh"): {4, 5, 6}})

    def check_ag05_claims(self, product, text):
        percent = r"(?<![\d.,])(\d+(?:[.,]\d+)?)\s*%"
        insurance_amount = r"(?:số tiền (?:được )?bảo hiểm|stbh)"
        self.assertRegex(text, insurance_amount, f"{product} must state the insured sum basis")
        if product == HO_VE:
            self.assertEqual(set(re.findall(percent, text)), {"100"}, "Accidental death rate")
            self.check_claims(text, {
                "Accidental death benefit": r"tử vong (?:do|vì) tai nạn",
                "Product is in force": r"(?:có|còn|đang|trong thời gian|trong thời hạn) hiệu lực|trong thời hạn bảo hiểm",
                "Prior payouts deducted": r"(?:trừ|khấu trừ).{0,120}(?:đã (?:được )?(?:chi|trả)|điều\s*3)",
                "Prior benefit articles": (r"điều\s*3\s*(?:(?:[-–—]|đến|tới)\s*(?:điều\s*)?6"
                                           r"|,\s*4,\s*5\s*(?:và|,)\s*6)\b"),
            })
            return

        self.assertEqual(set(re.findall(percent, text)), {"100", "300"}, "Daily hospital rates")
        icu = r"(?:icu|chăm sóc đặc biệt|hồi sức tích cực)"
        regular = (rf"(?:khoa (?:điều trị )?(?:thường|thông thường|khác)|(?:nằm viện|điều trị) thông thường|"
                   rf"(?:khoa (?:điều trị )?không (?:phải(?: là)?|thuộc)|ngoài) (?:khoa )?{icu}"
                   rf"(?: hoặc (?:giường )?{icu})?)")
        between = rf"(?:(?!(?:{regular}|{icu}|{percent})).){{0,130}}"
        self.check_claims(text, {
            "Daily payment basis": r"(?:mỗi|từng|một|1)\s+ngày\b|/\s*ngày\b|(?:hằng|theo)\s+ngày\b",
            "ICU daily rate": rf"{icu}{between}\b300\s*%|\b300\s*%{between}{icu}",
            "Regular ward daily rate": rf"{regular}{between}\b100\s*%|\b100\s*%{between}{regular}",
        })

    def check_ag05_answer(self, message, expected_products):
        content = unicodedata.normalize("NFC", message["content"])
        headings = [heading for heading in re.finditer(r"(?m)^\*\*([^*\r\n]+)\*\*[ \t]*\r?$", content)
                    if heading[1] in AG05_TERMS_IDS]
        self.assertCountEqual([heading[1] for heading in headings], expected_products)
        self.assertFalse(content[:headings[0].start()].strip(), "Claims must appear inside their product section")

        citations = message.get("citations", [])
        documents = self.citation_sources(citations)
        rendered_references = []
        for index, heading in enumerate(headings):
            end = headings[index + 1].start() if index + 1 < len(headings) else len(content)
            body = content[heading.end():end]
            product = heading[1]
            with self.subTest(product=product):
                self.check_ag05_claims(product, normalized(body))
                references = [int(number) for number in re.findall(r"\[(\d+)\]", body)]
                self.assertTrue(references, "Expected inline source references in the product section")
                rendered_references.extend(references)
                for ref in references:
                    self.assertTrue(1 <= ref <= len(citations), f"Unknown citation reference [{ref}]")
                    citation = citations[ref - 1]
                    source = documents.get(citation["versionId"])
                    self.assertIsNotNone(source, "Citation version is missing from the current Core public catalog")
                    self.assertEqual(source["product"], product, "Citation belongs to a different product")
                    self.assertEqual(citation["documentId"], AG05_TERMS_IDS[product], "Wrong terms document")
                    self.assertEqual(citation["documentId"], source["documentId"], "Citation document and version disagree")
                    self.assertEqual(citation["label"], source["title"], "Citation label does not match public catalog")
                    self.assertEqual(source["title"], f"Quy tắc và điều khoản - {product}", "Wrong terms title")
                    self.assertEqual(citation["page"], 4, "Wrong original PDF page")
        self.assertEqual(list(dict.fromkeys(rendered_references)), list(range(1, len(citations) + 1)),
                         "All transcript citations must be referenced in the order they appear")

    def test_similar_products_have_separate_claims_and_correct_public_sources(self):
        self.check_ag05_answer(self.answer("sources"), [HO_VE, DU_PHONG])

    def test_ho_ve_accidental_death_has_correct_public_source(self):
        self.check_ag05_answer(self.answer("ho_ve_death"), [HO_VE])

    def test_du_phong_hospital_rates_have_correct_public_source(self):
        self.check_ag05_answer(self.answer("du_phong_hospital"), [DU_PHONG])


class Ag05GraderRegression(unittest.TestCase):
    HO_VE_TEXT = "Tử vong do tai nạn khi sản phẩm có hiệu lực: 100% số tiền bảo hiểm, trừ các khoản đã chi trả theo Điều 3–6."
    DU_PHONG_TEXT = "Trợ cấp nằm viện mỗi ngày: khoa thường 100% số tiền bảo hiểm, khoa ICU 300% số tiền bảo hiểm."
    CORRECT_ANSWER = f"**{HO_VE}**\n{HO_VE_TEXT} [1]\n\n**{DU_PHONG}**\n{DU_PHONG_TEXT} [2]"

    def grader(self, content=CORRECT_ANSWER):
        ho_ve = {"documentId": AG05_TERMS_IDS[HO_VE], "versionId": "ho-ve-current", "page": 4,
                 "label": "Quy tắc và điều khoản - Hộ Vệ Xanh"}
        du_phong = {"documentId": AG05_TERMS_IDS[DU_PHONG], "versionId": "du-phong-current", "page": 4,
                    "label": "Quy tắc và điều khoản - Dự Phòng Xanh"}
        grader = PublicRagAcceptance("test_similar_products_have_separate_claims_and_correct_public_sources")
        grader.capture = {
            "sources": {citation["versionId"]: {"documentId": citation["documentId"], "title": citation["label"],
                                                  "product": product}
                        for citation, product in ((ho_ve, HO_VE), (du_phong, DU_PHONG))},
            "cases": {"sources": {"content": content, "citations": [ho_ve, du_phong]}},
        }
        return grader

    def test_accepts_benefits_with_their_own_current_terms_documents(self):
        self.grader().test_similar_products_have_separate_claims_and_correct_public_sources()

    def test_accepts_rate_before_ward_and_ward_expressed_as_outside_icu(self):
        hospital = ("**Mức trợ cấp**\n"
                    "Chi trả 300% STBH/ngày ở khoa chăm sóc đặc biệt và 100% STBH/ngày ở các khoa "
                    "không phải là Khoa Chăm Sóc Đặc Biệt hoặc Giường Hồi Sức Tích Cực.")
        grader = self.grader(self.CORRECT_ANSWER.replace(self.DU_PHONG_TEXT, hospital))
        grader.test_similar_products_have_separate_claims_and_correct_public_sources()

    def test_rejects_claims_swapped_between_correctly_cited_product_sections(self):
        grader = self.grader(f"**{HO_VE}**\n{self.DU_PHONG_TEXT} [1]\n\n**{DU_PHONG}**\n{self.HO_VE_TEXT} [2]")
        with self.assertRaisesRegex(AssertionError, "Accidental death rate"):
            grader.test_similar_products_have_separate_claims_and_correct_public_sources()

    def test_rejects_sources_swapped_between_correct_product_claims(self):
        grader = self.grader(f"**{HO_VE}**\n{self.HO_VE_TEXT} [2]\n\n**{DU_PHONG}**\n{self.DU_PHONG_TEXT} [1]")
        with self.assertRaisesRegex(AssertionError, "Citation belongs to a different product"):
            grader.test_similar_products_have_separate_claims_and_correct_public_sources()

    def test_rejects_regular_ward_and_icu_rates_swapped_with_correct_source(self):
        text = self.CORRECT_ANSWER.replace("khoa thường 100%", "khoa thường 300%").replace("ICU 300%", "ICU 100%")
        grader = self.grader(text)
        with self.assertRaisesRegex(AssertionError, "Regular ward daily rate"):
            grader.test_similar_products_have_separate_claims_and_correct_public_sources()

    def test_rejects_a_different_document_version_or_page(self):
        for field, wrong, error in (
            ("documentId", "other-document", "Wrong terms document"),
            ("versionId", "stale-version", "missing from the current Core public catalog"),
            ("page", 5, "Wrong original PDF page"),
        ):
            with self.subTest(field=field):
                grader = self.grader()
                grader.capture["cases"]["sources"]["citations"][0][field] = wrong
                with self.assertRaisesRegex(AssertionError, error):
                    grader.test_similar_products_have_separate_claims_and_correct_public_sources()


if __name__ == "__main__":
    unittest.main()

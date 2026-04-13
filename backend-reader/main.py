"""
DocEditor — Python Backend (FastAPI)
Запуск: uvicorn main:app --reload --port 8000
"""

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from urllib.parse import quote
import io
import os
import re
import base64

app = FastAPI(title="DocEditor API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Helpers ─────────────────────────────────────────────────────────────────

def get_dejavu_fonts_path() -> str | None:
    """Шукає DejaVu шрифти в папці проєкту"""
    local = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts')
    if os.path.exists(os.path.join(local, 'DejaVuSans.ttf')):
        return local
    return None


def decode_base64_image(src: str) -> io.BytesIO | None:
    """Декодує base64 зображення з data URI"""
    try:
        if ',' in src:
            _, b64data = src.split(',', 1)
            return io.BytesIO(base64.b64decode(b64data))
    except Exception:
        pass
    return None


# ─── PDF ─────────────────────────────────────────────────────────────────────

@app.post("/api/pdf/info")
async def pdf_info(file: UploadFile = File(...)):
    try:
        import fitz
        data = await file.read()
        doc = fitz.open(stream=data, filetype="pdf")
        meta = doc.metadata or {}
        return {
            "сторінок": doc.page_count,
            "автор": meta.get("author") or "—",
            "назва": meta.get("title") or "—",
            "тема": meta.get("subject") or "—",
            "програма": meta.get("creator") or "—",
            "дата_створення": meta.get("creationDate") or "—",
            "зашифровано": str(doc.is_encrypted),
            "PDF_версія": meta.get("format", "—"),
        }
    except ImportError:
        raise HTTPException(503, "pip install pymupdf")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/extract-text")
async def pdf_extract_text(file: UploadFile = File(...)):
    try:
        import fitz
        data = await file.read()
        doc = fitz.open(stream=data, filetype="pdf")
        pages = []
        for i, page in enumerate(doc, 1):
            pages.append({"page": i, "text": page.get_text("text").strip()})
        return {"total_pages": doc.page_count, "pages": pages}
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/extract-tables")
async def pdf_extract_tables(file: UploadFile = File(...)):
    try:
        import pdfplumber
        data = await file.read()
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            all_tables = []
            for i, page in enumerate(pdf.pages, 1):
                tables = page.extract_tables()
                if tables:
                    all_tables.append({"page": i, "tables": tables})
        return {"pages_with_tables": len(all_tables), "data": all_tables}
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/merge")
async def pdf_merge(files: list[UploadFile] = File(...)):
    try:
        import fitz
        merged = fitz.open()
        for f in files:
            data = await f.read()
            doc = fitz.open(stream=data, filetype="pdf")
            merged.insert_pdf(doc)
        buf = merged.write()
        return Response(content=buf, media_type="application/pdf",
                        headers={"Content-Disposition": "attachment; filename=merged.pdf"})
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/compress")
async def pdf_compress(file: UploadFile = File(...)):
    try:
        import fitz
        data = await file.read()
        doc = fitz.open(stream=data, filetype="pdf")
        buf = doc.tobytes(deflate=True, garbage=4, clean=True)
        return {
            "original_kb": round(len(data) / 1024, 1),
            "compressed_kb": round(len(buf) / 1024, 1),
            "saved_percent": round((1 - len(buf) / len(data)) * 100, 1),
        }
    except Exception as e:
        raise HTTPException(500, str(e))


# ─── WORD ────────────────────────────────────────────────────────────────────

@app.post("/api/word/info")
async def word_info(file: UploadFile = File(...)):
    try:
        from docx import Document
        data = await file.read()
        doc = Document(io.BytesIO(data))
        props = doc.core_properties
        words = sum(len(p.text.split()) for p in doc.paragraphs if p.text.strip())
        headings = sum(1 for p in doc.paragraphs if p.style.name.startswith('Heading'))
        return {
            "автор": props.author or "—",
            "назва": props.title or "—",
            "абзаців": len(doc.paragraphs),
            "таблиць": len(doc.tables),
            "слів": words,
            "символів": sum(len(p.text) for p in doc.paragraphs),
            "заголовків": headings,
            "дата_змін": str(props.modified)[:10] if props.modified else "—",
        }
    except ImportError:
        raise HTTPException(503, "pip install python-docx")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/word/extract-text")
async def word_extract_text(file: UploadFile = File(...)):
    try:
        from docx import Document
        data = await file.read()
        doc = Document(io.BytesIO(data))
        paragraphs = []
        for p in doc.paragraphs:
            if p.text.strip():
                paragraphs.append({
                    "style": p.style.name,
                    "text": p.text,
                    "bold": any(r.bold for r in p.runs),
                    "italic": any(r.italic for r in p.runs),
                })
        return {"total_paragraphs": len(paragraphs), "paragraphs": paragraphs}
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/word/create")
async def word_create(data: dict):
    """Конвертує HTML з TipTap редактора в DOCX (з підтримкою зображень)"""
    try:
        from docx import Document
        from docx.shared import Pt, RGBColor, Inches
        from docx.enum.text import WD_ALIGN_PARAGRAPH
        from bs4 import BeautifulSoup

        html = data.get("html", "")
        title = data.get("title", "Документ")
        soup = BeautifulSoup(html, "lxml")

        doc = Document()
        doc.core_properties.title = title

        for section in doc.sections:
            section.top_margin = Inches(1)
            section.bottom_margin = Inches(1)
            section.left_margin = Inches(1.2)
            section.right_margin = Inches(1.2)

        def apply_inline(run, tag):
            el = tag
            while el and el.name:
                if el.name in ['strong', 'b']: run.bold = True
                if el.name in ['em', 'i']: run.italic = True
                if el.name == 'u': run.underline = True
                if el.name == 's': run.font.strike = True
                if el.name == 'code':
                    run.font.name = 'Courier New'
                    run.font.size = Pt(11)
                color_match = re.search(r'color:\s*#([0-9a-fA-F]{6})', el.get('style', ''))
                if color_match:
                    h = color_match.group(1)
                    run.font.color.rgb = RGBColor(
                        int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
                    )
                el = el.parent

        def process_block(el, doc):
            tag = el.name

            # ── Заголовки ───────────────────────────────────────────────────
            if tag in ['h1', 'h2', 'h3', 'h4']:
                p = doc.add_heading('', level=int(tag[1]))
                for child in el.children:
                    text = child.get_text() if hasattr(child, 'get_text') else str(child)
                    if text: p.add_run(text)

            # ── Абзац ───────────────────────────────────────────────────────
            elif tag == 'p':
                # Перевіряємо чи є зображення всередині абзацу
                img = el.find('img')
                if img:
                    src = img.get('src', '')
                    if src.startswith('data:image'):
                        img_stream = decode_base64_image(src)
                        if img_stream:
                            try:
                                doc.add_picture(img_stream, width=Inches(5))
                            except Exception:
                                doc.add_paragraph('[Зображення]')
                    return

                p = doc.add_paragraph()
                style_attr = el.get('style', '')
                if 'center' in style_attr: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                elif 'right' in style_attr: p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
                elif 'justify' in style_attr: p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                for child in el.children:
                    text = child.get_text() if hasattr(child, 'get_text') else str(child)
                    if text:
                        run = p.add_run(text)
                        if hasattr(child, 'name'): apply_inline(run, child)

            # ── Зображення (окремий тег) ────────────────────────────────────
            elif tag == 'img':
                src = el.get('src', '')
                if src.startswith('data:image'):
                    img_stream = decode_base64_image(src)
                    if img_stream:
                        try:
                            doc.add_picture(img_stream, width=Inches(5))
                        except Exception:
                            doc.add_paragraph('[Зображення не вдалось вставити]')

            # ── Списки ──────────────────────────────────────────────────────
            elif tag == 'ul':
                for li in el.find_all('li', recursive=False):
                    doc.add_paragraph(li.get_text(), style='List Bullet')
            elif tag == 'ol':
                for li in el.find_all('li', recursive=False):
                    doc.add_paragraph(li.get_text(), style='List Number')

            # ── Інше ────────────────────────────────────────────────────────
            elif tag == 'blockquote':
                p = doc.add_paragraph(el.get_text())
                p.paragraph_format.left_indent = Inches(0.5)
            elif tag == 'hr':
                doc.add_paragraph('─' * 50)
            elif tag in ['pre', 'code']:
                p = doc.add_paragraph(el.get_text())
                for run in p.runs:
                    run.font.name = 'Courier New'
                    run.font.size = Pt(11)

        body = soup.find('body') or soup
        for el in body.children:
            if hasattr(el, 'name') and el.name:
                process_block(el, doc)

        buf = io.BytesIO()
        doc.save(buf)
        buf.seek(0)

        safe_title = quote(re.sub(r'[^\w\s-]', '', title)[:50])
        return Response(
            content=buf.read(),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{safe_title}.docx"}
        )
    except ImportError as e:
        raise HTTPException(503, f"pip install python-docx beautifulsoup4 lxml")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/create")
async def pdf_create(data: dict):
    """Конвертує HTML з TipTap редактора в PDF (з підтримкою зображень)"""
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.lib.units import cm
        from reportlab.lib import colors
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, HRFlowable
        from reportlab.platypus import ListFlowable, ListItem, Image as RLImage
        from reportlab.lib.enums import TA_CENTER, TA_RIGHT, TA_JUSTIFY
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        from reportlab.pdfbase.pdfmetrics import registerFontFamily
        from bs4 import BeautifulSoup

        html = data.get("html", "")
        title = data.get("title", "Документ")
        soup = BeautifulSoup(html, "lxml")

        # ── Шрифти з підтримкою кирилиці ─────────────────────────────────────
        fonts_path = get_dejavu_fonts_path()
        try:
            if not fonts_path:
                raise FileNotFoundError("DejaVu not found")
            pdfmetrics.registerFont(TTFont('DejaVu', os.path.join(fonts_path, 'DejaVuSans.ttf')))
            pdfmetrics.registerFont(TTFont('DejaVu-Bold', os.path.join(fonts_path, 'DejaVuSans-Bold.ttf')))
            pdfmetrics.registerFont(TTFont('DejaVu-Italic', os.path.join(fonts_path, 'DejaVuSans-Oblique.ttf')))
            registerFontFamily('DejaVu',
                normal='DejaVu', bold='DejaVu-Bold',
                italic='DejaVu-Italic', boldItalic='DejaVu-Italic')
            fn = 'DejaVu'
            fn_bold = 'DejaVu-Bold'
            fn_italic = 'DejaVu-Italic'
        except Exception:
            fn = 'Helvetica'
            fn_bold = 'Helvetica-Bold'
            fn_italic = 'Helvetica-Oblique'

        # ── Стилі ─────────────────────────────────────────────────────────────
        s_normal = ParagraphStyle('N', fontName=fn, fontSize=11, leading=18, spaceAfter=6)
        s_h = {
            1: ParagraphStyle('H1', fontName=fn_bold, fontSize=22, leading=28, spaceAfter=12, spaceBefore=16),
            2: ParagraphStyle('H2', fontName=fn_bold, fontSize=17, leading=22, spaceAfter=8, spaceBefore=12),
            3: ParagraphStyle('H3', fontName=fn_bold, fontSize=14, leading=18, spaceAfter=6, spaceBefore=10),
            4: ParagraphStyle('H4', fontName=fn_bold, fontSize=12, leading=16, spaceAfter=4, spaceBefore=8),
        }
        s_quote = ParagraphStyle('Q', fontName=fn_italic, fontSize=11, leading=18,
            leftIndent=20, textColor=colors.HexColor('#555555'),
            backColor=colors.HexColor('#f8f9ff'))
        s_code = ParagraphStyle('C', fontName='Courier', fontSize=10,
            leading=14, backColor=colors.HexColor('#f0f0f0'))

        # ── Генерація PDF ─────────────────────────────────────────────────────
        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=A4,
            rightMargin=2.5*cm, leftMargin=2.5*cm,
            topMargin=2.5*cm, bottomMargin=2.5*cm, title=title)

        page_width = A4[0] - 5*cm  # ширина сторінки мінус поля

        def esc(t):
            return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

        story = []
        story.append(Paragraph(esc(title), s_h[1]))
        story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#dddddd')))
        story.append(Spacer(1, 12))

        body = soup.find('body') or soup
        for el in body.children:
            if not hasattr(el, 'name') or not el.name:
                continue
            tag = el.name
            text = esc(el.get_text())

            # ── Заголовки ────────────────────────────────────────────────────
            if tag in ['h1', 'h2', 'h3', 'h4']:
                story.append(Paragraph(text, s_h[int(tag[1])]))

            # ── Абзац (може містити img) ─────────────────────────────────────
            elif tag == 'p':
                img = el.find('img')
                if img:
                    src = img.get('src', '')
                    if src.startswith('data:image'):
                        img_stream = decode_base64_image(src)
                        if img_stream:
                            try:
                                rl_img = RLImage(img_stream, width=page_width)
                                # Зберігаємо пропорції
                                rl_img._restrictSize(page_width, page_width)
                                story.append(rl_img)
                                story.append(Spacer(1, 6))
                            except Exception:
                                story.append(Paragraph('[Зображення]', s_normal))
                elif text.strip():
                    st = ParagraphStyle('pt', parent=s_normal)
                    a = el.get('style', '')
                    if 'center' in a: st.alignment = TA_CENTER
                    elif 'right' in a: st.alignment = TA_RIGHT
                    elif 'justify' in a: st.alignment = TA_JUSTIFY
                    story.append(Paragraph(text, st))

            # ── Зображення (окремий тег) ─────────────────────────────────────
            elif tag == 'img':
                src = el.get('src', '')
                if src.startswith('data:image'):
                    img_stream = decode_base64_image(src)
                    if img_stream:
                        try:
                            rl_img = RLImage(img_stream, width=page_width)
                            rl_img._restrictSize(page_width, page_width)
                            story.append(rl_img)
                            story.append(Spacer(1, 6))
                        except Exception:
                            story.append(Paragraph('[Зображення]', s_normal))

            # ── Списки ───────────────────────────────────────────────────────
            elif tag == 'ul':
                items = [ListItem(Paragraph(esc(li.get_text()), s_normal))
                         for li in el.find_all('li')]
                if items: story.append(ListFlowable(items, bulletType='bullet'))
            elif tag == 'ol':
                items = [ListItem(Paragraph(esc(li.get_text()), s_normal))
                         for li in el.find_all('li')]
                if items: story.append(ListFlowable(items, bulletType='1'))

            # ── Інше ─────────────────────────────────────────────────────────
            elif tag == 'blockquote':
                story.append(Paragraph(text, s_quote))
            elif tag in ['pre', 'code']:
                story.append(Paragraph(esc(el.get_text()), s_code))
            elif tag == 'hr':
                story.append(HRFlowable(width="100%", thickness=1,
                                        color=colors.HexColor('#dddddd')))

            story.append(Spacer(1, 3))

        doc.build(story)
        buf.seek(0)

        safe = quote(re.sub(r'[^\w\s-]', '', title)[:50])
        return Response(
            content=buf.read(),
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{safe}.pdf"}
        )
    except ImportError as e:
        raise HTTPException(503, f"pip install reportlab beautifulsoup4 lxml")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/word/extract-images")
async def word_extract_images(file: UploadFile = File(...)):
    try:
        from docx import Document
        data = await file.read()
        doc = Document(io.BytesIO(data))
        images = []
        for i, rel in enumerate(doc.part.rels.values()):
            if "image" in rel.reltype:
                img_data = rel.target_part.blob
                ext = rel.target_part.content_type.split("/")[-1]
                images.append({
                    "index": i,
                    "format": ext,
                    "size_kb": round(len(img_data) / 1024, 1),
                })
        return {"count": len(images), "images": images}
    except Exception as e:
        raise HTTPException(500, str(e))


# ─── Health check ─────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    libs = {}
    for lib in ["fitz", "pdfplumber", "docx", "reportlab", "bs4", "pytesseract", "pdf2image"]:
        try:
            __import__(lib)
            libs[lib] = "✅"
        except ImportError:
            libs[lib] = "❌"
    fonts_path = get_dejavu_fonts_path()
    return {
        "status": "ok",
        "libraries": libs,
        "dejavu_fonts": "✅" if fonts_path else "❌ — запусти скрипт завантаження шрифтів",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
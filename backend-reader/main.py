"""
DocEditor — Python Backend (FastAPI)
Запуск: uvicorn main:app --reload --port 8000
"""

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import io
import os
import tempfile

app = FastAPI(title="DocEditor API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── PDF ────────────────────────────────────────────────────────────────────

@app.post("/api/pdf/info")
async def pdf_info(file: UploadFile = File(...)):
    """Повертає метадані PDF через PyMuPDF"""
    try:
        import fitz  # PyMuPDF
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
            "PDF_версія": f"{doc.metadata.get('format', '—')}",
        }
    except ImportError:
        raise HTTPException(503, "PyMuPDF не встановлено. pip install pymupdf")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/extract-text")
async def pdf_extract_text(file: UploadFile = File(...)):
    """Витягує весь текст з PDF"""
    try:
        import fitz
        data = await file.read()
        doc = fitz.open(stream=data, filetype="pdf")
        pages = []
        for i, page in enumerate(doc, 1):
            text = page.get_text("text")
            pages.append({"page": i, "text": text.strip()})
        return {"total_pages": doc.page_count, "pages": pages}
    except ImportError:
        raise HTTPException(503, "PyMuPDF не встановлено")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/extract-tables")
async def pdf_extract_tables(file: UploadFile = File(...)):
    """Витягує таблиці з PDF через pdfplumber"""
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
    except ImportError:
        raise HTTPException(503, "pdfplumber не встановлено. pip install pdfplumber")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/ocr")
async def pdf_ocr(file: UploadFile = File(...)):
    """OCR для сканованих PDF через pytesseract"""
    try:
        from pdf2image import convert_from_bytes
        import pytesseract
        data = await file.read()
        images = convert_from_bytes(data, dpi=200)
        results = []
        for i, img in enumerate(images, 1):
            text = pytesseract.image_to_string(img, lang="ukr+eng")
            results.append({"page": i, "text": text.strip()})
        return {"pages": len(results), "ocr_results": results}
    except ImportError:
        raise HTTPException(503, "pdf2image або pytesseract не встановлено")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/merge")
async def pdf_merge(files: list[UploadFile] = File(...)):
    """Об'єднує кілька PDF файлів"""
    try:
        import fitz
        merged = fitz.open()
        for f in files:
            data = await f.read()
            doc = fitz.open(stream=data, filetype="pdf")
            merged.insert_pdf(doc)
        buf = merged.write()
        from fastapi.responses import Response
        return Response(content=buf, media_type="application/pdf",
                        headers={"Content-Disposition": "attachment; filename=merged.pdf"})
    except ImportError:
        raise HTTPException(503, "PyMuPDF не встановлено")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/compress")
async def pdf_compress(file: UploadFile = File(...)):
    """Стискає PDF"""
    try:
        import fitz
        data = await file.read()
        doc = fitz.open(stream=data, filetype="pdf")
        buf = doc.tobytes(deflate=True, garbage=4, clean=True)
        original_size = len(data)
        compressed_size = len(buf)
        return {
            "original_kb": round(original_size / 1024, 1),
            "compressed_kb": round(compressed_size / 1024, 1),
            "saved_percent": round((1 - compressed_size / original_size) * 100, 1),
        }
    except Exception as e:
        raise HTTPException(500, str(e))


# ─── WORD ───────────────────────────────────────────────────────────────────

@app.post("/api/word/info")
async def word_info(file: UploadFile = File(...)):
    """Повертає метадані DOCX через python-docx"""
    try:
        from docx import Document
        from docx.oxml.ns import qn
        data = await file.read()
        doc = Document(io.BytesIO(data))
        props = doc.core_properties
        paragraphs = len(doc.paragraphs)
        tables = len(doc.tables)
        words = sum(len(p.text.split()) for p in doc.paragraphs if p.text.strip())
        chars = sum(len(p.text) for p in doc.paragraphs)
        headings = sum(1 for p in doc.paragraphs if p.style.name.startswith('Heading'))
        return {
            "автор": props.author or "—",
            "назва": props.title or "—",
            "абзаців": paragraphs,
            "таблиць": tables,
            "слів": words,
            "символів": chars,
            "заголовків": headings,
            "дата_змін": str(props.modified)[:10] if props.modified else "—",
            "мова": "docx",
        }
    except ImportError:
        raise HTTPException(503, "python-docx не встановлено. pip install python-docx")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/word/extract-text")
async def word_extract_text(file: UploadFile = File(...)):
    """Витягує текст з DOCX"""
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
    except ImportError:
        raise HTTPException(503, "python-docx не встановлено")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/word/to-pdf")
async def word_to_pdf(file: UploadFile = File(...)):
    """Конвертує DOCX → PDF через LibreOffice (потрібен libreoffice)"""
    try:
        import subprocess
        data = await file.read()
        with tempfile.TemporaryDirectory() as tmpdir:
            docx_path = os.path.join(tmpdir, "input.docx")
            with open(docx_path, "wb") as f:
                f.write(data)
            result = subprocess.run(
                ["libreoffice", "--headless", "--convert-to", "pdf",
                 "--outdir", tmpdir, docx_path],
                capture_output=True, timeout=30
            )
            if result.returncode != 0:
                raise Exception(result.stderr.decode())
            pdf_path = os.path.join(tmpdir, "input.pdf")
            with open(pdf_path, "rb") as f:
                pdf_data = f.read()
        from fastapi.responses import Response
        return Response(content=pdf_data, media_type="application/pdf",
                        headers={"Content-Disposition": f"attachment; filename={file.filename[:-5]}.pdf"})
    except FileNotFoundError:
        raise HTTPException(503, "LibreOffice не встановлено на сервері")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/word/create")
async def word_create(data: dict):
    """Конвертує HTML з TipTap редактора в DOCX"""
    try:
        from docx import Document
        from docx.shared import Pt, RGBColor, Inches
        from docx.enum.text import WD_ALIGN_PARAGRAPH
        from bs4 import BeautifulSoup
        import re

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
                style_attr = el.get('style', '')
                color_match = re.search(r'color:\s*#([0-9a-fA-F]{6})', style_attr)
                if color_match:
                    h = color_match.group(1)
                    run.font.color.rgb = RGBColor(int(h[0:2],16), int(h[2:4],16), int(h[4:6],16))
                el = el.parent

        def process_block(el, doc):
            tag = el.name
            if tag in ['h1','h2','h3','h4']:
                p = doc.add_heading('', level=int(tag[1]))
                for child in el.children:
                    text = child.get_text() if hasattr(child, 'get_text') else str(child)
                    if text: p.add_run(text)
            elif tag == 'p':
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
            elif tag == 'ul':
                for li in el.find_all('li', recursive=False):
                    doc.add_paragraph(li.get_text(), style='List Bullet')
            elif tag == 'ol':
                for li in el.find_all('li', recursive=False):
                    doc.add_paragraph(li.get_text(), style='List Number')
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

        from fastapi.responses import Response
        from urllib.parse import quote
        safe_title = quote(re.sub(r'[^\w\s-]', '', title)[:50])
        return Response(
            content=buf.read(),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{safe_title}.docx"}
        )
    except ImportError as e:
        raise HTTPException(503, f"Не встановлено: {e}. pip install python-docx beautifulsoup4 lxml")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pdf/create")
async def pdf_create(data: dict):
    """Конвертує HTML з TipTap редактора в PDF через reportlab"""
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import cm
        from reportlab.lib import colors
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, HRFlowable
        from reportlab.platypus import ListFlowable, ListItem
        from reportlab.lib.enums import TA_CENTER, TA_RIGHT, TA_JUSTIFY
        from bs4 import BeautifulSoup
        import re

        html = data.get("html", "")
        title = data.get("title", "Документ")
        soup = BeautifulSoup(html, "lxml")

        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=A4,
            rightMargin=2.5*cm, leftMargin=2.5*cm,
            topMargin=2.5*cm, bottomMargin=2.5*cm, title=title)

        styles = getSampleStyleSheet()
        s_normal = ParagraphStyle('N', parent=styles['Normal'], fontSize=11, leading=18, spaceAfter=6)
        s_h = {
            1: ParagraphStyle('H1', parent=styles['Heading1'], fontSize=22, leading=28, spaceAfter=12, spaceBefore=16),
            2: ParagraphStyle('H2', parent=styles['Heading2'], fontSize=17, leading=22, spaceAfter=8, spaceBefore=12),
            3: ParagraphStyle('H3', parent=styles['Heading3'], fontSize=14, leading=18, spaceAfter=6, spaceBefore=10),
            4: ParagraphStyle('H4', parent=styles['Heading4'], fontSize=12, leading=16, spaceAfter=4, spaceBefore=8),
        }
        s_quote = ParagraphStyle('Q', parent=s_normal, leftIndent=20, fontName='Helvetica-Oblique',
            textColor=colors.HexColor('#555555'), backColor=colors.HexColor('#f8f9ff'))
        s_code = ParagraphStyle('C', parent=styles['Code'], fontSize=10, fontName='Courier',
            backColor=colors.HexColor('#f0f0f0'))

        def esc(t): return t.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')

        story = []
        story.append(Paragraph(esc(title), s_h[1]))
        story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#dddddd')))
        story.append(Spacer(1, 12))

        body = soup.find('body') or soup
        for el in body.children:
            if not hasattr(el, 'name') or not el.name: continue
            tag = el.name
            text = esc(el.get_text())
            if tag in ['h1','h2','h3','h4']:
                story.append(Paragraph(text, s_h[int(tag[1])]))
            elif tag == 'p' and text.strip():
                st = ParagraphStyle('pt', parent=s_normal)
                a = el.get('style','')
                if 'center' in a: st.alignment = TA_CENTER
                elif 'right' in a: st.alignment = TA_RIGHT
                elif 'justify' in a: st.alignment = TA_JUSTIFY
                story.append(Paragraph(text, st))
            elif tag == 'ul':
                items = [ListItem(Paragraph(esc(li.get_text()), s_normal)) for li in el.find_all('li')]
                if items: story.append(ListFlowable(items, bulletType='bullet'))
            elif tag == 'ol':
                items = [ListItem(Paragraph(esc(li.get_text()), s_normal)) for li in el.find_all('li')]
                if items: story.append(ListFlowable(items, bulletType='1'))
            elif tag == 'blockquote':
                story.append(Paragraph(text, s_quote))
            elif tag in ['pre','code']:
                story.append(Paragraph(esc(el.get_text()), s_code))
            elif tag == 'hr':
                story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#dddddd')))
            story.append(Spacer(1, 3))

        doc.build(story)
        buf.seek(0)

        from fastapi.responses import Response
        safe = re.sub(r'[^\w\s-]', '', title)[:50]
        return Response(content=buf.read(), media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename={safe}.pdf"})
    except ImportError as e:
        raise HTTPException(503, f"Не встановлено: {e}. pip install reportlab beautifulsoup4 lxml")
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/word/extract-images")
async def word_extract_images(file: UploadFile = File(...)):
    """Повертає список зображень у документі"""
    try:
        from docx import Document
        import base64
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
                    "base64": base64.b64encode(img_data).decode()[:100] + "...",
                })
        return {"count": len(images), "images": images}
    except Exception as e:
        raise HTTPException(500, str(e))


# ─── Health check ────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    libs = {}
    for lib in ["fitz", "pdfplumber", "docx", "pytesseract", "pdf2image", "pikepdf"]:
        try:
            __import__(lib)
            libs[lib] = "✅"
        except ImportError:
            libs[lib] = "❌"
    return {"status": "ok", "libraries": libs}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
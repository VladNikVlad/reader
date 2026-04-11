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
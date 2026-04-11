import { useEffect, useRef, useState, useCallback} from 'react'
import type {  CSSProperties, ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
// import * as pdfjsLib from 'pdfjs-dist'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import SearchPanel from '../components/SearchPanel.tsx'
import axios from 'axios'
import * as pdfjsLib from 'pdfjs-dist'

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'

const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5]

interface Thumbnail {
  pageNum: number
  dataUrl: string
}

interface BackendInfo {
  [key: string]: string | number | boolean
}

export default function PDFEditor() {
  const navigate = useNavigate()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const renderTaskRef = useRef<RenderTask | null>(null)

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [scale, setScale] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [fileName, setFileName] = useState<string | null>(null)
  const [fileSize, setFileSize] = useState<string | null>(null)
  const [thumbnails, setThumbnails] = useState<Thumbnail[]>([])
  const [showSearch, setShowSearch] = useState(false)
  const [searchMatches, setSearchMatches] = useState(0)
  const [searchCurrent, setSearchCurrent] = useState(0)
  const [searchResults, setSearchResults] = useState<number[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [backendInfo, setBackendInfo] = useState<BackendInfo | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const renderPage = useCallback(
  async (doc: PDFDocumentProxy, pageNum: number, sc: number, rot: number) => {
    if (!canvasRef.current) return
    if (renderTaskRef.current) renderTaskRef.current.cancel()
    setLoading(true)
    try {
      const page = await doc.getPage(pageNum)

      // Враховуємо щільність пікселів екрану
      const dpr = window.devicePixelRatio || 1
      const viewport = page.getViewport({ scale: sc * dpr, rotation: rot })

      const canvas = canvasRef.current
      // Фізичний розмір canvas (в пікселях)
      canvas.width = viewport.width
      canvas.height = viewport.height
      // Візуальний розмір (CSS) — ділимо назад на dpr
      canvas.style.width = `${viewport.width / dpr}px`
      canvas.style.height = `${viewport.height / dpr}px`

      const ctx = canvas.getContext('2d')!
      const task = page.render({ canvasContext: ctx, viewport } as any)
      renderTaskRef.current = task
      await task.promise
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== 'RenderingCancelledException') console.error(e)
    } finally {
      setLoading(false)
    }
  },
  [],
)

  const buildThumbnails = useCallback(async (doc: PDFDocumentProxy) => {
    const thumbs: Thumbnail[] = []
    const max = Math.min(doc.numPages, 30)
    for (let i = 1; i <= max; i++) {
      const page = await doc.getPage(i)
      const viewport = page.getViewport({ scale: 0.2 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport } as any).promise
      thumbs.push({ pageNum: i, dataUrl: canvas.toDataURL() })
    }
    setThumbnails(thumbs)
  }, [])

  const loadFile = useCallback(
    async (file: File) => {
      setFileName(file.name)
      setFileSize((file.size / 1024).toFixed(1) + ' KB')
      setLoading(true)
      setThumbnails([])
      setCurrentPage(1)
      setRotation(0)

      const arrayBuffer = await file.arrayBuffer()
      const doc = await pdfjsLib.getDocument({
        data: arrayBuffer,
        standardFontDataUrl: '/node_modules/pdfjs-dist/standard_fonts/',
      }).promise
      setPdfDoc(doc)
      setTotalPages(doc.numPages)
      await renderPage(doc, 1, scale, 0)
      buildThumbnails(doc)

      try {
        const formData = new FormData()
        formData.append('file', file)
        const res = await axios.post<BackendInfo>('/api/pdf/info', formData)
        setBackendInfo(res.data)
      } catch {
        setBackendInfo(null)
      }
    },
    [scale, renderPage, buildThumbnails],
  )

  useEffect(() => {
    if (pdfDoc) renderPage(pdfDoc, currentPage, scale, rotation)
  }, [pdfDoc, currentPage, scale, rotation, renderPage])

  const goToPage = (n: number) => {
    const p = Math.max(1, Math.min(n, totalPages))
    setCurrentPage(p)
    document.getElementById(`thumb-${p}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const zoomIn = () => {
    const idx = ZOOM_LEVELS.findIndex((z) => z > scale)
    if (idx !== -1) setScale(ZOOM_LEVELS[idx])
  }
  const zoomOut = () => {
    const arr = [...ZOOM_LEVELS].reverse()
    const idx = arr.findIndex((z) => z < scale)
    if (idx !== -1) setScale(arr[idx])
  }

  const handleSearch = useCallback(
    async (query: string) => {
      setSearchQuery(query)
      if (!pdfDoc || !query.trim()) {
        setSearchMatches(0)
        setSearchResults([])
        return
      }
      const results: number[] = []
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        const page = await pdfDoc.getPage(i)
        const content = await page.getTextContent()
        const text = content.items.map((x) => ('str' in x ? x.str : '')).join(' ')
        if (text.toLowerCase().includes(query.toLowerCase())) results.push(i)
      }
      setSearchResults(results)
      setSearchMatches(results.length)
      setSearchCurrent(results.length > 0 ? 1 : 0)
      if (results.length > 0) goToPage(results[0])
    },
    [pdfDoc],
  )

  const searchNext = () => {
    if (!searchResults.length) return
    const next = searchCurrent >= searchResults.length ? 1 : searchCurrent + 1
    setSearchCurrent(next)
    goToPage(searchResults[next - 1])
  }
  const searchPrev = () => {
    if (!searchResults.length) return
    const prev = searchCurrent <= 1 ? searchResults.length : searchCurrent - 1
    setSearchCurrent(prev)
    goToPage(searchResults[prev - 1])
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file?.type === 'application/pdf') loadFile(file)
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) loadFile(file)
  }

  return (
    <div style={s.root}>
      {/* Topbar */}
      <div style={s.topbar}>
        <button style={s.backBtn} onClick={() => navigate('/')}>← Назад</button>
        <div style={s.topbarTitle}>
          <span style={{ color: '#4f7ef8', fontSize: 16 }}>📄</span>
          <span style={s.topbarName}>{fileName ?? 'PDF Редактор'}</span>
          {fileSize && <span style={s.topbarMeta}>{fileSize} · {totalPages} стор.</span>}
        </div>
        <div style={s.topbarRight}>
          {backendInfo && <span style={s.backendBadge}>🐍 Python</span>}
          <button style={s.openBtn} onClick={() => fileInputRef.current?.click()}>
            Відкрити PDF
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
        </div>
      </div>

      {/* Toolbar */}
      <div style={s.toolbar}>
        <div style={s.toolGroup}>
          <button style={s.toolBtn} disabled={currentPage <= 1} onClick={() => goToPage(currentPage - 1)}>‹</button>
          <input
            style={s.pageInput}
            type="number"
            value={currentPage}
            min={1}
            max={totalPages}
            onChange={(e) => goToPage(Number(e.target.value))}
          />
          <span style={s.pageOf}>/ {totalPages || '—'}</span>
          <button style={s.toolBtn} disabled={currentPage >= totalPages} onClick={() => goToPage(currentPage + 1)}>›</button>
        </div>
        <div style={s.divider} />
        <div style={s.toolGroup}>
          <button style={s.toolBtn} onClick={zoomOut} disabled={scale <= 0.5}>−</button>
          <select
            style={s.zoomSelect}
            value={scale}
            onChange={(e) => setScale(parseFloat(e.target.value))}
          >
            {ZOOM_LEVELS.map((z) => (
              <option key={z} value={z}>{Math.round(z * 100)}%</option>
            ))}
          </select>
          <button style={s.toolBtn} onClick={zoomIn} disabled={scale >= 2.5}>+</button>
        </div>
        <div style={s.divider} />
        <div style={s.toolGroup}>
          <button style={s.toolBtn} onClick={() => setRotation((r) => (r + 90) % 360)}>↻</button>
          <button
            style={{ ...s.toolBtn, color: showSearch ? '#4f7ef8' : undefined }}
            onClick={() => setShowSearch((v) => !v)}
          >⌕</button>
        </div>
        <div style={s.divider} />
        <button
          style={{ ...s.toolBtn, color: sidebarOpen ? '#4f7ef8' : undefined }}
          onClick={() => setSidebarOpen((v) => !v)}
        >☰</button>
        {loading && <span style={s.loadingDot}>●</span>}
      </div>

      {/* Search */}
      {showSearch && (
        <SearchPanel
          matches={searchMatches}
          currentMatch={searchCurrent}
          onSearch={handleSearch}
          onNext={searchNext}
          onPrev={searchPrev}
          onClose={() => setShowSearch(false)}
          accent="#4f7ef8"
        />
      )}

      <div style={s.workspace}>
        {/* Sidebar */}
        {sidebarOpen && (
          <div style={s.sidebar}>
            <div style={s.sidebarHeader}>Сторінки</div>
            {thumbnails.length === 0 && <div style={s.sidebarEmpty}>Відкрийте PDF</div>}
            {thumbnails.map(({ pageNum, dataUrl }) => (
              <div
                key={pageNum}
                id={`thumb-${pageNum}`}
                style={{ ...s.thumb, ...(pageNum === currentPage ? s.thumbActive : {}) }}
                onClick={() => goToPage(pageNum)}
              >
                <img src={dataUrl} alt={`Сторінка ${pageNum}`} style={{ width: '100%', display: 'block', borderRadius: 3 }} />
                <div style={s.thumbNum}>{pageNum}</div>
              </div>
            ))}
          </div>
        )}

        {/* Canvas */}
        <div style={s.canvasArea} onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
          {!pdfDoc ? (
            <div style={s.dropZone}>
              <div style={s.dropIcon}>📄</div>
              <p style={s.dropTitle}>Відкрийте PDF файл</p>
              <p style={s.dropSub}>або перетягніть сюди</p>
              <button style={s.dropBtn} onClick={() => fileInputRef.current?.click()}>
                Вибрати файл
              </button>
            </div>
          ) : (
            <div style={s.canvasWrap}>
              <canvas ref={canvasRef} style={s.canvas} />
            </div>
          )}
        </div>

        {/* Info panel */}
        {backendInfo && (
          <div style={s.infoPanel}>
            <div style={s.infoPanelTitle}>🐍 Python аналіз</div>
            {Object.entries(backendInfo).map(([k, v]) => (
              <div key={k} style={s.infoRow}>
                <span style={s.infoKey}>{k}</span>
                <span style={s.infoVal}>{String(v)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Status bar */}
      <div style={s.statusBar}>
        <span>{fileName ?? 'Файл не відкрито'}</span>
        {pdfDoc && <span>Сторінка {currentPage} з {totalPages}</span>}
        {pdfDoc && <span>Масштаб: {Math.round(scale * 100)}%</span>}
        {pdfDoc && <span>Поворот: {rotation}°</span>}
        {searchQuery && <span style={{ color: '#4f7ef8' }}>Пошук: "{searchQuery}" — {searchMatches} знайдено</span>}
      </div>
    </div>
  )
}

const s: Record<string, CSSProperties> = {
  root: { height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-app)', overflow: 'hidden' },
  topbar: { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', flexShrink: 0 },
  backBtn: { fontSize: 13, color: 'var(--text-secondary)', padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer' },
  topbarTitle: { display: 'flex', alignItems: 'center', gap: 8, flex: 1 },
  topbarName: { fontSize: 14, fontWeight: 500, color: 'var(--text-primary)', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  topbarMeta: { fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--mono)' },
  topbarRight: { display: 'flex', alignItems: 'center', gap: 8 },
  backendBadge: { fontSize: 12, padding: '2px 8px', borderRadius: 100, background: 'rgba(46,204,143,0.12)', color: '#2ecc8f', border: '1px solid rgba(46,204,143,0.2)' },
  openBtn: { fontSize: 13, padding: '6px 14px', borderRadius: 8, background: '#4f7ef8', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 500 },
  toolbar: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border)', flexShrink: 0 },
  toolGroup: { display: 'flex', alignItems: 'center', gap: 4 },
  toolBtn: { width: 30, height: 30, borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-hover)', color: 'var(--text-secondary)', fontSize: 15, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  pageInput: { width: 40, height: 28, textAlign: 'center', background: 'var(--bg-hover)', border: '1px solid var(--border-md)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 13 },
  pageOf: { fontSize: 13, color: 'var(--text-muted)', whiteSpace: 'nowrap' },
  zoomSelect: { height: 28, padding: '0 6px', background: 'var(--bg-hover)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 13, cursor: 'pointer' },
  divider: { width: 1, height: 20, background: 'var(--border-md)', margin: '0 4px', flexShrink: 0 },
  loadingDot: { fontSize: 10, color: '#4f7ef8' },
  workspace: { flex: 1, display: 'flex', overflow: 'hidden' },
  sidebar: { width: 110, background: 'var(--bg-surface)', borderRight: '1px solid var(--border)', overflow: 'hidden auto', padding: '8px 6px', display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 },
  sidebarHeader: { fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.8px', textTransform: 'uppercase', padding: '2px 4px 6px', marginBottom: 4 },
  sidebarEmpty: { fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', marginTop: 20 },
  thumb: { border: '1.5px solid var(--border)', borderRadius: 6, overflow: 'hidden', cursor: 'pointer', background: '#fff' },
  thumbActive: { border: '1.5px solid #4f7ef8' },
  thumbNum: { fontSize: 10, textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-surface)', padding: '2px 0' },
  canvasArea: { flex: 1, overflow: 'auto', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 24, background: 'var(--bg-app)' },
  dropZone: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, height: '100%', color: 'var(--text-secondary)', border: '1.5px dashed var(--border-md)', borderRadius: 16, padding: '48px 32px', minWidth: 300 },
  dropIcon: { fontSize: 48, opacity: 0.4 },
  dropTitle: { fontSize: 16, fontWeight: 500, color: 'var(--text-secondary)' },
  dropSub: { fontSize: 13, color: 'var(--text-muted)' },
  dropBtn: { marginTop: 8, padding: '8px 20px', background: '#4f7ef8', color: '#fff', border: 'none', borderRadius: 8, fontSize: 14, cursor: 'pointer', fontWeight: 500 },
  canvasWrap: { display: 'inline-block' },
  canvas: { display: 'block', boxShadow: '0 4px 32px rgba(0,0,0,0.5)', borderRadius: 2 },
  infoPanel: { width: 200, background: 'var(--bg-surface)', borderLeft: '1px solid var(--border)', padding: 12, overflow: 'auto', flexShrink: 0 },
  infoPanelTitle: { fontSize: 12, fontWeight: 600, color: '#2ecc8f', marginBottom: 10 },
  infoRow: { marginBottom: 6 },
  infoKey: { display: 'block', fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' },
  infoVal: { fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'var(--mono)', wordBreak: 'break-all' },
  statusBar: { display: 'flex', gap: 20, padding: '4px 16px', background: 'var(--bg-surface)', borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--mono)', flexShrink: 0 },
}
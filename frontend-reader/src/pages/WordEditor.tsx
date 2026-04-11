import { useState, useRef, useCallback } from 'react'
import type { CSSProperties, ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import mammoth from 'mammoth'
import SearchPanel from '../components/SearchPanel.tsx'
import axios from 'axios'

interface Heading {
  id: string
  level: number
  text: string
}

interface BackendInfo {
  [key: string]: string | number | boolean
}

export default function WordEditor() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const [fileName, setFileName] = useState<string | null>(null)
  const [fileSize, setFileSize] = useState<string | null>(null)
  const [htmlContent, setHtmlContent] = useState('')
  const [rawText, setRawText] = useState('')
  const [headings, setHeadings] = useState<Heading[]>([])
  const [showSearch, setShowSearch] = useState(false)
  const [searchMatches, setSearchMatches] = useState(0)
  const [searchCurrent, setSearchCurrent] = useState(0)
  const [loading, setLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [backendInfo, setBackendInfo] = useState<BackendInfo | null>(null)
  const [wordCount, setWordCount] = useState(0)
  const [activeHeading, setActiveHeading] = useState<string | null>(null)

  const loadFile = useCallback(async (file: File) => {
    setFileName(file.name)
    setFileSize((file.size / 1024).toFixed(1) + ' KB')
    setLoading(true)
    setHtmlContent('')
    setHeadings([])
    setBackendInfo(null)

    const arrayBuffer = await file.arrayBuffer()

    const result = await mammoth.convertToHtml(
      { arrayBuffer },
      {
        styleMap: [
          "p[style-name='Heading 1'] => h1:fresh",
          "p[style-name='Heading 2'] => h2:fresh",
          "p[style-name='Heading 3'] => h3:fresh",
          "p[style-name='Heading 4'] => h4:fresh",
        ],
      },
    )

    const textResult = await mammoth.extractRawText({ arrayBuffer })
    const text = textResult.value
    setRawText(text)
    setWordCount(text.trim().split(/\s+/).filter(Boolean).length)

    const html = result.value
    setHtmlContent(html)

    const parser = new DOMParser()
    const doc = parser.parseFromString(html, 'text/html')
    const hNodes = doc.querySelectorAll('h1, h2, h3, h4')
    const parsed: Heading[] = Array.from(hNodes).map((h, i) => ({
      id: `heading-${i}`,
      level: parseInt(h.tagName[1]),
      text: h.textContent ?? '',
    }))
    setHeadings(parsed)
    setLoading(false)

    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await axios.post<BackendInfo>('/api/word/info', formData)
      setBackendInfo(res.data)
    } catch {
      setBackendInfo(null)
    }
  }, [])

  const getHtmlWithIds = (): string => {
    if (!htmlContent) return ''
    let counter = 0
    return htmlContent.replace(/<(h[1-4])[^>]*>/g, (_match, tag: string) => {
      return `<${tag} id="heading-${counter++}">`
    })
  }

  const scrollToHeading = (id: string) => {
    setActiveHeading(id)
    contentRef.current?.querySelector(`#${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSearch = useCallback(
    (query: string) => {
      if (!query.trim()) {
        setSearchMatches(0)
        setSearchCurrent(0)
        return
      }
      const text = rawText.toLowerCase()
      const q = query.toLowerCase()
      const results: number[] = []
      let idx = 0
      while ((idx = text.indexOf(q, idx)) !== -1) {
        results.push(idx)
        idx += q.length
      }
      setSearchMatches(results.length)
      setSearchCurrent(results.length > 0 ? 1 : 0)
      if ((window as any).find) {
        (window as any).find(query);
      }
    },
    [rawText],
  )

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) loadFile(file)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file?.name.endsWith('.docx')) loadFile(file)
  }

  const levelColors: Record<number, string> = { 1: '#4f7ef8', 2: '#7ba3fa', 3: '#a8c0fc', 4: '#d0dcfe' }
  const levelSize: Record<number, number> = { 1: 13, 2: 12, 3: 12, 4: 11 }
  const levelIndent: Record<number, number> = { 1: 0, 2: 10, 3: 18, 4: 24 }

  return (
    <div style={s.root}>
      {/* Topbar */}
      <div style={s.topbar}>
        <button style={s.backBtn} onClick={() => navigate('/')}>← Назад</button>
        <div style={s.topbarTitle}>
          <span style={{ color: '#2ecc8f', fontSize: 16 }}>📝</span>
          <span style={s.topbarName}>{fileName ?? 'Word Редактор'}</span>
          {fileSize && (
            <span style={s.topbarMeta}>
              {fileSize} · {wordCount.toLocaleString()} слів
            </span>
          )}
        </div>
        <div style={s.topbarRight}>
          {backendInfo && <span style={s.backendBadge}>🐍 Python</span>}
          <button style={s.openBtn} onClick={() => fileInputRef.current?.click()}>
            Відкрити DOCX
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.doc"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
        </div>
      </div>

      {/* Toolbar */}
      <div style={s.toolbar}>
        <div style={s.toolGroup}>
          <button
            style={{ ...s.toolBtn, color: showSearch ? '#2ecc8f' : undefined }}
            onClick={() => setShowSearch((v) => !v)}
          >⌕</button>
          <button style={s.toolBtn} onClick={() => window.print()}>⎙</button>
        </div>
        <div style={s.divider} />
        <button
          style={{ ...s.toolBtn, color: sidebarOpen ? '#2ecc8f' : undefined }}
          onClick={() => setSidebarOpen((v) => !v)}
        >☰</button>
        <div style={s.divider} />
        {wordCount > 0 && <span style={s.wordCountBadge}>{wordCount.toLocaleString()} слів</span>}
        {loading && <span style={{ ...s.loadingDot, color: '#2ecc8f' }}>●</span>}
      </div>

      {/* Search */}
      {showSearch && (
        <SearchPanel
          matches={searchMatches}
          currentMatch={searchCurrent}
          onSearch={handleSearch}
          onNext={() => setSearchCurrent((c) => Math.min(c + 1, searchMatches))}
          onPrev={() => setSearchCurrent((c) => Math.max(c - 1, 1))}
          onClose={() => setShowSearch(false)}
          accent="#2ecc8f"
        />
      )}

      <div style={s.workspace}>
        {/* Sidebar */}
        {sidebarOpen && (
          <div style={s.sidebar}>
            <div style={s.sidebarHeader}>Зміст</div>
            {headings.length === 0 && (
              <div style={s.sidebarEmpty}>
                {fileName ? 'Заголовки не знайдено' : 'Відкрийте документ'}
              </div>
            )}
            {headings.map((h) => (
              <div
                key={h.id}
                style={{
                  ...s.headingItem,
                  paddingLeft: 8 + levelIndent[h.level],
                  color: activeHeading === h.id ? '#2ecc8f' : levelColors[h.level],
                  background: activeHeading === h.id ? 'rgba(46,204,143,0.08)' : 'transparent',
                  fontSize: levelSize[h.level],
                }}
                onClick={() => scrollToHeading(h.id)}
              >
                <span style={{ opacity: 0.4, marginRight: 4, fontSize: 10 }}>H{h.level}</span>
                {h.text}
              </div>
            ))}

            {backendInfo && (
              <>
                <div style={{ ...s.sidebarHeader, marginTop: 16 }}>🐍 Python</div>
                {Object.entries(backendInfo).map(([k, v]) => (
                  <div key={k} style={s.infoRow}>
                    <div style={s.infoKey}>{k}</div>
                    <div style={s.infoVal}>{String(v)}</div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* Document content */}
        <div style={s.contentArea} onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
          {!htmlContent && !loading ? (
            <div style={s.dropZone}>
              <div style={s.dropIcon}>📝</div>
              <p style={s.dropTitle}>Відкрийте Word документ</p>
              <p style={s.dropSub}>або перетягніть .docx файл сюди</p>
              <button style={s.dropBtn} onClick={() => fileInputRef.current?.click()}>
                Вибрати файл
              </button>
            </div>
          ) : loading ? (
            <div style={s.dropZone}>
              <p style={{ color: '#666' }}>Конвертація документу...</p>
            </div>
          ) : (
            <div style={s.docPage}>
              <div
                ref={contentRef}
                className="doc-content"
                style={s.docContent}
                dangerouslySetInnerHTML={{ __html: getHtmlWithIds() }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Status bar */}
      <div style={s.statusBar}>
        <span>{fileName ?? 'Файл не відкрито'}</span>
        {wordCount > 0 && <span>{wordCount.toLocaleString()} слів</span>}
        {headings.length > 0 && <span>{headings.length} заголовків</span>}
        {backendInfo && <span style={{ color: '#2ecc8f' }}>Python бекенд активний</span>}
      </div>

      <style>{`
        .doc-content { font-family: 'Georgia', serif; font-size: 16px; line-height: 1.8; color: #1a1a2e; }
        .doc-content h1 { font-size: 26px; font-weight: 700; margin: 28px 0 14px; color: #111; border-bottom: 2px solid #eee; padding-bottom: 8px; }
        .doc-content h2 { font-size: 21px; font-weight: 600; margin: 24px 0 10px; color: #222; }
        .doc-content h3 { font-size: 17px; font-weight: 600; margin: 18px 0 8px; color: #333; }
        .doc-content h4 { font-size: 15px; font-weight: 600; margin: 14px 0 6px; color: #444; }
        .doc-content p { margin-bottom: 12px; }
        .doc-content table { border-collapse: collapse; width: 100%; margin: 16px 0; }
        .doc-content td, .doc-content th { border: 1px solid #ddd; padding: 8px 12px; font-size: 14px; }
        .doc-content th { background: #f5f5f5; font-weight: 600; }
        .doc-content ul, .doc-content ol { margin: 12px 0 12px 24px; }
        .doc-content li { margin-bottom: 4px; }
        .doc-content strong { font-weight: 700; }
        .doc-content em { font-style: italic; }
        .doc-content img { max-width: 100%; height: auto; border-radius: 4px; margin: 12px 0; }
        .doc-content blockquote { border-left: 3px solid #ccc; padding-left: 16px; margin: 16px 0; color: #666; font-style: italic; }
        ::selection { background: rgba(46,204,143,0.25); }
      `}</style>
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
  openBtn: { fontSize: 13, padding: '6px 14px', borderRadius: 8, background: '#2ecc8f', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 500 },
  toolbar: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border)', flexShrink: 0 },
  toolGroup: { display: 'flex', alignItems: 'center', gap: 4 },
  toolBtn: { width: 30, height: 30, borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-hover)', color: 'var(--text-secondary)', fontSize: 15, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  divider: { width: 1, height: 20, background: 'var(--border-md)', margin: '0 4px' },
  wordCountBadge: { fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--mono)' },
  loadingDot: { fontSize: 10 },
  workspace: { flex: 1, display: 'flex', overflow: 'hidden' },
  sidebar: { width: 220, background: 'var(--bg-surface)', borderRight: '1px solid var(--border)', overflow: 'hidden auto', padding: '8px 6px', display: 'flex', flexDirection: 'column', gap: 2, flexShrink: 0 },
  sidebarHeader: { fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.8px', textTransform: 'uppercase', padding: '2px 4px 8px' },
  sidebarEmpty: { fontSize: 12, color: 'var(--text-muted)', padding: '8px 4px' },
  headingItem: { padding: '4px 8px', borderRadius: 6, cursor: 'pointer', transition: 'all 0.15s', fontWeight: 400, lineHeight: 1.4 },
  infoRow: { marginBottom: 6, padding: '0 4px' },
  infoKey: { fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' },
  infoVal: { fontSize: 11, color: 'var(--text-secondary)', fontFamily: 'var(--mono)', wordBreak: 'break-all' },
  contentArea: { flex: 1, overflow: 'auto', background: '#f0f0f0', display: 'flex', justifyContent: 'center', padding: '32px 24px' },
  dropZone: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, width: '100%', border: '1.5px dashed #ccc', borderRadius: 16, padding: '48px 32px', minWidth: 300, background: '#fff' },
  dropIcon: { fontSize: 48, opacity: 0.4 },
  dropTitle: { fontSize: 16, fontWeight: 500, color: '#666' },
  dropSub: { fontSize: 13, color: '#999' },
  dropBtn: { marginTop: 8, padding: '8px 20px', background: '#2ecc8f', color: '#fff', border: 'none', borderRadius: 8, fontSize: 14, cursor: 'pointer', fontWeight: 500 },
  docPage: { width: '100%', maxWidth: 800, background: '#fff', borderRadius: 4, boxShadow: '0 2px 24px rgba(0,0,0,0.12)', minHeight: 400 },
  docContent: { padding: '64px 72px' },
  statusBar: { display: 'flex', gap: 20, padding: '4px 16px', background: 'var(--bg-surface)', borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--mono)', flexShrink: 0 },
}
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { useNavigate } from 'react-router-dom'
import { useState, useEffect, useRef, CSSProperties } from 'react'
import axios from 'axios'

// ─── Types ───────────────────────────────────────────────────────────────────

interface SaveStatus {
  type: 'idle' | 'saving' | 'saved' | 'error'
  message: string
}

// ─── Toolbar Button ───────────────────────────────────────────────────────────

function ToolBtn({
  onClick,
  active,
  disabled,
  title,
  children,
}: {
  onClick: () => void
  active?: boolean
  disabled?: boolean
  title?: string
  children: React.ReactNode
}) {
  return (
    <button
      onMouseDown={(e) => { e.preventDefault(); onClick() }}
      disabled={disabled}
      title={title}
      style={{
        ...tb.btn,
        ...(active ? tb.btnActive : {}),
        ...(disabled ? tb.btnDisabled : {}),
      }}
    >
      {children}
    </button>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function NewDocument() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('Новий документ')
  const [editingTitle, setEditingTitle] = useState(false)
  const [wordCount, setWordCount] = useState(0)
  const [charCount, setCharCount] = useState(0)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ type: 'idle', message: '' })
  const [showColorPicker, setShowColorPicker] = useState(false)

  const colors = ['#1a1a1a', '#e03e3e', '#d9730d', '#dfab01', '#0f7b6c', '#0b6e99', '#6940a5', '#ad1a72']
  const highlights = ['#fef3cd', '#fce8e8', '#e8f4fd', '#e8f6f0', '#f3e8ff', '#fff0e8']

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        // Вимикаємо ті що підключаємо окремо
        link: false,
        underline: false,
      }),
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Image.configure({ inline: false, allowBase64: true }),
      Link.configure({ openOnClick: false }),
      Placeholder.configure({
        placeholder: 'Почніть писати документ...',
      }),
    ],
    content: '<p></p>',
    onUpdate: ({ editor }) => {
      const text = editor.getText()
      setWordCount(text.trim().split(/\s+/).filter(Boolean).length)
      setCharCount(text.length)
      // Autosave to localStorage
      localStorage.setItem('doceditor_draft', JSON.stringify({
        title,
        content: editor.getHTML(),
        savedAt: new Date().toISOString(),
      }))
    },
  })

  // Load draft from localStorage
  useEffect(() => {
    const draft = localStorage.getItem('doceditor_draft')
    if (draft && editor) {
      try {
        const parsed = JSON.parse(draft)
        if (parsed.content) editor.commands.setContent(parsed.content)
        if (parsed.title) setTitle(parsed.title)
      } catch {}
    }
  }, [editor])

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        saveDocx()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [editor, title])

  // Insert image from file
  const insertImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !editor) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      editor.chain().focus().setImage({ src: ev.target?.result as string }).run()
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  // Save as DOCX
  const saveDocx = async () => {
    if (!editor) return
    setSaveStatus({ type: 'saving', message: 'Зберігаємо DOCX...' })
    try {
      const res = await axios.post(
        '/api/word/create',
        { title, html: editor.getHTML() },
        { responseType: 'blob' },
      )
      const url = URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `${title}.docx`
      a.click()
      URL.revokeObjectURL(url)
      setSaveStatus({ type: 'saved', message: '✓ DOCX збережено' })
      setTimeout(() => setSaveStatus({ type: 'idle', message: '' }), 3000)
    } catch {
      setSaveStatus({ type: 'error', message: '✗ Помилка збереження' })
      setTimeout(() => setSaveStatus({ type: 'idle', message: '' }), 3000)
    }
  }

  // Save as PDF
  const savePdf = async () => {
    if (!editor) return
    setSaveStatus({ type: 'saving', message: 'Генеруємо PDF...' })
    try {
      const res = await axios.post(
        '/api/pdf/create',
        { title, html: editor.getHTML() },
        { responseType: 'blob' },
      )
      const url = URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `${title}.pdf`
      a.click()
      URL.revokeObjectURL(url)
      setSaveStatus({ type: 'saved', message: '✓ PDF збережено' })
      setTimeout(() => setSaveStatus({ type: 'idle', message: '' }), 3000)
    } catch {
      setSaveStatus({ type: 'error', message: '✗ Помилка PDF' })
      setTimeout(() => setSaveStatus({ type: 'idle', message: '' }), 3000)
    }
  }

  const clearDoc = () => {
    if (!editor) return
    if (confirm('Очистити документ?')) {
      editor.commands.clearContent()
      setTitle('Новий документ')
      localStorage.removeItem('doceditor_draft')
    }
  }

  if (!editor) return null

  const setLink = () => {
    const url = prompt('Введіть URL:')
    if (url) editor.chain().focus().setLink({ href: url }).run()
  }

  return (
    <div style={s.root}>
      {/* Topbar */}
      <div style={s.topbar}>
        <button style={s.backBtn} onClick={() => navigate('/')}>← Назад</button>

        <div style={s.titleWrap}>
          {editingTitle ? (
            <input
              autoFocus
              style={s.titleInput}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => e.key === 'Enter' && setEditingTitle(false)}
            />
          ) : (
            <div style={s.titleDisplay} onClick={() => setEditingTitle(true)} title="Клікни щоб редагувати назву">
              <span style={s.titleText}>{title}</span>
              <span style={s.titleEdit}>✎</span>
            </div>
          )}
        </div>

        <div style={s.topbarRight}>
          {saveStatus.type !== 'idle' && (
            <span style={{
              ...s.saveStatus,
              color: saveStatus.type === 'error' ? '#e05c5c' : saveStatus.type === 'saved' ? '#2ecc8f' : '#4f7ef8',
            }}>
              {saveStatus.message}
            </span>
          )}
          <button style={s.pdfBtn} onClick={savePdf}>↓ PDF</button>
          <button style={s.saveBtn} onClick={saveDocx}>↓ DOCX &nbsp;<span style={{ opacity: 0.6, fontSize: 11 }}>Ctrl+S</span></button>
        </div>
      </div>

      {/* Toolbar */}
      <div style={s.toolbar}>
        {/* History */}
        <div style={s.group}>
          <ToolBtn onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} title="Відмінити">↩</ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} title="Повторити">↪</ToolBtn>
        </div>
        <div style={s.sep} />

        {/* Headings */}
        <div style={s.group}>
          <select
            style={s.headingSelect}
            value={
              editor.isActive('heading', { level: 1 }) ? '1' :
              editor.isActive('heading', { level: 2 }) ? '2' :
              editor.isActive('heading', { level: 3 }) ? '3' :
              editor.isActive('heading', { level: 4 }) ? '4' : '0'
            }
            onChange={(e) => {
              const v = Number(e.target.value)
              if (v === 0) editor.chain().focus().setParagraph().run()
              else editor.chain().focus().toggleHeading({ level: v as 1|2|3|4 }).run()
            }}
          >
            <option value="0">Абзац</option>
            <option value="1">Заголовок 1</option>
            <option value="2">Заголовок 2</option>
            <option value="3">Заголовок 3</option>
            <option value="4">Заголовок 4</option>
          </select>
        </div>
        <div style={s.sep} />

        {/* Format */}
        <div style={s.group}>
          <ToolBtn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Жирний (Ctrl+B)">
            <strong>B</strong>
          </ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Курсив (Ctrl+I)">
            <em>I</em>
          </ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Підкреслення (Ctrl+U)">
            <span style={{ textDecoration: 'underline' }}>U</span>
          </ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="Закреслення">
            <span style={{ textDecoration: 'line-through' }}>S</span>
          </ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')} title="Код">
            {'</>'}
          </ToolBtn>
        </div>
        <div style={s.sep} />

        {/* Color */}
        <div style={{ ...s.group, position: 'relative' }}>
          <div style={{ position: 'relative' }}>
            <ToolBtn onClick={() => setShowColorPicker(v => !v)} title="Колір тексту">
              <span style={{ fontSize: 13 }}>A</span>
              <span style={{ display: 'block', height: 3, width: 14, background: editor.getAttributes('textStyle').color || '#e8eaf0', borderRadius: 1, marginTop: 1 }} />
            </ToolBtn>
            {showColorPicker && (
              <div style={s.colorPicker}>
                <div style={s.colorGrid}>
                  {colors.map(c => (
                    <div key={c} style={{ ...s.colorSwatch, background: c }}
                      onClick={() => { editor.chain().focus().setColor(c).run(); setShowColorPicker(false) }} />
                  ))}
                </div>
                <div style={{ borderTop: '1px solid var(--border)', padding: '6px 8px 2px', fontSize: 11, color: 'var(--text-muted)' }}>Виділення</div>
                <div style={s.colorGrid}>
                  {highlights.map(c => (
                    <div key={c} style={{ ...s.colorSwatch, background: c, border: '1px solid #ccc' }}
                      onClick={() => { editor.chain().focus().toggleHighlight({ color: c }).run(); setShowColorPicker(false) }} />
                  ))}
                </div>
                <button style={s.clearColorBtn} onClick={() => { editor.chain().focus().unsetColor().run(); editor.chain().focus().unsetHighlight().run(); setShowColorPicker(false) }}>
                  Скинути
                </button>
              </div>
            )}
          </div>
        </div>
        <div style={s.sep} />

        {/* Alignment */}
        <div style={s.group}>
          <ToolBtn onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} title="По лівому краю">≡</ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} title="По центру">
            <span style={{ display: 'block', textAlign: 'center' }}>≡</span>
          </ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} title="По правому краю">≡</ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().setTextAlign('justify').run()} active={editor.isActive({ textAlign: 'justify' })} title="По ширині">≡</ToolBtn>
        </div>
        <div style={s.sep} />

        {/* Lists */}
        <div style={s.group}>
          <ToolBtn onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Маркований список">• ≡</ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Нумерований список">1. ≡</ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title="Цитата">❝</ToolBtn>
          <ToolBtn onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Горизонтальна лінія">—</ToolBtn>
        </div>
        <div style={s.sep} />

        {/* Insert */}
        <div style={s.group}>
          <ToolBtn onClick={setLink} active={editor.isActive('link')} title="Додати посилання">🔗</ToolBtn>
          <ToolBtn onClick={() => fileInputRef.current?.click()} title="Вставити зображення">🖼</ToolBtn>
          <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={insertImage} />
        </div>
        <div style={s.sep} />

        {/* Clear */}
        <ToolBtn onClick={clearDoc} title="Очистити документ">🗑</ToolBtn>
      </div>

      {/* Editor area */}
      <div style={s.editorArea} onClick={() => setShowColorPicker(false)}>
        <div style={s.page}>
          <EditorContent editor={editor} style={s.editorContent} />
        </div>
      </div>

      {/* Status bar */}
      <div style={s.statusBar}>
        <span>{wordCount} слів</span>
        <span>{charCount} символів</span>
        <span style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>
          Автозбереження активне · Ctrl+S — зберегти DOCX
        </span>
      </div>

      {/* Editor styles */}
      <style>{`
        .ProseMirror {
          outline: none;
          min-height: 600px;
          font-family: 'Georgia', serif;
          font-size: 16px;
          line-height: 1.8;
          color: #1a1a2e;
        }
        .ProseMirror p { margin-bottom: 10px; }
        .ProseMirror h1 { font-size: 28px; font-weight: 700; margin: 28px 0 14px; color: #111; border-bottom: 2px solid #eee; padding-bottom: 8px; }
        .ProseMirror h2 { font-size: 22px; font-weight: 600; margin: 22px 0 10px; color: #1a1a2e; }
        .ProseMirror h3 { font-size: 18px; font-weight: 600; margin: 18px 0 8px; color: #222; }
        .ProseMirror h4 { font-size: 15px; font-weight: 600; margin: 14px 0 6px; color: #333; }
        .ProseMirror ul, .ProseMirror ol { margin: 10px 0 10px 24px; }
        .ProseMirror li { margin-bottom: 4px; }
        .ProseMirror blockquote { border-left: 3px solid #4f7ef8; padding-left: 16px; margin: 16px 0; color: #555; font-style: italic; background: #f8f9ff; padding: 12px 16px; border-radius: 0 6px 6px 0; }
        .ProseMirror code { background: #f0f0f0; padding: 1px 5px; border-radius: 4px; font-family: 'DM Mono', monospace; font-size: 14px; color: #d63031; }
        .ProseMirror pre { background: #1e2334; color: #e8eaf0; padding: 16px; border-radius: 8px; font-family: 'DM Mono', monospace; font-size: 14px; margin: 12px 0; overflow-x: auto; }
        .ProseMirror pre code { background: transparent; color: inherit; padding: 0; }
        .ProseMirror hr { border: none; border-top: 2px solid #eee; margin: 20px 0; }
        .ProseMirror img { max-width: 100%; border-radius: 6px; margin: 12px 0; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
        .ProseMirror a { color: #4f7ef8; text-decoration: underline; }
        .ProseMirror p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          color: #aaa;
          pointer-events: none;
          float: left;
          height: 0;
        }
        .ProseMirror ::selection { background: rgba(79,126,248,0.2); }
      `}</style>
    </div>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s: Record<string, CSSProperties> = {
  root: { height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-app)', overflow: 'hidden' },

  topbar: { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', flexShrink: 0 },
  backBtn: { fontSize: 13, color: 'var(--text-secondary)', padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer' },
  titleWrap: { flex: 1, display: 'flex', justifyContent: 'center' },
  titleDisplay: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '4px 10px', borderRadius: 6, transition: 'background 0.15s' },
  titleText: { fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' },
  titleEdit: { fontSize: 13, color: 'var(--text-muted)' },
  titleInput: { fontSize: 15, fontWeight: 600, background: 'var(--bg-hover)', border: '1px solid var(--border-md)', borderRadius: 6, color: 'var(--text-primary)', padding: '4px 10px', outline: 'none', textAlign: 'center', width: 300 },
  topbarRight: { display: 'flex', alignItems: 'center', gap: 8 },
  saveStatus: { fontSize: 12, fontFamily: 'var(--mono)' },
  pdfBtn: { fontSize: 13, padding: '6px 14px', borderRadius: 8, background: 'transparent', color: '#e05c5c', border: '1px solid #e05c5c40', cursor: 'pointer', fontWeight: 500 },
  saveBtn: { fontSize: 13, padding: '6px 14px', borderRadius: 8, background: '#4f7ef8', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 500 },

  toolbar: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, padding: '6px 12px', background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border)', flexShrink: 0 },
  group: { display: 'flex', alignItems: 'center', gap: 2 },
  sep: { width: 1, height: 20, background: 'var(--border-md)', margin: '0 4px', flexShrink: 0 },
  headingSelect: { height: 28, padding: '0 6px', background: 'var(--bg-hover)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 13, cursor: 'pointer' },

  colorPicker: { position: 'absolute', top: 36, left: 0, zIndex: 100, background: 'var(--bg-elevated)', border: '1px solid var(--border-md)', borderRadius: 10, padding: 8, boxShadow: '0 8px 32px rgba(0,0,0,0.4)', minWidth: 160 },
  colorGrid: { display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 4, padding: '4px 0' },
  colorSwatch: { width: 18, height: 18, borderRadius: 4, cursor: 'pointer', transition: 'transform 0.1s' },
  clearColorBtn: { width: '100%', marginTop: 6, padding: '4px 0', background: 'var(--bg-hover)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-secondary)', fontSize: 12, cursor: 'pointer' },

  editorArea: { flex: 1, overflow: 'auto', background: '#f0f0f0', display: 'flex', justifyContent: 'center', padding: '32px 24px' },
  page: { width: '100%', maxWidth: 800, background: '#fff', borderRadius: 4, boxShadow: '0 2px 24px rgba(0,0,0,0.12)', padding: '64px 72px', minHeight: 600 },
  editorContent: { width: '100%' },

  statusBar: { display: 'flex', gap: 20, padding: '4px 16px', background: 'var(--bg-surface)', borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--mono)', flexShrink: 0 },
}

const tb: Record<string, CSSProperties> = {
  btn: { height: 28, minWidth: 28, padding: '0 6px', borderRadius: 5, border: '1px solid transparent', background: 'transparent', color: 'var(--text-secondary)', fontSize: 13, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transition: 'all 0.1s', flexShrink: 0 },
  btnActive: { background: 'rgba(79,126,248,0.15)', color: '#4f7ef8', borderColor: 'rgba(79,126,248,0.3)' },
  btnDisabled: { opacity: 0.3, cursor: 'not-allowed' },
}

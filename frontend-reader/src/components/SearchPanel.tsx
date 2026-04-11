import { useState, useEffect, useRef } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'

interface SearchPanelProps {
  matches: number
  currentMatch: number
  onSearch: (query: string) => void
  onNext: () => void
  onPrev: () => void
  onClose: () => void
  accent?: string
}

export default function SearchPanel({
  matches,
  currentMatch,
  onSearch,
  onNext,
  onPrev,
  onClose,
  accent = '#4f7ef8',
}: SearchPanelProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value)
    onSearch(e.target.value)
  }

  const handleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.shiftKey ? onPrev() : onNext()
    if (e.key === 'Escape') onClose()
  }

  return (
    <div style={styles.panel}>
      <div style={styles.inputRow}>
        <span style={styles.searchIcon}>⌕</span>
        <input
          ref={inputRef}
          style={styles.input}
          placeholder="Пошук у документі..."
          value={query}
          onChange={handleChange}
          onKeyDown={handleKey}
        />
        {matches > 0 && (
          <span style={{ ...styles.counter, color: accent }}>
            {currentMatch}/{matches}
          </span>
        )}
        {query && matches === 0 && <span style={styles.noMatch}>Не знайдено</span>}
      </div>
      <div style={styles.actions}>
        <button style={styles.navBtn} onClick={onPrev} title="Попередній (Shift+Enter)">↑</button>
        <button style={styles.navBtn} onClick={onNext} title="Наступний (Enter)">↓</button>
        <button style={styles.closeBtn} onClick={onClose}>✕</button>
      </div>
    </div>
  )
}

const styles: Record<string, CSSProperties> = {
  panel: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border)', flexShrink: 0 },
  inputRow: { flex: 1, display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-hover)', borderRadius: 8, padding: '0 10px', border: '1px solid var(--border-md)' },
  searchIcon: { fontSize: 16, color: 'var(--text-muted)', userSelect: 'none' },
  input: { flex: 1, background: 'transparent', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 14, padding: '7px 0' },
  counter: { fontSize: 12, fontFamily: 'var(--mono)', whiteSpace: 'nowrap' },
  noMatch: { fontSize: 12, color: '#e05c5c', whiteSpace: 'nowrap' },
  actions: { display: 'flex', gap: 4 },
  navBtn: { width: 28, height: 28, borderRadius: 6, background: 'var(--bg-hover)', border: '1px solid var(--border)', color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
  closeBtn: { width: 28, height: 28, borderRadius: 6, background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' },
}
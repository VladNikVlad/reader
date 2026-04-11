import { useNavigate } from 'react-router-dom'
import { useState, CSSProperties } from 'react'

interface Editor {
  id: string
  path: string
  label: string
  icon: string
  accent: string
  accentDim: string
  description: string
  features: string[]
  ext: string
}

const editors: Editor[] = [
  {
    id: 'new',
    path: '/new',
    label: 'Створити документ',
    icon: '✦',
    accent: '#a855f7',
    accentDim: 'rgba(168,85,247,0.12)',
    description: 'Новий документ з нуля. Редактор з форматуванням, зображеннями, збереженням у DOCX та PDF.',
    features: [
      'Жирний, курсив, підкреслення',
      'Заголовки H1–H4',
      'Списки та цитати',
      'Вставка зображень',
      'Кольори та виділення',
      'Зберегти як DOCX або PDF',
    ],
    ext: 'новий',
  },
  {
    id: 'pdf',
    path: '/pdf',
    label: 'PDF Редактор',
    icon: '📄',
    accent: '#4f7ef8',
    accentDim: 'rgba(79,126,248,0.12)',
    description: 'Перегляд, анотації, пошук тексту, мініатюри сторінок. Підтримка великих файлів.',
    features: [
      'Перегляд та навігація',
      'Пошук по тексту',
      'Мініатюри сторінок',
      'Масштабування та поворот',
      'OCR через Python',
      'Витяг тексту та таблиць',
    ],
    ext: '.pdf',
  },
  {
    id: 'word',
    path: '/word',
    icon: '📝',
    label: 'Word Редактор',
    accent: '#2ecc8f',
    accentDim: 'rgba(46,204,143,0.12)',
    description: 'Читання та редагування DOCX файлів. Форматування, таблиці, зображення.',
    features: [
      'Читання DOCX файлів',
      'Перегляд форматування',
      'Пошук по документу',
      'Структура заголовків',
      'Конвертація через Python',
      'Збереження змін',
    ],
    ext: '.docx',
  },
]

export default function Home() {
  const navigate = useNavigate()
  const [hovered, setHovered] = useState<string | null>(null)

  return (
    <div style={styles.root}>
      <div style={styles.noise} />

      <header style={styles.header}>
        <div style={styles.logo}>
          <span style={styles.logoMark}>◈</span>
          <span style={styles.logoText}>DocEditor</span>
        </div>
        <nav style={styles.nav}>
          <span style={styles.navItem}>Документи</span>
          <span style={styles.navItem}>Про проєкт</span>
        </nav>
      </header>

      <main style={styles.main}>
        <div style={styles.hero}>
          <div style={styles.badge}>Безкоштовно · Open Source</div>
          <h1 style={styles.title}>
            Редактор<br />
            <span style={styles.titleAccent}>документів</span>
          </h1>
          <p style={styles.subtitle}>
            Відкрий PDF або Word файл прямо в браузері.<br />
            Пошук, анотації, конвертація — все в одному місці.
          </p>
        </div>

        <div style={styles.cards}>
          {editors.map((ed) => (
            <button
              key={ed.id}
              style={{
                ...styles.card,
                ...(hovered === ed.id
                  ? { ...styles.cardHovered, borderColor: ed.accent, background: ed.accentDim }
                  : {}),
              }}
              onMouseEnter={() => setHovered(ed.id)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => navigate(ed.path)}
            >
              <div style={styles.cardTop}>
                <div style={{ ...styles.cardIcon, background: ed.accentDim, color: ed.accent }}>
                  {ed.icon}
                </div>
                <div
                  style={{
                    ...styles.cardBadge,
                    color: ed.accent,
                    borderColor: ed.accent + '40',
                  }}
                >
                  {ed.ext}
                </div>
              </div>

              <div style={styles.cardLabel}>{ed.label}</div>
              <p style={styles.cardDesc}>{ed.description}</p>

              <ul style={styles.featureList}>
                {ed.features.map((f) => (
                  <li key={f} style={styles.featureItem}>
                    <span style={{ ...styles.featureDot, background: ed.accent }} />
                    {f}
                  </li>
                ))}
              </ul>

              <div style={{ ...styles.cardAction, color: ed.accent }}>
                Відкрити редактор →
              </div>
            </button>
          ))}
        </div>

        <div style={styles.stack}>
          <span style={styles.stackLabel}>Технології:</span>
          {['React 18', 'TypeScript', 'PDF.js', 'Mammoth.js', 'FastAPI', 'PyMuPDF', 'python-docx'].map(
            (t) => (
              <span key={t} style={styles.stackTag}>
                {t}
              </span>
            ),
          )}
        </div>
      </main>
    </div>
  )
}

const styles: Record<string, CSSProperties> = {
  root: { minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' },
  noise: {
    position: 'fixed', inset: 0,
    backgroundImage: `radial-gradient(ellipse 80% 60% at 20% 10%, rgba(79,126,248,0.08) 0%, transparent 60%),
      radial-gradient(ellipse 60% 50% at 80% 80%, rgba(46,204,143,0.06) 0%, transparent 60%)`,
    pointerEvents: 'none', zIndex: 0,
  },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 48px', borderBottom: '1px solid var(--border)', position: 'relative', zIndex: 1 },
  logo: { display: 'flex', alignItems: 'center', gap: 10 },
  logoMark: { fontSize: 22, color: '#4f7ef8' },
  logoText: { fontSize: 18, fontWeight: 600, letterSpacing: '-0.3px', color: 'var(--text-primary)' },
  nav: { display: 'flex', gap: 24 },
  navItem: { fontSize: 14, color: 'var(--text-secondary)', cursor: 'pointer' },
  main: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 24px 48px', position: 'relative', zIndex: 1 },
  hero: { textAlign: 'center', marginBottom: 56 },
  badge: { display: 'inline-block', padding: '4px 14px', borderRadius: 100, border: '1px solid var(--border-md)', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 24, letterSpacing: '0.3px' },
  title: { fontSize: 'clamp(42px, 6vw, 72px)' as unknown as number, fontWeight: 600, letterSpacing: '-2px', lineHeight: 1.05, marginBottom: 20, color: 'var(--text-primary)' },
  titleAccent: { background: 'linear-gradient(135deg, #4f7ef8 0%, #2ecc8f 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' },
  subtitle: { fontSize: 17, color: 'var(--text-secondary)', lineHeight: 1.7, maxWidth: 420, margin: '0 auto' },
  cards: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, width: '100%', maxWidth: 1000, marginBottom: 48 },
  card: { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)', padding: '28px 28px 24px', textAlign: 'left', cursor: 'pointer', transition: 'all 0.2s ease', display: 'flex', flexDirection: 'column', gap: 12 },
  cardHovered: { transform: 'translateY(-3px)', boxShadow: 'var(--shadow-lg)' },
  cardTop: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  cardIcon: { width: 48, height: 48, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 },
  cardBadge: { fontSize: 11, fontFamily: 'var(--mono)', border: '1px solid', padding: '2px 8px', borderRadius: 6, letterSpacing: '0.5px' },
  cardLabel: { fontSize: 20, fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.3px' },
  cardDesc: { fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.6 },
  featureList: { listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6, margin: '4px 0' },
  featureItem: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-secondary)' },
  featureDot: { width: 5, height: 5, borderRadius: '50%', flexShrink: 0 },
  cardAction: { fontSize: 14, fontWeight: 500, marginTop: 4 },
  stack: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  stackLabel: { fontSize: 13, color: 'var(--text-muted)' },
  stackTag: { fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--text-secondary)', padding: '3px 10px', border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-surface)' },
}
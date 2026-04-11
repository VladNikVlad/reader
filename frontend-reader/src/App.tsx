import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Home from './pages/Home.tsx'
import PDFEditor from './pages/PDFEditor.tsx'
import WordEditor from './pages/WordEditor.tsx'

export default function App() {
  return (
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/pdf" element={<PDFEditor />} />
        <Route path="/word" element={<WordEditor />} />
      </Routes>
    </BrowserRouter>
  )
}
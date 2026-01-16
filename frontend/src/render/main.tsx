import { createRoot } from 'react-dom/client'
import RenderApp from './RenderApp'
import '../index.css'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(<RenderApp />)
}

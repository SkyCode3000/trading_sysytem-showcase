import { createRoot } from 'react-dom/client'
import RenderApp from './RenderApp'
import '../index.css'
import '../styles/globalChrome.css'
import '../styles/aiProse.css'
import '../styles/animations.css'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(<RenderApp />)
}

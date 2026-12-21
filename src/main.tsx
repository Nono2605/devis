import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/archivo/400.css'
import '@fontsource/archivo/500.css'
import '@fontsource/archivo/600.css'
import '@fontsource/archivo/700.css'
import '@fontsource/rammetto-one/400.css'
import './index.css'
import App from './App'
import { UpdateBanner } from './components/UpdateBanner'
import { listenPushNavigation } from './lib/push'

const root = document.getElementById('root')
if (!root) throw new Error('Élément #root introuvable')
listenPushNavigation()

createRoot(root).render(
  <StrictMode>
    <App />
    <UpdateBanner />
  </StrictMode>,
)

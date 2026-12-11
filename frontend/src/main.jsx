import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './refinement.css'
import './zen-sakura.css'
import './ascii-ink.css'
import './premium-themes.css'
import './yozakura.css'
import './night-voyage.css'
import './canvas.css'
import './fonts.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Register Service Worker for 24/7 instant mobile launch & offline availability
if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration note:', err);
    });
  });
}

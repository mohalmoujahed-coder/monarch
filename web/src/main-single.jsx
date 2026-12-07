import React from 'react'
import { createRoot } from 'react-dom/client'
import './fonts-single.css'
import './styles.css'
import App from './App'
import { hydrate } from './api'
// embedded build: catalogue comes from the in-file platform DB (same API as the live server)
const start = () => createRoot(document.getElementById('root')).render(<App />)
if (import.meta.env.VITE_EMBEDDED) hydrate().finally(start); else start()

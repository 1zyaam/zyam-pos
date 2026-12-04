import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './theme/tokens.css'
import { getPosTheme, applyPosTheme, getAdminTheme, applyAdminTheme } from './theme/theme.js'
import { getLang } from './lib/i18n/index.js'

// Apply stored themes + language BEFORE first paint so first paint matches.
applyPosTheme(getPosTheme())
applyAdminTheme(getAdminTheme())
document.documentElement.setAttribute('lang', getLang())

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

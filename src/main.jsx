import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

// Tells the index.html boot watchdog that the bundle loaded and React
// started — without this the watchdog would offer Retry after 12s.
document.getElementById('root').dataset.mounted = '1'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

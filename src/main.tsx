import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { initializeLanguage } from './hooks/useLanguage';
import './styles/tokens.css';
import './styles/app.css';

initializeLanguage();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

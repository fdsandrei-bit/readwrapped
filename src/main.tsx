import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
    {/* Vercel Web Analytics: só envia dados em produção e só funciona quando o site está hospedado na Vercel. */}
    <Analytics />
  </StrictMode>,
);

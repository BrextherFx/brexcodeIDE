import React from 'react';
import { createRoot } from 'react-dom/client';
import { DesktopApp } from './App.js';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DesktopApp />
  </React.StrictMode>
);

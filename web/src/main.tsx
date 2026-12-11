import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing');
// Public fictitious identity labels never run on a hosted/production build.
const fixtureMode = import.meta.env.DEV && location.protocol === 'http:' &&
  location.hostname === '127.0.0.1';
createRoot(root).render(<App fixtureMode={fixtureMode} />);

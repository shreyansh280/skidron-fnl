// Entry: bundled fonts, global styles, React root.
import { createRoot } from 'react-dom/client';
import '@fontsource/michroma/400.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './index.css';
import App from './App';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);

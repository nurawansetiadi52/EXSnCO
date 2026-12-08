import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {applyFontScale, readStoredFontScale} from './utils/fontScale.ts';

applyFontScale(readStoredFontScale());

createRoot(document.getElementById('root')!).render(<App />);

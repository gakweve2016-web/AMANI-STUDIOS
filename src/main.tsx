import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installGoogleTranslateDomSafetyPatch} from './lib/translate.ts';

installGoogleTranslateDomSafetyPatch();

createRoot(document.getElementById('root')!).render(<App />);

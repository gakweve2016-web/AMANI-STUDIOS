import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installGoogleTranslateDomSafetyPatch} from './lib/translate.ts';
import {initWebMcpOnPageLoad} from './lib/webmcp.ts';

installGoogleTranslateDomSafetyPatch();
initWebMcpOnPageLoad();

createRoot(document.getElementById('root')!).render(<App />);

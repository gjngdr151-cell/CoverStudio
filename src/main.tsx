import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installSliderScrollGuard } from './utils/sliderScrollGuard.ts';

installSliderScrollGuard();

createRoot(document.getElementById('root')!).render(<App />);

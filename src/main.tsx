import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installSliderScrollGuard } from './utils/sliderScrollGuard.ts';
import { installSystemMotionSettings } from './utils/motion.ts';

installSliderScrollGuard();
installSystemMotionSettings();

createRoot(document.getElementById('root')!).render(<App />);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createIndexedDbProjectRepository } from './persistence/indexeddb/project-indexeddb.repository';
import './styles.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('The root element was not found. Check index.html.');
}

const projectRepository = createIndexedDbProjectRepository();

createRoot(rootElement).render(
  <StrictMode>
    <App repository={projectRepository} />
  </StrictMode>,
);

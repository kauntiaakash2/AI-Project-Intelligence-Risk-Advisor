import { createRoot } from 'react-dom/client';
import { FileUpload } from './FileUpload';

// The portal has one dark theme, so the component always uses its dark styles.
window.mountFileUpload = (host, props) => {
  createRoot(host).render(
    <div className="dark flex min-h-96 w-full flex-1 rounded-lg border border-dashed border-neutral-200 bg-white dark:border-neutral-800 dark:bg-black">
      <FileUpload {...props} />
    </div>
  );
};

import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Activity01Icon, Target02Icon, Calendar03Icon, Shield01Icon,
  FolderOpenIcon, File02Icon, ArrowUpRight01Icon, Tick02Icon
} from '@hugeicons/core-free-icons';
import MagicBento from './MagicBento';
import './dashboard.css';

const icons = [Activity01Icon, Target02Icon, Calendar03Icon, Shield01Icon];

function Icon({ icon, size = 20 }) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.8} aria-hidden="true" />;
}

function Score({ label, value, detail, index }) {
  const available = Number.isFinite(value);
  return (
    <div className="overview-score">
      <h2><Icon icon={icons[index]} />{label}</h2>
      <div className="overview-reading">
        <strong>{available ? value : '—'}<small> / 100</small></strong>
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r="34" />
          {available && value > 0 && (
            <circle className="overview-arc" cx="40" cy="40" r="34" pathLength="100"
              strokeDasharray={`${value} 100`} style={{ '--score': value }} transform="rotate(-90 40 40)" />
          )}
        </svg>
      </div>
      <p>{detail}</p>
    </div>
  );
}

// Reuse the portal's chart renderers, including their accessible text and tooltips.
function Chart({ panel, className = 'overview-chart' }) {
  const host = useRef(null);
  useLayoutEffect(() => {
    host.current.appendChild(panel);
    return () => panel.remove();
  }, [panel]);
  return <div className={className} ref={host} />;
}

function GettingStarted({ count }) {
  return (
    <div className="overview-start">
      <div>
        <Icon icon={FolderOpenIcon} size={30} />
        <h2>{count ? 'Ready for analysis' : 'Start with your files'}</h2>
        <p>{count ? 'Select Update insights to run all three agents on your documents.' :
          'Upload a brief, meeting notes or a project plan to get your first health score.'}</p>
        <span>{count ? 'Manage documents' : 'Add documents'} <Icon icon={ArrowUpRight01Icon} size={16} /></span>
      </div>
      <div className="overview-files" aria-hidden="true">
        <div><Icon icon={File02Icon} size={32} /><i /><i /><i /></div>
      </div>
    </div>
  );
}

function setupItems(count) {
  return [
    { title: count ? 'Manage documents in Workspace' : 'Add documents in Workspace',
      href: 'workspace.html', colSpan: 2, content: <GettingStarted count={count} /> },
    { title: 'Analysis agents', content:
      <div className="overview-guide">
        <h2>Analysis agents</h2>
        {['Scope & deliverables', 'Risk & forecast', 'Blockers & actions'].map((name, i) =>
          <span key={name}><Icon icon={icons[i + 1]} size={17} />{name}</span>)}
      </div> },
    { title: 'Verified findings', description: 'Review risks and actions alongside the original quotes.',
      visual: <div className="overview-proof"><Icon icon={Tick02Icon} size={30} /></div> }
  ];
}

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
function subscribeMotion(listener) {
  motion.addEventListener('change', listener);
  return () => motion.removeEventListener('change', listener);
}

function Dashboard({ scores, charts, count }) {
  const items = scores ? [
    ...scores.map((score, index) => ({
      id: score.label, content: <Score {...score} index={index} />
    })),
    ...charts.map(panel => ({
      id: panel.className, colSpan: 2, rowSpan: 2, content: <Chart panel={panel} />
    }))
  ] : setupItems(count);

  return <PortalBento items={items} className={scores ? 'overview-board' : 'overview-setup'}
    rowHeight={scores ? 174 : 232} />;
}

function PortalBento({ items, className, rowHeight, expandable = false }) {
  const reduced = useSyncExternalStore(subscribeMotion, () => motion.matches);
  return <MagicBento key={String(reduced)} disableAnimations={reduced}
    style={{
      ...(expandable && { gridAutoRows: 'minmax(' + rowHeight + 'px, auto)' }),
      '--mb-shadow': '0 8px 25px -18px #142e5c45',
      '--mb-muted': '#c4c6cf', '--mb-ink': '#fff',
      '--mb-surface': 'var(--panel-surface)',
      '--mb-pad': 'clamp(18px, 2.3vw, 22px)',
      '--mb-glow-alpha': .95, '--mb-spot-alpha': .1
    }}
    className={className} intro={!expandable}
    items={items} columns={4} gap={12} radius={20} rowHeight={rowHeight}
    theme="dark" glowColor="#90b5ff" spotlightRadius={300} enableBorderGlow enableSpotlight
    // Shrinking a tall card while pressed moves its rows, so the browser drops the click.
    clickEffect={!expandable} textAutoHide={false} />;
}

window.mountDashboardBento = (host, props) => {
  const root = createRoot(host);
  root.render(<Dashboard {...props} />);
  return () => root.unmount();
};

// Keep the report's original elements, including disclosure state and SVG handlers.
window.mountHealthBento = (host, panels) => {
  const root = createRoot(host);
  const items = panels.map(({ panel, colSpan, rowSpan }) => ({
    colSpan, rowSpan, content: <Chart panel={panel} className="health-card-content" />
  }));
  root.render(<PortalBento className="health-board" items={items} rowHeight={200} expandable />);
  return () => root.unmount();
};

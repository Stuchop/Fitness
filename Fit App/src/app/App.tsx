/** App shell: storage gate, navigation and routes. HashRouter so it works on any static host. */
import { HashRouter, NavLink, Route, Routes } from 'react-router';
import { StoreProvider, useStore } from './store';
import { UpdatePrompt } from './UpdatePrompt';
import { AboutYou } from './screens/AboutYou';
import { Goals } from './screens/Goals';
import { HealthCheck } from './screens/HealthCheck';
import { Home } from './screens/Home';
import { Kit } from './screens/Kit';
import { NotFound } from './screens/NotFound';
import { Plans } from './screens/Plans';
import { PlanView } from './screens/PlanView';
import { Settings } from './screens/Settings';
import { Unlock } from './screens/Unlock';

const TABS: [string, string][] = [
  ['/', 'Today'],
  ['/plans', 'Plans'],
  ['/goals', 'Goals'],
  ['/kit', 'Kit'],
  ['/settings', 'Settings'],
];

function Shell() {
  const { hasPasscode, lockNow } = useStore();
  return (
    <>
      <header className="topbar no-print">
        <NavLink to="/" className="brand">
          Fitness planner
        </NavLink>
        {hasPasscode && (
          <button type="button" className="btn link" onClick={lockNow}>
            Lock
          </button>
        )}
      </header>
      <nav className="tabs no-print" aria-label="Main">
        {TABS.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            {label}
          </NavLink>
        ))}
      </nav>
      <main className="shell" id="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about-you" element={<AboutYou />} />
          <Route path="/health" element={<HealthCheck />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/kit" element={<Kit />} />
          <Route path="/plans" element={<Plans />} />
          <Route path="/plans/:id" element={<PlanView />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}

export function App() {
  return (
    <HashRouter>
      <StoreProvider
        renderLocked={() => <Unlock />}
        renderLoading={(s) =>
          s.kind === 'loading' ? (
            <main className="shell">
              <p className="meta" role="status">Opening…</p>
            </main>
          ) : (
            <main className="shell">
              <h1>Can&apos;t save on this device</h1>
              <p className="notice error" role="alert">{s.message}</p>
              <p>
                Try a normal (not private) browser window. On iPhone or iPad, open the app in Safari and add it to your
                Home Screen.
              </p>
            </main>
          )
        }
      >
        <Shell />
      </StoreProvider>
      <UpdatePrompt />
    </HashRouter>
  );
}

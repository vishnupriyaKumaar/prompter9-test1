import { Component, Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp } from './state/app.jsx';
import { QuestionDialog, Toasts } from './components/ui.jsx';
import Shell from './components/Shell.jsx';
import { setAppLanguage } from './i18n/translate.js';
import { useLocalAccount } from './modules/storage/localAccounts.js';

const Login = lazy(() => import('./pages/Login.jsx'));

const page = (load) => async () => ({ Component: (await load()).default });

const router = createHashRouter([
  {
    element: <Shell />,
    errorElement: <Crash />,
    hydrateFallbackElement: <div />,
    children: [
      { path: '/', lazy: page(() => import('./pages/Home.jsx')) },
      { path: '/script', lazy: page(() => import('./pages/ScriptHub.jsx')) },
      { path: '/write', lazy: page(() => import('./pages/Editor.jsx')) },
      { path: '/upload', lazy: page(() => import('./pages/Upload.jsx')) },
      { path: '/library', lazy: page(() => import('./pages/Library.jsx')) },
      { path: '/frame9', lazy: page(() => import('./pages/Frame9.jsx')) },
      { path: '/editor/:id', lazy: page(() => import('./pages/Editor.jsx')) },
      { path: '/videos', lazy: page(() => import('./pages/Videos.jsx')) },
      { path: '/videos/:id', lazy: page(() => import('./pages/Preview.jsx')) },
      { path: '/settings', lazy: page(() => import('./pages/Settings.jsx')) },
      { path: '*', element: <NotFound /> },
    ],
  },
  { path: '/studio/:id?', lazy: page(() => import('./pages/Studio.jsx')), errorElement: <Crash />, hydrateFallbackElement: <div /> },
]);

function NotFound() {
  return <main className="p-10"><h1 className="text-2xl font-bold">There is no page here</h1><a className="mt-3 inline-block text-blue underline" href="#/">Go home</a></main>;
}

function Crash() {
  return (
    <main className="mx-auto max-w-lg p-10">
      <h1 className="text-2xl font-bold">This page stopped working</h1>
      <p className="mt-2 text-mute">Your scripts and recordings are safe on this device. Reload to carry on.</p>
      <button className="mt-5 h-11 rounded-lg bg-violet px-4 font-semibold" onClick={() => { location.hash = '#/'; location.reload(); }}>Reload the app</button>
    </main>
  );
}

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <Crash /> : this.props.children;
  }
}

function App() {
  const { settings, user } = useApp();
  const local = useLocalAccount(); // accounts kept in this browser when Firebase is not set up
  useEffect(() => {
    if (settings) setAppLanguage(settings.appLang);
  }, [settings?.appLang]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!settings || user === undefined) return null;
  // Everyone signs in first, so one account works on all their devices.
  if (!user && !local) {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
        <Login />
      </Suspense>
    );
  }
  return <RouterProvider router={router} />;
}

createRoot(document.getElementById('root')).render(
  <Boundary>
    <AppProvider>
      <App />
      <Toasts />
      <QuestionDialog />
    </AppProvider>
  </Boundary>,
);

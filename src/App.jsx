import { Routes, Route, Navigate } from 'react-router-dom';
import Landing from './pages/Landing.jsx';
import AppShell from './pages/app/AppShell.jsx';
import Home from './pages/app/Home.jsx';
import Study from './pages/app/Study.jsx';
import Add from './pages/app/Add.jsx';
import Browse from './pages/app/Browse.jsx';
import Stats from './pages/app/Stats.jsx';
import Settings from './pages/app/Settings.jsx';
import Toast from './components/Toast.jsx';

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app/study/:did" element={<Study />} />
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="add" element={<Add />} />
          <Route path="browse" element={<Browse />} />
          <Route path="stats" element={<Stats />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toast />
    </>
  );
}

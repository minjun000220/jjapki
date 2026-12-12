import { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { isNative, setupBackButton } from './lib/native.js';
import Landing from './pages/Landing.jsx';
import AppShell from './pages/app/AppShell.jsx';
import Home from './pages/app/Home.jsx';
import Study from './pages/app/Study.jsx';
import Add from './pages/app/Add.jsx';
import Browse from './pages/app/Browse.jsx';
import Stats from './pages/app/Stats.jsx';
import Settings from './pages/app/Settings.jsx';
import Notes from './pages/app/Notes.jsx';
import Login from './pages/Login.jsx';
import Toast from './components/Toast.jsx';
import DialogHost from './components/Dialog.jsx';

export default function App() {
  const navigate = useNavigate();
  useEffect(() => {
    let off = () => {};
    setupBackButton(navigate).then((fn) => { off = fn; });
    return () => off();
  }, [navigate]);
  return (
    <>
      <Routes>
        <Route path="/" element={isNative ? <Navigate to="/app" replace /> : <Landing />} />
        <Route path="/app/study/:did" element={<Study />} />
        <Route path="/app/login" element={<Login />} />
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="add" element={<Add />} />
          <Route path="browse" element={<Browse />} />
          <Route path="notes" element={<Notes />} />
          <Route path="notes/:id" element={<Notes />} />
          <Route path="stats" element={<Stats />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to={isNative ? '/app' : '/'} replace />} />
      </Routes>
      <Toast />
      <DialogHost />
    </>
  );
}

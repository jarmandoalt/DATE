import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AdminPage from './pages/AdminPage.jsx';
import AnfitrionPage from './pages/AnfitrionPage.jsx';
import HomePage from './pages/HomePage.jsx';
import InvitadoPage from './pages/InvitadoPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/cita/:codigoCompleto" element={<InvitadoPage />} />
      <Route path="/rooms/:codigoCompleto/anfitrion" element={<AnfitrionPage />} />
      <Route path="/rooms/:codigoCompleto/invitado" element={<InvitadoPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

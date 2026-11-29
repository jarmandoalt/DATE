import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function HomePage() {
  const [codigoCompleto, setCodigoCompleto] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const savedCode = localStorage.getItem('miCita');
    if (savedCode) navigate(`/cita/${encodeURIComponent(savedCode)}`, { replace: true });
  }, [navigate]);

  function enterRoom(event) {
    event.preventDefault();
    const roomCode = codigoCompleto.trim();
    if (roomCode) {
      localStorage.setItem('miCita', roomCode);
      const manifestLink = document.getElementById('manifest-link');
      if (!manifestLink) {
        throw new Error('No se encontró el enlace al manifest de la cita.');
      }
      manifestLink.href = `/manifest/${encodeURIComponent(roomCode)}`;
      navigate(`/cita/${encodeURIComponent(roomCode)}`);
    }
  }

  return (
    <main className="home-page">
      <section className="home-card">
        <span className="home-mark" aria-hidden="true">♡</span>
        <h1>Entra a tu cita</h1>
        <form className="home-form" onSubmit={enterRoom}>
          <label htmlFor="room-code">Código completo</label>
          <input id="room-code" autoComplete="off" maxLength={70} onChange={(event) => setCodigoCompleto(event.target.value)} value={codigoCompleto} required />
          <button type="submit">Entrar</button>
        </form>
      </section>
    </main>
  );
}

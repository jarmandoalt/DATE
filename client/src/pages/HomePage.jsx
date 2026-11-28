import React from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function HomePage() {
  const [codigoCompleto, setCodigoCompleto] = useState('');
  const navigate = useNavigate();

  function enterRoom(event) {
    event.preventDefault();
    const roomCode = codigoCompleto.trim();
    if (roomCode) navigate(`/rooms/${encodeURIComponent(roomCode)}/invitado`);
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

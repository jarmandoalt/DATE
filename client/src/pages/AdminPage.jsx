import React, { useEffect, useRef, useState } from 'react';

import { Link } from 'react-router-dom';

import { QRCodeCanvas } from 'qrcode.react';

import { api } from '../api.js';
import { PhotoFrame } from '../components/PhotoFrame.jsx';

import { eventTypeLabels, formatStartDate, formatStartTime } from '../utils/room.js';

const initialRoomForm = {
  codigoCompleto: '',
  nombreAnfitrion: '',
  nombreInvitado: '',
  paletaFondo: 'rosa',
  mensajeEspera: '',
  whatsappDigitos: '',
  fechaInicio: '',
  modoInicio: 'hora_concreta',
  horaInicio: ''
};

const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];

const maximumImageSize = 5 * 1024 * 1024;
const photoFrameLabels = {
  ninguno: 'Sin marco',
  corazon: 'Corazón',
  polaroid: 'Polaroid',
  romantico: 'Marco romántico'
};
const roomPalettes = [
  { value: 'rosa', label: 'Rosa romántica', colors: ['#fff7f5', '#f6dce5', '#eeb9c8'] },
  { value: 'lavanda', label: 'Lavanda', colors: ['#faf6ff', '#e8def2', '#cbb8e2'] },
  { value: 'atardecer', label: 'Atardecer', colors: ['#fff8ef', '#f7dfc8', '#edb9a2'] },
  { value: 'cielo', label: 'Cielo sereno', colors: ['#f4f9ff', '#dce8f1', '#aac9df'] },
  { value: 'menta', label: 'Menta suave', colors: ['#f3fbf7', '#d9eee3', '#a8d1bc'] },
  { value: 'gris', label: 'Gris perla', colors: ['#f4f4f5', '#d4d4d8', '#a1a1aa'] },
  { value: 'grafito', label: 'Grafito', colors: ['#71717a', '#3f3f46', '#27272a'] },
  { value: 'negro', label: 'Negro noche', colors: ['#52525b', '#27272a', '#18181b'] }
];

function PhotoFramePreview({ file, frame, caption, tilt }) {
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return undefined;
    }

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!previewUrl) return null;

  return (
    <div className="photo-frame-preview">
      <p className="eyebrow">Previsualización</p>
      <PhotoFrame src={previewUrl} frame={frame} caption={caption} tilt={tilt} alt="Previsualización de la foto" />
    </div>
  );
}

function createEventDraft() {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return {
    id,
    tipo: '',
    mensaje: '',
    foto: null,
    marco: 'polaroid',
    textoMarco: '',
    inclinacion: 0,
    titulo: '',
    direccion: '',
    hora: '',
    pregunta: '',
    opciones: ['SÍ', 'NO'],
    respuestaCorrecta: '',
    mensajeRespuestaCorrecta: '',
    mensajeRespuestaIncorrecta: '',
    esquivarRespuestaCorrecta: false,
    vecesEsquiva: 3,
    timerModo: 'hora_llegada',
    fechaObjetivo: '',
    duracionMinutos: '',
    timerConfigurarAnfitrion: false,
    modoFinalizacion: 'solo_confirmacion',
    modoEnvioWhatsApp: 'chat',
    contenido: []
  };
}

function createPageDraft() {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return { id, avanzarPor: 'invitado', eventos: [] };
}

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function AdminPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState('dashboard');
  const [room, setRoom] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [roomForm, setRoomForm] = useState(initialRoomForm);
  const [pages, setPages] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [restartingRoomId, setRestartingRoomId] = useState('');
  const [deletingRoomId, setDeletingRoomId] = useState('');
  const [pendingRoomAction, setPendingRoomAction] = useState(null);
  const qrRef = useRef(null);

  async function login(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const result = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password })
      });
      setToken(result.token);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function startCreate() {
    setRoom(null);
    setRoomForm(initialRoomForm);
    setPages([]);
    setError('');
    setNotice('');
    setView('create');
  }

  function backToDashboard() {
    setError('');
    setNotice('');
    setView('dashboard');
  }

  async function loadRooms() {
    setError('');
    setNotice('');
    setPendingRoomAction(null);
    setRooms([]);
    setLoadingRooms(true);
    setView('list');
    try {
      setRooms(await api('/api/rooms', { token }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingRooms(false);
    }
  }

  async function restartRoom(item) {
    setError('');
    setNotice('');
    setRestartingRoomId(item._id);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(item.codigoCompleto)}/reiniciar`, {
        method: 'POST',
        token
      });
      setRooms((current) => current.map((roomItem) => (
        roomItem._id === item._id ? result.room : roomItem
      )));
      setPendingRoomAction(null);
      setNotice(`La sorpresa "${item.codigoCompleto}" se reinició correctamente.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRestartingRoomId('');
    }
  }

  async function deleteRoom(item) {
    setError('');
    setNotice('');
    setDeletingRoomId(item._id);
    try {
      await api(`/api/rooms/${encodeURIComponent(item.codigoCompleto)}`, {
        method: 'DELETE',
        token
      });
      setRooms((current) => current.filter((roomItem) => roomItem._id !== item._id));
      setPendingRoomAction(null);
      setNotice(`La sorpresa "${item.codigoCompleto}" se eliminó correctamente.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeletingRoomId('');
    }
  }

  function updatePage(pageIndex, updates) {
    setPages((current) => current.map((page, index) => (
      index === pageIndex ? { ...page, ...updates } : page
    )));
  }

  function updateEvent(pageIndex, eventIndex, updates) {
    setPages((current) => current.map((page, index) => (
      index === pageIndex
        ? {
            ...page,
            eventos: page.eventos.map((event, itemIndex) => (
              itemIndex === eventIndex ? { ...event, ...updates } : event
            ))
          }
        : page
    )));
  }

  function changeEventType(pageIndex, eventIndex, tipo) {
    updateEvent(pageIndex, eventIndex, { ...createEventDraft(), tipo });
  }

  function moveEvent(pageIndex, eventIndex, offset) {
    setPages((current) => current.map((page, index) => {
      if (index !== pageIndex) return page;
      const events = [...page.eventos];
      const destination = eventIndex + offset;
      if (destination < 0 || destination >= events.length) return page;
      [events[eventIndex], events[destination]] = [events[destination], events[eventIndex]];
      return { ...page, eventos };
    }));
  }

  function selectEventPhoto(pageIndex, eventIndex, file) {
    if (!file) return;
    if (!acceptedImageTypes.includes(file.type)) {
      setError('Elige una imagen JPG, PNG o WebP.');
      return;
    }
    if (file.size > maximumImageSize) {
      setError('Cada foto puede pesar hasta 5 MB.');
      return;
    }
    setError('');
    updateEvent(pageIndex, eventIndex, { foto: file });
  }

  function eventPayload(event) {
    if (event.tipo === 'mensaje') {
      return { tipo: event.tipo, mensaje: event.mensaje };
    }
    if (event.tipo === 'foto') {
      return {
        tipo: event.tipo,
        marco: event.marco,
        textoMarco: event.textoMarco,
        inclinacion: Number(event.inclinacion)
      };
    }
    if (event.tipo === 'lugar') {
      return {
        tipo: event.tipo,
        direccion: event.direccion,
        hora: event.hora,
        modoFinalizacion: event.modoFinalizacion,
        modoEnvioWhatsApp: event.modoFinalizacion === 'foto_whatsapp'
          ? event.modoEnvioWhatsApp
          : undefined
      };
    }
    if (event.tipo === 'pregunta') {
      return {
        tipo: event.tipo,
        pregunta: event.pregunta,
        opciones: event.opciones,
        respuestaCorrecta: event.respuestaCorrecta,
        mensajeRespuestaCorrecta: (event.mensajeRespuestaCorrecta || '').trim(),
        mensajeRespuestaIncorrecta: (event.mensajeRespuestaIncorrecta || '').trim(),
        esquivarRespuestaCorrecta: Boolean(event.esquivarRespuestaCorrecta),
        vecesEsquiva: event.esquivarRespuestaCorrecta ? Number(event.vecesEsquiva) : 0
      };
    }
    if (event.tipo === 'momento') {
      return { tipo: event.tipo };
    }
    if (event.timerConfigurarAnfitrion) {
      return { tipo: event.tipo, timerConfigurarAnfitrion: true };
    }
    return {
      tipo: event.tipo,
      timerConfigurarAnfitrion: false,
      timerModo: event.timerModo,
      fechaObjetivo: event.timerModo === 'hora_llegada'
        ? new Date(event.fechaObjetivo).toISOString()
        : undefined,
      duracionMinutos: event.timerModo === 'duracion'
        ? Number(event.duracionMinutos)
        : undefined
    };
  }

  async function createRoom(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (pages.length === 0) {
      setError('Agrega al menos una página a la sorpresa.');
      return;
    }
    if (pages.some((page) => page.eventos.length === 0)) {
      setError('Agrega al menos un evento en cada página.');
      return;
    }
    const pageEvents = pages.flatMap((page) => page.eventos);
    const invalidQuestion = pageEvents.find((event) => (
      event.tipo === 'pregunta'
      && (!event.respuestaCorrecta || !event.opciones.includes(event.respuestaCorrecta))
    ));
    if (invalidQuestion) {
      setError('Elige cuál respuesta será la correcta para cada pregunta.');
      return;
    }
    const invalidDodgeCount = pageEvents.find((event) => (
      event.tipo === 'pregunta'
      && event.esquivarRespuestaCorrecta
      && (!Number.isSafeInteger(Number(event.vecesEsquiva)) || Number(event.vecesEsquiva) < 1 || Number(event.vecesEsquiva) > 20)
    ));
    if (invalidDodgeCount) {
      setError('Configura entre 1 y 20 veces para esquivar el clic en cada pregunta.');
      return;
    }
    const invalidTimer = pageEvents.find((event) => {
      if (event.tipo !== 'timer' || event.timerConfigurarAnfitrion) return false;
      if (event.timerModo === 'duracion') {
        const minutes = Number(event.duracionMinutos);
        return !Number.isSafeInteger(minutes)
          || minutes < 1
          || !Number.isFinite(new Date(Date.now() + minutes * 60_000).getTime());
      }
      const target = new Date(event.fechaObjetivo);
      return Number.isNaN(target.getTime()) || target.getTime() <= Date.now();
    });
    if (invalidTimer) {
      setError('Configura cada cuenta regresiva con una hora futura o una duración entera de minutos mayor que cero.');
      return;
    }
    const photosCount = pageEvents.filter((event) => event.tipo === 'foto' && event.foto).length;
    if (photosCount > 20) {
      setError('Puedes agregar hasta 20 fotos por room.');
      return;
    }
    const needsWhatsApp = pageEvents.some((event) => (
      event.tipo === 'lugar' && event.modoFinalizacion === 'foto_whatsapp'
    ));
    if (needsWhatsApp && !/^\d{10}$/.test(roomForm.whatsappDigitos)) {
      setError('Escribe los 10 dígitos del WhatsApp de la pareja.');
      return;
    }

    let programadaPara = null;
    if (roomForm.modoInicio === 'hora_concreta') {
      const start = new Date(`${roomForm.fechaInicio}T${roomForm.horaInicio}:00`);
      if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) {
        setError('Selecciona una fecha y hora futuras para liberar el primer evento.');
        return;
      }
      programadaPara = start.toISOString();
    }

    const { whatsappDigitos, ...roomPayload } = roomForm;
    const formData = new FormData();
    formData.append('payload', JSON.stringify({
      ...roomPayload,
      codigoCompleto: roomForm.codigoCompleto.trim(),
      nombreAnfitrion: roomForm.nombreAnfitrion.trim(),
      nombreInvitado: roomForm.nombreInvitado.trim(),
      whatsappPareja: needsWhatsApp ? `+52${whatsappDigitos}` : '',
      horaInicio: roomForm.modoInicio === 'hora_concreta' ? roomForm.horaInicio : '',
      programadaPara,
      paginas: pages.map((page) => ({
        avanzarPor: page.avanzarPor,
        eventos: page.eventos.map(eventPayload)
      }))
    }));
    pages.forEach((page, pageIndex) => {
      page.eventos.forEach((event, eventIndex) => {
        if (event.tipo === 'foto' && event.foto) {
          formData.append(`foto-${pageIndex}-${eventIndex}`, event.foto, event.foto.name);
        }
      });
    });

    setSaving(true);
    try {
      const result = await api('/api/rooms', { method: 'POST', token, body: formData });
      setRoom(result.room);
      setView('success');
      setNotice('La sorpresa se guardó correctamente.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  const hostLink = room
    ? `${window.location.origin}/rooms/${encodeURIComponent(room.codigoCompleto)}/anfitrion`
    : '';
  const guestLink = room
    ? `${window.location.origin}/rooms/${encodeURIComponent(room.codigoCompleto)}/invitado`
    : '';

  async function copyHostLink() {
    setError('');
    setNotice('');
    try {
      await navigator.clipboard.writeText(hostLink);
      setNotice('Link del Anfitrión copiado.');
    } catch {
      setError('No se pudo copiar el link. Puedes copiarlo directamente desde el campo.');
    }
  }

  function downloadGuestQr() {
    setError('');
    setNotice('');
    if (!qrRef.current) {
      setError('El QR todavía no está disponible para descargar.');
      return;
    }

    try {
      const downloadLink = document.createElement('a');
      downloadLink.href = qrRef.current.toDataURL('image/png');
      downloadLink.download = `qr-${room.codigoCompleto}-invitado.png`;
      downloadLink.click();
      setNotice('QR del Invitado descargado.');
    } catch {
      setError('No se pudo descargar el QR.');
    }
  }

  const today = localDateString(new Date());

  return (
    <main className="shell">
      <header className="topbar"><Link to="/" className="brand">♡ Un detalle para ustedes</Link></header>
      <section className="panel">
        <p className="eyebrow">ADMINISTRACIÓN</p>
        <h1>Panel de administración</h1>
        {error && <p className={view === 'create' ? 'error admin-error-toast' : 'error'} role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {!token ? (
          <form onSubmit={login} className="form">
            <div className="password-field">
              <label htmlFor="admin-password">Clave de admin</label>
              <div className="password-control">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <button
                  className="password-toggle"
                  type="button"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? 'Ocultar' : 'Ver'}
                </button>
              </div>
            </div>
            <button type="submit">Entrar</button>
          </form>
        ) : (
          <>
            {view === 'dashboard' && (
              <div className="admin-options">
                <button type="button" className="admin-option" onClick={startCreate}>Crear Nueva Sorpresa</button>
                <button type="button" className="admin-option admin-option-secondary" onClick={loadRooms} disabled={loadingRooms}>Ver Mis Sorpresas</button>
              </div>
            )}

            {view === 'create' && (
              <form
                onSubmit={createRoom}
                onInvalid={(invalid) => {
                  invalid.preventDefault();
                  setError(invalid.target.validationMessage);
                }}
                className="form create-form"
              >
                <div className="section-heading">
                  <h2>Crear Nueva Sorpresa</h2>
                  <button type="button" className="text-button" onClick={backToDashboard}>Volver</button>
                </div>
                <label>Nombre del Room
                  <input
                    autoComplete="off"
                    maxLength={70}
                    pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*"
                    placeholder="Diana-8472"
                    value={roomForm.codigoCompleto}
                    onChange={(event) => setRoomForm({ ...roomForm, codigoCompleto: event.target.value })}
                    required
                  />
                </label>
                <label>Nombre del Anfitrión
                  <input value={roomForm.nombreAnfitrion} onChange={(event) => setRoomForm({ ...roomForm, nombreAnfitrion: event.target.value })} required />
                </label>
                <label>Nombre del Invitado
                  <input value={roomForm.nombreInvitado} onChange={(event) => setRoomForm({ ...roomForm, nombreInvitado: event.target.value })} required />
                </label>
                <fieldset className="palette-options">
                  <legend>Paleta de fondo del room</legend>
                  <div className="palette-option-list">
                    {roomPalettes.map((palette) => (
                      <label className={`palette-option${roomForm.paletaFondo === palette.value ? ' selected' : ''}`} key={palette.value}>
                        <input
                          type="radio"
                          name="paletaFondo"
                          value={palette.value}
                          checked={roomForm.paletaFondo === palette.value}
                          onChange={(event) => setRoomForm({ ...roomForm, paletaFondo: event.target.value })}
                        />
                        <span className="palette-swatches" aria-hidden="true">
                          {palette.colors.map((color) => <span key={color} style={{ backgroundColor: color }} />)}
                        </span>
                        <strong>{palette.label}</strong>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label>Fecha en la que va a comenzar la sorpresa
                  <input type="date" min={today} value={roomForm.fechaInicio} onChange={(event) => setRoomForm({ ...roomForm, fechaInicio: event.target.value })} required />
                </label>
                <fieldset className="start-options">
                  <legend>Hora de inicio</legend>
                  <label className="start-option">
                    <input
                      type="radio"
                      name="modoInicio"
                      value="hora_concreta"
                      checked={roomForm.modoInicio === 'hora_concreta'}
                      onChange={(event) => setRoomForm({ ...roomForm, modoInicio: event.target.value })}
                    />
                    <span><strong>Hora concreta</strong><small>El primer evento se libera automáticamente.</small></span>
                  </label>
                  <label className="start-option">
                    <input
                      type="radio"
                      name="modoInicio"
                      value="anfitrion"
                      checked={roomForm.modoInicio === 'anfitrion'}
                      onChange={(event) => setRoomForm({ ...roomForm, modoInicio: event.target.value })}
                    />
                    <span><strong>Cuando el Anfitrión lo mande</strong><small>El primer evento queda en espera hasta que lo mande desde su room.</small></span>
                  </label>
                </fieldset>
                {roomForm.modoInicio === 'hora_concreta' ? (
                  <label>Hora de inicio<input type="time" value={roomForm.horaInicio} onChange={(event) => setRoomForm({ ...roomForm, horaInicio: event.target.value })} required /></label>
                ) : (
                  <p className="form-hint">El Anfitrión podrá liberar el primer evento desde su link cuando esté listo.</p>
                )}
                <label>Mensaje de espera para el inicio (opcional)
                  <textarea value={roomForm.mensajeEspera} onChange={(event) => setRoomForm({ ...roomForm, mensajeEspera: event.target.value })} />
                  <small className="form-hint">Si lo dejas vacío, se mostrará “Tu sorpresa está en camino”.</small>
                </label>
                <section className="events-section" aria-labelledby="pages-heading">
                  <div className="section-heading">
                    <h3 id="pages-heading">Páginas</h3>
                  </div>
                  {pages.length > 0 ? (
                    <ol className="page-editor-list">
                      {pages.map((page, pageIndex) => (
                        <li className="page-editor" key={page.id}>
                          <div className="event-editor-heading">
                            <strong>Página {pageIndex + 1}</strong>
                            <button type="button" className="remove-event-button" onClick={() => setPages((current) => current.filter((_, index) => index !== pageIndex))}>Quitar página</button>
                          </div>
                          <label>¿Quién libera la siguiente página?
                            <select value={page.avanzarPor} onChange={(change) => updatePage(pageIndex, { avanzarPor: change.target.value })}>
                              <option value="invitado">El Invitado al completar todos los eventos</option>
                              <option value="anfitrion">El Anfitrión después de completar todos los eventos</option>
                            </select>
                          </label>
                          <section className="events-section page-events-section" aria-label={`Eventos de la Página ${pageIndex + 1}`}>
                            <div className="section-heading">
                              <h4>Eventos de esta página</h4>
                            </div>
                            {page.eventos.length > 0 ? (
                              <ol className="event-editor-list">
                                {page.eventos.map((event, eventIndex) => (
                                  <li className="event-editor" key={event.id}>
                                    <div className="event-editor-heading">
                                      <strong>Evento {eventIndex + 1}</strong>
                                      <div className="event-order-controls">
                                        <button type="button" className="icon-button" aria-label={`Subir Evento ${eventIndex + 1} de la Página ${pageIndex + 1}`} onClick={() => moveEvent(pageIndex, eventIndex, -1)} disabled={eventIndex === 0}>↑</button>
                                        <button type="button" className="icon-button" aria-label={`Bajar Evento ${eventIndex + 1} de la Página ${pageIndex + 1}`} onClick={() => moveEvent(pageIndex, eventIndex, 1)} disabled={eventIndex === page.eventos.length - 1}>↓</button>
                                        <button type="button" className="remove-event-button" onClick={() => updatePage(pageIndex, { eventos: page.eventos.filter((_, index) => index !== eventIndex) })}>Quitar</button>
                                      </div>
                                    </div>
                                    <label>Tipo de evento
                                      <select required value={event.tipo} onChange={(change) => changeEventType(pageIndex, eventIndex, change.target.value)}>
                                        <option value="" disabled>Elige un tipo</option>
                                        {Object.entries(eventTypeLabels).map(([type, label]) => <option value={type} key={type}>{label}</option>)}
                                      </select>
                                    </label>
                                    {event.tipo === 'mensaje' && (
                                      <label>Mensaje
                                        <textarea value={event.mensaje} onChange={(change) => updateEvent(pageIndex, eventIndex, { mensaje: change.target.value })} required />
                                      </label>
                                    )}
                                    {event.tipo === 'foto' && (
                                      <>
                                        <label className="drop-zone" onDragOver={(drop) => drop.preventDefault()} onDrop={(drop) => { drop.preventDefault(); selectEventPhoto(pageIndex, eventIndex, drop.dataTransfer.files[0]); }}>
                                          <span>{event.foto ? event.foto.name : 'Arrastra una foto aquí o haz clic para seleccionarla'}</span>
                                          <small>JPG, PNG o WebP · máximo 5 MB</small>
                                          <input className="drop-zone-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(change) => selectEventPhoto(pageIndex, eventIndex, change.target.files[0])} required={!event.foto} />
                                        </label>
                                        <label>Marco de la foto
                                          <select value={event.marco} onChange={(change) => updateEvent(pageIndex, eventIndex, { marco: change.target.value })}>
                                            {Object.entries(photoFrameLabels).map(([frame, label]) => (
                                              <option value={frame} key={frame}>{label}</option>
                                            ))}
                                          </select>
                                        </label>
                                        {event.marco === 'polaroid' && (
                                          <label>Texto en la parte inferior
                                            <input maxLength={120} value={event.textoMarco} onChange={(change) => updateEvent(pageIndex, eventIndex, { textoMarco: change.target.value })} placeholder="Un recuerdo especial" />
                                          </label>
                                        )}
                                        <label>Inclinación de la foto: {event.inclinacion}°
                                          <input type="range" min="-15" max="15" step="1" value={event.inclinacion} onChange={(change) => updateEvent(pageIndex, eventIndex, { inclinacion: Number(change.target.value) })} />
                                        </label>
                                        <PhotoFramePreview
                                          file={event.foto}
                                          frame={event.marco}
                                          caption={event.textoMarco}
                                          tilt={event.inclinacion}
                                        />
                                      </>
                                    )}
                                    {event.tipo === 'momento' && (
                                      <p className="form-hint">El Anfitrión puede guardar o editar el texto y la foto desde su vista en cualquier momento. El Invitado los verá al llegar a esta página.</p>
                                    )}
                                    {event.tipo === 'lugar' && (
                                      <>
                                        <label>Dirección<input value={event.direccion} onChange={(change) => updateEvent(pageIndex, eventIndex, { direccion: change.target.value })} required /></label>
                                        <label>Hora opcional<input type="time" value={event.hora} onChange={(change) => updateEvent(pageIndex, eventIndex, { hora: change.target.value })} /></label>
                                        <label>Al terminar este evento
                                          <select value={event.modoFinalizacion} onChange={(change) => updateEvent(pageIndex, eventIndex, { modoFinalizacion: change.target.value })}>
                                            <option value="solo_confirmacion">Mostrar solo botón de confirmación</option>
                                            <option value="foto_whatsapp">Mandar foto por WhatsApp</option>
                                          </select>
                                          <small className="form-hint">El Invitado abrirá WhatsApp sin cargar la foto en esta página; el Anfitrión finalizará el evento.</small>
                                        </label>
                                        {event.modoFinalizacion === 'foto_whatsapp' && (
                                          <label>Cómo enviar la foto de prueba
                                            <select
                                              value={event.modoEnvioWhatsApp || 'chat'}
                                              onChange={(change) => updateEvent(pageIndex, eventIndex, { modoEnvioWhatsApp: change.target.value })}
                                            >
                                              <option value="chat">Abrir el chat de WhatsApp y adjuntar la foto desde ahí</option>
                                              <option value="camara">Abrir la cámara del celular y compartir la foto</option>
                                            </select>
                                            <small className="form-hint">Con la cámara, el celular abrirá el menú para compartir; elige WhatsApp para enviar la foto.</small>
                                          </label>
                                        )}
                                      </>
                                    )}
                                    {event.tipo === 'pregunta' && (
                                      <>
                                        <label>Pregunta<input value={event.pregunta} onChange={(change) => updateEvent(pageIndex, eventIndex, { pregunta: change.target.value })} required /></label>
                                        <div className="answer-options">
                                          <span className="answer-options-title">Botones de respuesta</span>
                                          {event.opciones.map((option, optionIndex) => (
                                            <div className="answer-option-row" key={`${event.id}-${optionIndex}`}>
                                              <label className="visually-hidden" htmlFor={`answer-${event.id}-${optionIndex}`}>Respuesta {optionIndex + 1}</label>
                                              <input id={`answer-${event.id}-${optionIndex}`} value={option} onChange={(change) => updateEvent(pageIndex, eventIndex, { opciones: event.opciones.map((value, valueIndex) => valueIndex === optionIndex ? change.target.value : value) })} required />
                                              <button type="button" className="remove-event-button" onClick={() => updateEvent(pageIndex, eventIndex, { opciones: event.opciones.filter((_, index) => index !== optionIndex) })} disabled={event.opciones.length <= 2}>Quitar</button>
                                            </div>
                                          ))}
                                          <button type="button" className="text-button add-answer-button" onClick={() => updateEvent(pageIndex, eventIndex, { opciones: [...event.opciones, ''] })}>+ Agregar respuesta</button>
                                        </div>
                                        <label>Respuesta correcta
                                          <select value={event.respuestaCorrecta} onChange={(change) => updateEvent(pageIndex, eventIndex, { respuestaCorrecta: change.target.value })} required>
                                            <option value="" disabled>Elige la respuesta correcta</option>
                                            {event.opciones.filter(Boolean).map((option, optionIndex) => (
                                              <option value={option} key={`${event.id}-correct-${optionIndex}`}>{option}</option>
                                            ))}
                                          </select>
                                        </label>
                                        <label>Mensaje si responde correctamente (opcional)
                                          <textarea
                                            maxLength={250}
                                            value={event.mensajeRespuestaCorrecta}
                                            onChange={(change) => updateEvent(pageIndex, eventIndex, { mensajeRespuestaCorrecta: change.target.value })}
                                            placeholder="¡Muy bien! Respuesta correcta."
                                          />
                                        </label>
                                        <label>Mensaje si responde incorrectamente (opcional)
                                          <textarea
                                            maxLength={250}
                                            value={event.mensajeRespuestaIncorrecta}
                                            onChange={(change) => updateEvent(pageIndex, eventIndex, { mensajeRespuestaIncorrecta: change.target.value })}
                                            placeholder="Esa no es la respuesta, intenta de nuevo."
                                          />
                                        </label>
                                        <label className="checkbox question-dodge-option">
                                          <input
                                            type="checkbox"
                                            checked={event.esquivarRespuestaCorrecta}
                                            onChange={(change) => updateEvent(pageIndex, eventIndex, { esquivarRespuestaCorrecta: change.target.checked })}
                                          />
                                          <span>Hacer que la respuesta correcta esquive el clic</span>
                                        </label>
                                        {event.esquivarRespuestaCorrecta && (
                                          <label>Veces que esquivará el clic
                                            <input
                                              type="number"
                                              min="1"
                                              max="20"
                                              step="1"
                                              value={event.vecesEsquiva}
                                              onChange={(change) => updateEvent(pageIndex, eventIndex, { vecesEsquiva: change.target.value })}
                                              required
                                            />
                                            <small className="form-hint">Elige de 1 a 20 veces; después se podrá seleccionar normalmente.</small>
                                          </label>
                                        )}
                                      </>
                                    )}
                                    {event.tipo === 'timer' && (
                                      <>
                                        <label className="checkbox">
                                          <input
                                            type="checkbox"
                                            checked={event.timerConfigurarAnfitrion}
                                            onChange={(change) => updateEvent(pageIndex, eventIndex, { timerConfigurarAnfitrion: change.target.checked })}
                                          />
                                          <span>El Anfitrión configurará este timer desde su página</span>
                                        </label>
                                        {event.timerConfigurarAnfitrion ? (
                                          <small className="form-hint">El Invitado no podrá avanzar a este timer hasta que el Anfitrión lo configure.</small>
                                        ) : (
                                          <>
                                            <label>Tipo de cuenta regresiva
                                              <select value={event.timerModo} onChange={(change) => updateEvent(pageIndex, eventIndex, { timerModo: change.target.value })}>
                                                <option value="hora_llegada">Contar hasta la hora de llegada</option>
                                                <option value="duracion">Contar el tiempo que falta por pasar</option>
                                              </select>
                                            </label>
                                            {event.timerModo === 'hora_llegada' ? (
                                              <label>Fecha y hora de llegada
                                                <input type="datetime-local" value={event.fechaObjetivo} onChange={(change) => updateEvent(pageIndex, eventIndex, { fechaObjetivo: change.target.value })} required />
                                              </label>
                                            ) : (
                                              <label>Tiempo restante (minutos)
                                                <input type="number" min="1" step="1" value={event.duracionMinutos} onChange={(change) => updateEvent(pageIndex, eventIndex, { duracionMinutos: change.target.value })} required />
                                              </label>
                                            )}
                                          </>
                                        )}
                                      </>
                                    )}
                                  </li>
                                ))}
                              </ol>
                            ) : (
                              <p className="form-hint">Agrega al menos un evento en esta página.</p>
                            )}
                            <button type="button" className="add-event-button" onClick={() => updatePage(pageIndex, { eventos: [...page.eventos, createEventDraft()] })}>+ Agregar Evento</button>
                          </section>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="form-hint">Todavía no hay páginas agregadas.</p>
                  )}
                  <button type="button" className="add-event-button" onClick={() => setPages((current) => [...current, createPageDraft()])}>+ Agregar Página</button>
                </section>
                {pages.some((page) => page.eventos.some((event) => event.tipo === 'lugar' && event.modoFinalizacion === 'foto_whatsapp')) && (
                  <label>WhatsApp de la pareja (México)
                    <span className="phone-input">
                      <span aria-hidden="true">+52</span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        maxLength={10}
                        pattern="[0-9]{10}"
                        placeholder="5512345678"
                        value={roomForm.whatsappDigitos}
                        onChange={(change) => setRoomForm({ ...roomForm, whatsappDigitos: change.target.value.replace(/\D/g, '').slice(0, 10) })}
                        required
                      />
                    </span>
                    <small className="form-hint">Escribe solo los 10 dígitos; agregaremos +52 al compartir.</small>
                  </label>
                )}
                <button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar sorpresa'}</button>
              </form>
            )}

            {view === 'list' && (
              <section className="form surprise-list-section">
                <div className="section-heading">
                  <h2>Mis Sorpresas</h2>
                  <button type="button" className="text-button" onClick={backToDashboard}>Volver</button>
                </div>
                {loadingRooms ? <p>Cargando sorpresas…</p> : rooms.length === 0 ? (
                  <p>Aún no hay sorpresas guardadas.</p>
                ) : (
                  <ul className="surprise-list">
                    {rooms.map((item) => {
                      const pageCount = item.paginas?.length || 0;
                      const eventCount = pageCount
                        ? item.paginas.reduce((count, page) => count + (page.eventos?.length || 0), 0)
                        : item.eventos?.length || 0;
                      return (
                        <li className="surprise-item" key={item._id}>
                          <div>
                            <h3>{item.codigoCompleto || 'Sorpresa anterior'}</h3>
                            <span className={`room-status${item.sorpresaTerminada ? ' room-status-complete' : ''}`}>
                              {item.sorpresaTerminada ? 'Sorpresa terminada' : 'Sorpresa en curso'}
                            </span>
                            <p>Anfitrión: {item.nombreAnfitrion || 'Sin configurar'} · Invitado: {item.nombreInvitado || 'Sin configurar'}</p>
                            <p>Inicio: {formatStartDate(item.fechaInicio)}{item.modoInicio === 'hora_concreta' ? ` · ${formatStartTime(item.horaInicio)}` : item.modoInicio === 'anfitrion' ? ' · Cuando lo mande el Anfitrión' : ''}</p>
                            <p>{pageCount ? `${pageCount} ${pageCount === 1 ? 'página' : 'páginas'} · ` : ''}{eventCount} {eventCount === 1 ? 'evento' : 'eventos'}</p>
                          </div>
                          {item.codigoCompleto && (
                            <div className="surprise-links">
                              <Link to={`/rooms/${encodeURIComponent(item.codigoCompleto)}/anfitrion`}>Link del Anfitrión</Link>
                              <Link to={`/rooms/${encodeURIComponent(item.codigoCompleto)}/invitado`}>Link del Invitado</Link>
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => setPendingRoomAction({ roomId: item._id, action: 'restart' })}
                                disabled={Boolean(restartingRoomId || deletingRoomId)}
                              >
                                {restartingRoomId === item._id ? 'Reiniciando…' : 'Reiniciar sorpresa'}
                              </button>
                              <button
                                type="button"
                                className="remove-event-button"
                                onClick={() => setPendingRoomAction({ roomId: item._id, action: 'delete' })}
                                disabled={Boolean(restartingRoomId || deletingRoomId)}
                              >
                                Eliminar sorpresa
                              </button>
                            </div>
                          )}
                          {pendingRoomAction?.roomId === item._id && (
                            <div className="room-action-confirmation" role="group" aria-label="Confirmar acción para la sorpresa">
                              <p>
                                {pendingRoomAction.action === 'delete'
                                  ? `¿Eliminar "${item.codigoCompleto}" permanentemente? Esta acción no se puede deshacer.`
                                  : `¿Reiniciar "${item.codigoCompleto}"? Se borrará el progreso y las respuestas actuales.`}
                              </p>
                              <div>
                                <button
                                  type="button"
                                  className={pendingRoomAction.action === 'delete' ? 'room-delete-confirm' : ''}
                                  onClick={() => (pendingRoomAction.action === 'delete' ? deleteRoom(item) : restartRoom(item))}
                                  disabled={Boolean(restartingRoomId || deletingRoomId)}
                                >
                                  {restartingRoomId === item._id
                                    ? 'Reiniciando…'
                                    : deletingRoomId === item._id
                                      ? 'Eliminando…'
                                      : pendingRoomAction.action === 'delete' ? 'Sí, eliminar' : 'Sí, reiniciar'}
                                </button>
                                <button
                                  type="button"
                                  className="admin-option-secondary"
                                  onClick={() => setPendingRoomAction(null)}
                                  disabled={Boolean(restartingRoomId || deletingRoomId)}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {view === 'success' && room && (
              <section className="form step-section success-section">
                <div>
                  <p className="eyebrow">SORPRESA GUARDADA</p>
                  <h2>{room.codigoCompleto}</h2>
                  <p>Comparte el link del Anfitrión y el QR con el Invitado.</p>
                  {room.paginas?.some((page) => page.eventos?.some((event) => event.tipo === 'momento')) && (
                    <p className="form-hint">Puedes preparar o editar los eventos «En el momento» desde la vista del Anfitrión cuando quieras.</p>
                  )}
                </div>
                <div className="share-grid">
                  <div className="share-details">
                    <h3>Link del Anfitrión</h3>
                    <label>Acceso para {room.nombreAnfitrion}
                      <input readOnly value={hostLink} onFocus={(event) => event.target.select()} />
                    </label>
                    <button type="button" onClick={copyHostLink}>Copiar link del Anfitrión</button>
                    <Link to={`/rooms/${encodeURIComponent(room.codigoCompleto)}/anfitrion`}>Abrir vista del Anfitrión y editar eventos</Link>
                  </div>
                  <div className="qr-card">
                    <h3>QR del Invitado</h3>
                    <div className="qr-image">
                      <QRCodeCanvas ref={qrRef} value={guestLink} size={200} includeMargin title="QR para entrar como Invitado" />
                    </div>
                    <button type="button" onClick={downloadGuestQr}>Descargar QR del Invitado</button>
                    <a href={guestLink} target="_blank" rel="noreferrer">Abrir link del Invitado</a>
                  </div>
                </div>
                <button type="button" className="admin-option-secondary" onClick={backToDashboard}>Volver al panel</button>
              </section>
            )}
          </>
        )}
      </section>
    </main>
  );
}

export default AdminPage;

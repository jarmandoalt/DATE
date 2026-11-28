import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, assetUrl } from '../api.js';
import { EventContent } from '../components/RoomContent.jsx';
import { TimerCountdown } from '../components/TimerCountdown.jsx';
import { useRoom } from '../hooks/useRoom.js';
import { eventTypeLabels, formatStartDate, formatStartTime } from '../utils/room.js';

const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maximumImageSize = 5 * 1024 * 1024;

export default function AnfitrionPage() {
  const { codigoCompleto } = useParams();
  const { room, setRoom, error, setError } = useRoom(codigoCompleto, 'anfitrion');
  const [sending, setSending] = useState(false);
  const [momentDrafts, setMomentDrafts] = useState({});
  const [timerDrafts, setTimerDrafts] = useState({});
  const pages = room?.paginas || [];

  function questionAnsweredCorrectly(event) {
    if (event.tipo !== 'pregunta') return true;
    if (!event.respuestaInvitado) return false;
    if (!event.respuestaCorrecta) return true;
    return event.respuestaInvitado.trim().toLocaleLowerCase('es')
      === event.respuestaCorrecta.trim().toLocaleLowerCase('es');
  }

  async function sendFirstMessage() {
    setError('');
    setSending(true);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/mandar-primer-mensaje`, { method: 'POST' });
      setRoom(result.room);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  async function releaseNextPage(page) {
    setError('');
    setSending(true);
    try {
      const endpoint = `/api/rooms/${encodeURIComponent(codigoCompleto)}/paginas/${page._id}/liberar-siguiente`;
      const result = await api(endpoint, { method: 'POST' });
      setRoom(result.room);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  async function releaseNextLegacyEvent(eventId) {
    setError('');
    setSending(true);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/eventos/${eventId}/liberar-siguiente`, { method: 'POST' });
      setRoom(result.room);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  async function completePlaceEvent(eventId) {
    setError('');
    setSending(true);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/eventos/${eventId}/completar-anfitrion`, { method: 'POST' });
      setRoom(result.room);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  function updateMomentDraft(eventId, updates) {
    setMomentDrafts((current) => ({
      ...current,
      [eventId]: { ...current[eventId], ...updates }
    }));
  }

  function updateTimerDraft(eventId, updates) {
    setTimerDrafts((current) => ({
      ...current,
      [eventId]: { ...current[eventId], ...updates }
    }));
  }

  async function configureTimer(eventId) {
    const draft = timerDrafts[eventId] || {};
    const timerModo = draft.timerModo || 'hora_llegada';
    let payload;

    if (timerModo === 'duracion') {
      const duracionMinutos = Number(draft.duracionMinutos);
      if (!Number.isSafeInteger(duracionMinutos) || duracionMinutos < 1) {
        setError('Configura una duración entera de minutos mayor que cero.');
        return;
      }
      payload = { timerModo, duracionMinutos };
    } else {
      const fechaObjetivo = new Date(draft.fechaObjetivo);
      if (!Number.isFinite(fechaObjetivo.getTime()) || fechaObjetivo.getTime() <= Date.now()) {
        setError('Configura una fecha y hora futuras para el timer.');
        return;
      }
      payload = { timerModo, fechaObjetivo: fechaObjetivo.toISOString() };
    }

    setError('');
    setSending(true);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/eventos/${eventId}/configurar-timer`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setRoom(result.room);
      setTimerDrafts((current) => {
        const next = { ...current };
        delete next[eventId];
        return next;
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  function selectMomentPhoto(eventId, file) {
    if (!file) return;
    if (!acceptedImageTypes.includes(file.type)) {
      setError('Elige una imagen JPG, PNG o WebP.');
      return;
    }
    if (file.size > maximumImageSize) {
      setError('La foto puede pesar hasta 5 MB.');
      return;
    }
    setError('');
    updateMomentDraft(eventId, { foto: file });
  }

  async function publishMoment(eventId) {
    const draft = momentDrafts[eventId] || {};
    const event = pages.flatMap((page) => page.eventos).find((item) => item._id === eventId);
    if (!draft.mensaje?.trim() || (!draft.foto && !event?.fotoMomento)) {
      setError('Escribe el texto y selecciona una foto para guardar el evento.');
      return;
    }

    setError('');
    setSending(true);
    try {
      const formData = new FormData();
      formData.append('mensajeMomento', draft.mensaje.trim());
      if (draft.foto) formData.append('foto', draft.foto, draft.foto.name);
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/eventos/${eventId}/publicar-momento`, {
        method: 'POST',
        body: formData
      });
      setRoom(result.room);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  if (error && !room) {
    return <main className="room-page"><p className="room-error error" role="alert">{error}</p></main>;
  }
  if (!room) return <main className="room-page" aria-label="Cargando room" />;

  const firstPage = pages[0];
  const firstPagePending = firstPage?.eventos.every((event) => event.estado === 'pendiente');
  const firstPageEventsToCheck = firstPage?.legacy ? firstPage.eventos.slice(0, 1) : firstPage?.eventos;
  const firstPageHasUnconfiguredTimer = firstPageEventsToCheck?.some((event) => (
    event.tipo === 'timer' && event.estado === 'pendiente' && event.timerConfigurarAnfitrion
  ));
  return (
    <main className="room-page host-room-page">
      <section className="host-control host-page-control">
        <p className="eyebrow">VISTA DEL ANFITRIÓN</p>
        <h1>{room.codigoCompleto}</h1>
        <p>Anfitrión: {room.nombreAnfitrion}</p>
        {room.modoInicio === 'hora_concreta' ? (
          <p>Inicio programado: {formatStartDate(room.fechaInicio)} · {formatStartTime(room.horaInicio)}</p>
        ) : room.modoInicio === 'anfitrion' && firstPagePending ? (
          <>
            <button type="button" onClick={sendFirstMessage} disabled={sending || firstPageHasUnconfiguredTimer}>
              {sending ? 'Mandando…' : 'Mandar primer mensaje ahora'}
            </button>
            {firstPageHasUnconfiguredTimer && (
              <p className="form-hint" role="status">Configura el timer pendiente antes de iniciar la sorpresa.</p>
            )}
          </>
        ) : null}
        <h2>Páginas y eventos</h2>
        {pages.length ? (
          <ol className="host-page-list">
            {pages.map((page, pageIndex) => {
              const nextPage = pages[pageIndex + 1];
              const pageComplete = page.eventos.length > 0 && page.eventos.every((event) => (
                event.estado === 'completado'
                && questionAnsweredCorrectly(event)
                && (event.tipo !== 'momento' || Boolean(event.momentoPublicadoEn))
              ));
              const nextPagePending = nextPage?.eventos.some((event) => event.estado === 'pendiente');
              const nextPageHasUnconfiguredTimer = nextPage?.eventos.some((event) => (
                event.tipo === 'timer' && event.estado === 'pendiente' && event.timerConfigurarAnfitrion
              ));
              const canReleasePage = !page.legacy
                && pageComplete
                && page.avanzarPor === 'anfitrion'
                && nextPagePending
                && !nextPageHasUnconfiguredTimer;

              return (
                <li className="host-page-item" key={page._id || `pagina-${pageIndex}`}>
                  <div className="host-page-heading">
                    <h3>Página {page.orden || pageIndex + 1}</h3>
                    <span>{page.avanzarPor === 'anfitrion' ? 'Avanza el Anfitrión' : 'Avanza el Invitado'}</span>
                  </div>
                  <ol className="host-event-list">
                    {page.eventos.map((event) => (
                      <li key={event._id}>
                        <div>
                          <strong>{eventTypeLabels[event.tipo]} · {event.estado}</strong>
                          {event.tipo === 'lugar' && <p>Dirección: {event.direccion}</p>}
                          {event.tipo === 'lugar' && event.hora && <p>Hora: {formatStartTime(event.hora)}</p>}
                          {event.tipo === 'pregunta' && <p>Pregunta: {event.pregunta}</p>}
                          {event.tipo === 'pregunta' && event.respuestaInvitado && (
                            <p className={questionAnsweredCorrectly(event) ? 'notice' : 'error'}>
                              {questionAnsweredCorrectly(event) ? 'Respuesta correcta' : 'Respuesta incorrecta'} del Invitado: {event.respuestaInvitado}
                            </p>
                          )}
                          {event.tipo === 'timer' && (
                            <>
                              <p>{event.timerConfigurarAnfitrion
                                ? 'Pendiente de configuración del Anfitrión'
                                : event.timerModo === 'duracion'
                                  ? `Duración: ${event.duracionMinutos} minutos`
                                  : `Llegada: ${event.fechaObjetivo
                                    ? new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(event.fechaObjetivo))
                                    : 'Sin configurar'}`}
                              </p>
                              {!event.timerConfigurarAnfitrion && (
                                event.timerModo === 'hora_llegada' || event.liberadoEn ? (
                                  <div className="host-timer-countdown">
                                    <p className="eyebrow">TIEMPO RESTANTE</p>
                                    <TimerCountdown event={event} />
                                  </div>
                                ) : event.estado === 'pendiente' ? (
                                  <p className="form-hint">La cuenta regresiva empezará cuando se libere este timer.</p>
                                ) : null
                              )}
                              {event.estado === 'pendiente' && event.timerConfigurarAnfitrion && (
                                <form
                                  className="host-timer-form"
                                  onSubmit={(submit) => {
                                    submit.preventDefault();
                                    configureTimer(event._id);
                                  }}
                                >
                                  <p className="form-hint">Configura este timer antes de que pueda liberarse al Invitado.</p>
                                  <label>Tipo de cuenta regresiva
                                    <select
                                      value={timerDrafts[event._id]?.timerModo || 'hora_llegada'}
                                      onChange={(change) => updateTimerDraft(event._id, { timerModo: change.target.value })}
                                    >
                                      <option value="hora_llegada">Contar hasta la hora de llegada</option>
                                      <option value="duracion">Contar una duración desde que se libere</option>
                                    </select>
                                  </label>
                                  {(timerDrafts[event._id]?.timerModo || 'hora_llegada') === 'hora_llegada' ? (
                                    <label>Fecha y hora de llegada
                                      <input
                                        type="datetime-local"
                                        value={timerDrafts[event._id]?.fechaObjetivo || ''}
                                        onChange={(change) => updateTimerDraft(event._id, { fechaObjetivo: change.target.value })}
                                        required
                                      />
                                    </label>
                                  ) : (
                                    <label>Duración (minutos)
                                      <input
                                        type="number"
                                        min="1"
                                        step="1"
                                        value={timerDrafts[event._id]?.duracionMinutos || ''}
                                        onChange={(change) => updateTimerDraft(event._id, { duracionMinutos: change.target.value })}
                                        required
                                      />
                                    </label>
                                  )}
                                  <button type="submit" disabled={sending}>
                                    {sending ? 'Guardando…' : 'Guardar configuración del timer'}
                                  </button>
                                </form>
                              )}
                            </>
                          )}
                          {event.tipo === 'momento' && event.momentoPublicadoEn && (
                            <div className="host-moment-preview">
                              <p>{event.mensajeMomento}</p>
                              <img src={assetUrl(event.fotoMomento)} alt="Foto publicada para el Invitado" />
                              <p className="notice">Contenido guardado. Este evento solo se puede guardar una vez.</p>
                            </div>
                          )}
                          {event.tipo === 'momento' && !event.momentoPublicadoEn && (
                            <form
                              className="host-moment-form"
                              onSubmit={(submit) => {
                                submit.preventDefault();
                                publishMoment(event._id);
                              }}
                            >
                              {!event.momentoPublicadoEn && event.estado === 'pendiente' && (
                                <p className="form-hint">Puedes preparar este contenido desde ahora; el Invitado lo verá cuando llegue a esta página.</p>
                              )}
                              <label>Texto para el Invitado
                                <textarea
                                  value={momentDrafts[event._id]?.mensaje ?? event.mensajeMomento ?? ''}
                                  onChange={(change) => updateMomentDraft(event._id, { mensaje: change.target.value })}
                                  required
                                />
                              </label>
                              <label>Foto para el Invitado
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(change) => selectMomentPhoto(event._id, change.target.files[0])}
                                  required={!event.fotoMomento}
                                />
                                <small className="form-hint">
                                  {momentDrafts[event._id]?.foto?.name || (event.fotoMomento ? 'Elige otra imagen para reemplazar la actual · JPG, PNG o WebP · máximo 5 MB' : 'JPG, PNG o WebP · máximo 5 MB')}
                                </small>
                              </label>
                              <button type="submit" disabled={sending}>
                                {sending ? 'Guardando…' : 'Guardar contenido'}
                              </button>
                            </form>
                          )}
                          {event.tipo === 'lugar' && event.evidencia && <a href={assetUrl(event.evidencia)} target="_blank" rel="noreferrer">Ver foto de evidencia</a>}
                          <EventContent blocks={event.contenido} />
                          {event.tipo === 'lugar'
                            && event.estado === 'liberado'
                            && (event.modoFinalizacion === 'foto_whatsapp' || (page.legacy ? event.avanzarPor === 'anfitrion' : page.avanzarPor === 'anfitrion'))
                            && (
                              <button type="button" onClick={() => completePlaceEvent(event._id)} disabled={sending}>
                                {sending ? 'Finalizando…' : 'Finalizar evento de ubicación'}
                              </button>
                            )}
                          {page.legacy && event.estado === 'completado' && event.avanzarPor === 'anfitrion' && page.eventos.some((next) => next.orden === event.orden + 1 && next.estado === 'pendiente') && (
                            <button type="button" onClick={() => releaseNextLegacyEvent(event._id)} disabled={sending}>
                              {sending ? 'Liberando…' : 'Liberar siguiente evento'}
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                  {canReleasePage && (
                    <button type="button" onClick={() => releaseNextPage(page)} disabled={sending}>
                      {sending ? 'Liberando…' : 'Liberar siguiente página'}
                    </button>
                  )}
                  {pageComplete && nextPagePending && nextPageHasUnconfiguredTimer && (
                    <p className="form-hint" role="status">Configura el timer de la siguiente página antes de liberarla.</p>
                  )}
                  {pageComplete && !nextPagePending && <p className="notice">Todos los eventos de esta página están completados.</p>}
                </li>
              );
            })}
          </ol>
        ) : (
          <p>Aún no hay páginas.</p>
        )}
        {error && <p className="room-error error" role="alert">{error}</p>}
      </section>
    </main>
  );
}

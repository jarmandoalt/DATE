import React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { api, assetUrl } from '../api.js';
import GuestPushNotifications from '../components/GuestPushNotifications.jsx';
import InstallPwaButton from '../components/InstallPwaButton.jsx';
import { PhotoFrame } from '../components/PhotoFrame.jsx';
import { TimerCountdown, timerCompletionKey } from '../components/TimerCountdown.jsx';
import { useRoom } from '../hooks/useRoom.js';
import { formatStartTime } from '../utils/room.js';

function messageSizeClass(message) {
  const length = Array.from((message || '').trim()).length;
  if (length <= 20) return 'event-message-very-short';
  if (length <= 50) return 'event-message-short';
  return '';
}

function roomPaletteClass(palette) {
  const allowedPalettes = ['rosa', 'lavanda', 'atardecer', 'cielo', 'menta', 'gris', 'grafito', 'negro'];
  return `room-palette-${allowedPalettes.includes(palette) ? palette : 'rosa'}`;
}

function randomDodgePosition(width, height) {
  const horizontalSpace = Math.max(0, window.innerWidth - width - 24);
  const verticalSpace = Math.max(0, window.innerHeight - height - 24);
  return {
    left: 12 + Math.random() * horizontalSpace,
    top: 12 + Math.random() * verticalSpace,
    width,
    height
  };
}

export default function InvitadoPage() {
  const { codigoCompleto } = useParams();
  const { room, setRoom } = useRoom(codigoCompleto, 'invitado');
  const [sending, setSending] = useState(false);
  const [finishedTimers, setFinishedTimers] = useState({});
  const [dodgePositions, setDodgePositions] = useState({});
  const [answerFeedback, setAnswerFeedback] = useState('');
  const cameraInputRef = useRef(null);
  const markTimerComplete = useCallback((key) => {
    setFinishedTimers((current) => current[key] ? current : { ...current, [key]: true });
  }, []);

  async function shareCameraPhoto(change) {
    const file = change.target.files?.[0];
    change.target.value = '';
    if (!file) return;

    if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
      console.error('Este navegador no puede compartir la foto directamente desde la cámara.');
      return;
    }

    try {
      await navigator.share({
        files: [file],
        title: 'Foto de prueba',
        text: 'Hola, te mando la foto de prueba.'
      });
    } catch (shareError) {
      if (shareError.name !== 'AbortError') {
        console.error('No se pudo compartir la foto desde la cámara.', shareError);
      }
    }
  }

  useEffect(() => {
    if (room?.paginaActual) setAnswerFeedback('');
  }, [room?.paginaActual?._id]);

  async function advancePage(pageId) {
    setSending(true);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/paginas/${encodeURIComponent(pageId)}/siguiente`, { method: 'POST' });
      setRoom(result.room);
    } catch (requestError) {
      console.error('No se pudo avanzar la página del Invitado.', requestError);
    } finally {
      setSending(false);
    }
  }

  async function answerQuestion(eventId, answer, optionIndex, startPosition) {
    setAnswerFeedback('');
    setSending(true);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/eventos/${eventId}/responder`, {
        method: 'POST',
        body: JSON.stringify({ respuesta: answer })
      });
      setRoom(result.room);
      if (result.esquivado) {
        const destination = randomDodgePosition(startPosition.width, startPosition.height);
        setDodgePositions((current) => ({
          ...current,
          [eventId]: { ...startPosition, optionIndex }
        }));
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            setDodgePositions((current) => ({
              ...current,
              [eventId]: { ...current[eventId], ...destination }
            }));
          });
        });
      } else {
        if (result.respuestaCorrecta && !result.room.paginaActual) {
          setAnswerFeedback(result.mensajeRespuestaCorrecta?.trim() || '¡Respuesta correcta!');
        }
      }
    } catch (requestError) {
      console.error('No se pudo registrar la respuesta del Invitado.', requestError);
    } finally {
      setSending(false);
    }
  }

  async function completePlaceEvent(eventId) {
    setSending(true);
    try {
      const result = await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/eventos/${eventId}/completar`, {
        method: 'POST'
      });
      setRoom(result.room);
    } catch (requestError) {
      console.error('No se pudo confirmar el evento de lugar del Invitado.', requestError);
    } finally {
      setSending(false);
    }
  }

  if (!room) return <main className="room-page" aria-label="Cargando room" />;

  const events = room.paginaActual?.eventos || [];
  const paletteClass = roomPaletteClass(room.paletaFondo);
  const pageTransitionKey = `${room.paginaActual?._id || room.paginaActual?.orden || 'sin-pagina'}:${events.map((event) => event._id).join(':')}`;
  const canAdvancePage = events.length > 0 && events.every((event) => (
    event.estado === 'completado'
    || (
      event.estado === 'liberado'
      && event.tipo !== 'lugar'
      && event.tipo !== 'pregunta'
      && (event.tipo !== 'timer' || finishedTimers[timerCompletionKey(event)])
      && (event.tipo !== 'momento' || Boolean(event.momentoPublicadoEn))
    )
  ));
  const hostFinishesLocation = (event) => (
    event.tipo === 'lugar'
    && (
      event.modoFinalizacion === 'foto_whatsapp'
      || (
        room.paginaActual?.legacy
          ? event.avanzarPor === 'anfitrion'
          : room.paginaActual?.avanzarPor === 'anfitrion'
      )
    )
  );
  const hostHasPendingLocation = events.some((event) => (
    event.estado !== 'completado' && hostFinishesLocation(event)
  ));
  const whatsappEvents = events.filter((event) => (
    event.tipo === 'lugar'
    && event.estado !== 'completado'
    && event.modoFinalizacion === 'foto_whatsapp'
  ));
  const timerPending = events.some((event) => (
    event.tipo === 'timer'
    && event.estado !== 'completado'
    && !finishedTimers[timerCompletionKey(event)]
  ));
  const momentPending = events.some((event) => (
    event.tipo === 'momento'
    && event.estado !== 'completado'
    && !event.momentoPublicadoEn
  ));
  if (!events.length) {
    return (
      <main className={`room-page guest-room-page ${paletteClass}${room.esperandoInicio ? ' guest-install-screen' : ''}`}>
        <section className="guest-card">
          {room.esperandoInicio ? (
            <>
              <p className="guest-waiting-greeting">Hola, {room.nombreInvitado}</p>
              <h1>{room.mensajeEspera?.trim() || 'Tu sorpresa está en camino'}</h1>
            </>
          ) : room.completado ? (
            <>
              <p className="eyebrow">EXPERIENCIA COMPLETADA</p>
              <h1>Gracias por compartirla</h1>
            </>
          ) : room.esperandoAnfitrion ? (
            <>
              <p className="eyebrow">CONTINUACIÓN EN ESPERA</p>
              <h1>Tu sorpresa continúa pronto</h1>
              <p>El Anfitrión liberará la continuación cuando esté listo.</p>
            </>
          ) : (
            <p>Aún no hay eventos para mostrar.</p>
          )}
          {answerFeedback && <p className="notice" role="status">{answerFeedback}</p>}
          <GuestPushNotifications
            codigoCompleto={codigoCompleto}
            beforeStart={room.esperandoInicio}
          />
          {room.esperandoInicio && <InstallPwaButton codigoCompleto={codigoCompleto} />}
        </section>
      </main>
    );
  }

  return (
    <main className={`room-page guest-room-page event-landing-page ${paletteClass}`}>
      <article key={pageTransitionKey} className="guest-card event-landing-card event-landing-card-page">
        <div className="guest-page-events">
          {events.map((event) => {
            const completed = event.estado === 'completado';
            const hostCompletesPlace = hostFinishesLocation(event);

            return (
              <section key={event._id} className={`event-card event-landing-card-${event.tipo}`} aria-label="Evento de la sorpresa">
                {event.tipo === 'mensaje' && (
                  <p className={`event-message event-message-landing ${messageSizeClass(event.mensaje)}`}>{event.mensaje}</p>
                )}
                {event.tipo === 'foto' && (
                  <div className="event-landing-content event-landing-photo">
                    <PhotoFrame
                      src={assetUrl(event.foto)}
                      frame={event.marco}
                      caption={event.textoMarco}
                      tilt={event.inclinacion}
                      alt="Foto de la sorpresa"
                    />
                  </div>
                )}
                {event.tipo === 'momento' && (
                  <div className="event-landing-content event-landing-momento">
                    {event.momentoPublicadoEn ? (
                      <div className="event-moment-image">
                        <img className="event-photo" src={assetUrl(event.fotoMomento)} alt="Foto del momento" />
                        <p className={`event-message event-message-landing event-moment-caption ${messageSizeClass(event.mensajeMomento)}`}>
                          {event.mensajeMomento}
                        </p>
                      </div>
                    ) : (
                      <div className="typing-indicator" role="status" aria-label="Esperando al Anfitrión">
                        <span />
                        <span />
                        <span />
                      </div>
                    )}
                  </div>
                )}
                {event.tipo === 'lugar' && (
                  <div className="event-landing-content event-landing-place">
                    {event.hora && <p className="event-place-time">Hora: {formatStartTime(event.hora)}</p>}
                    <a className="button-link" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.direccion)}`} target="_blank" rel="noreferrer">Ver en Maps</a>
                  </div>
                )}
                {event.tipo === 'pregunta' && (
                  <div className="event-landing-content event-landing-question">
                    <h2>{event.pregunta}</h2>
                  </div>
                )}
                {event.tipo === 'timer' && (
                  <div className="event-landing-content event-landing-timer">
                    <p className="eyebrow">TIEMPO RESTANTE</p>
                    <TimerCountdown event={event} onComplete={markTimerComplete} />
                  </div>
                )}
                {completed ? (
                  event.tipo === 'pregunta'
                    ? <p className="notice" role="status">{event.mensajeRespuestaCorrecta?.trim() || `Respuesta correcta: ${event.respuestaInvitado}`}</p>
                    : !['mensaje', 'foto', 'timer'].includes(event.tipo) && <p className="notice" role="status">Evento completado</p>
                ) : event.tipo === 'lugar' ? (
                  event.modoFinalizacion === 'foto_whatsapp' ? (
                    null
                  ) : !hostCompletesPlace ? (
                    <button type="button" onClick={() => completePlaceEvent(event._id)} disabled={sending}>{sending ? 'Confirmando…' : 'Confirmar que ya quedó / Ya llegué'}</button>
                  ) : null
                ) : event.tipo === 'pregunta' ? (
                  <>
                    <div className="guest-answer-options">
                    {event.opciones.map((option, optionIndex) => {
                      const dodgePosition = dodgePositions[event._id];
                      const isDodgingOption = dodgePosition?.optionIndex === optionIndex;
                      const button = (
                        <button
                          type="button"
                          className={isDodgingOption ? 'guest-answer-dodging' : undefined}
                          style={isDodgingOption ? { left: dodgePosition.left, top: dodgePosition.top } : undefined}
                          key={`${event._id}-${optionIndex}`}
                          onClick={(click) => {
                            const bounds = click.currentTarget.getBoundingClientRect();
                            answerQuestion(event._id, option, optionIndex, {
                              left: bounds.left,
                              top: bounds.top,
                              width: bounds.width,
                              height: bounds.height
                            });
                          }}
                          disabled={sending}
                        >
                          {option}
                        </button>
                      );
                      return isDodgingOption
                        ? createPortal(button, document.body, `${event._id}-dodging-${optionIndex}`)
                        : button;
                    })}
                    </div>
                  </>
                ) : (
                  null
                )}
              </section>
            );
          })}
        </div>
        <GuestPushNotifications codigoCompleto={codigoCompleto} />
        {whatsappEvents.length > 0 ? (
          <div className="guest-page-footer">
            <input
              ref={cameraInputRef}
              className="visually-hidden"
              type="file"
              accept="image/*"
              capture="environment"
              tabIndex={-1}
              aria-hidden="true"
              onChange={shareCameraPhoto}
            />
            {whatsappEvents.map((event) => {
              const whatsappPhone = room.whatsappPareja?.replace(/\D/g, '');
              const whatsappLink = whatsappPhone
                ? `https://wa.me/${whatsappPhone}?text=${encodeURIComponent('Hola, te mando la foto de prueba.')}`
                : '';

              return whatsappLink
                ? event.modoEnvioWhatsApp === 'camara'
                  ? <button
                      key={event._id}
                      type="button"
                      className="button-link guest-page-next whatsapp-proof-button"
                      onClick={() => cameraInputRef.current?.click()}
                    >
                      Mandar prueba por WhatsApp
                    </button>
                  : <a key={event._id} className="button-link guest-page-next whatsapp-proof-button" href={whatsappLink} target="_blank" rel="noreferrer">Mandar prueba por WhatsApp</a>
                : null;
            })}
          </div>
        ) : !hostHasPendingLocation && !timerPending && !momentPending && (
          <>
            {room.paginaSiguienteBloqueadaPorTimer && (
              <p className="form-hint" role="status">El Anfitrión debe configurar el timer antes de que puedas avanzar.</p>
            )}
            <button
              type="button"
              className="guest-page-next"
              onClick={() => advancePage(room.paginaActual._id)}
              disabled={sending || !canAdvancePage || room.paginaSiguienteBloqueadaPorTimer}
            >
              {sending ? 'Continuando…' : 'Siguiente'}
            </button>
          </>
        )}
      </article>
    </main>
  );
}

import React, { useEffect, useState } from 'react';

function timerTargetTime(event) {
  if (event.timerConfigurarAnfitrion || !event.timerModo) return Number.NaN;
  return event.timerModo === 'duracion'
    ? (event.liberadoEn ? new Date(event.liberadoEn).getTime() : Number.NaN) + Number(event.duracionMinutos) * 60_000
    : new Date(event.fechaObjetivo).getTime();
}

export function timerCompletionKey(event) {
  return `${event._id}:${event.liberadoEn || ''}:${event.timerModo}:${event.fechaObjetivo || ''}:${event.duracionMinutos || ''}`;
}

export function TimerCountdown({ event, onComplete }) {
  const completionKey = timerCompletionKey(event);
  const targetTime = timerTargetTime(event);
  const [remaining, setRemaining] = useState(() => Math.max(0, targetTime - Date.now()));

  useEffect(() => {
    if (!Number.isFinite(targetTime)) return undefined;

    let intervalId;
    let completed = false;
    const updateRemaining = () => {
      const timeLeft = Math.max(0, targetTime - Date.now());
      setRemaining(timeLeft);
      if (timeLeft === 0) {
        if (intervalId) window.clearInterval(intervalId);
        if (!completed && onComplete) onComplete(completionKey);
        completed = true;
      }
    };

    updateRemaining();
    if (targetTime <= Date.now()) return undefined;
    intervalId = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(intervalId);
  }, [completionKey, onComplete, targetTime]);

  if (!Number.isFinite(targetTime)) return null;
  if (remaining <= 0) return <p className="event-timer-value" role="timer">¡Llegó el momento!</p>;

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const formatted = days > 0
    ? `${days} d ${hours} h ${minutes} min ${seconds} s`
    : `${hours} h ${minutes} min ${seconds} s`;

  return <p className="event-timer-value" role="timer">{formatted}</p>;
}

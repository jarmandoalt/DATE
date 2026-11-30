import React, { useEffect, useState } from 'react';
import { api } from '../api.js';

function decodeApplicationServerKey(key) {
  const padding = '='.repeat((4 - (key.length % 4)) % 4);
  const base64 = `${key}${padding}`.replace(/-/g, '+').replace(/_/g, '/');
  const rawKey = window.atob(base64);
  return Uint8Array.from(rawKey, (character) => character.charCodeAt(0));
}

async function savePushSubscription(codigoCompleto, existingSubscription) {
  const { publicKey } = await api('/api/push/public-key');
  if (!publicKey) throw new Error('El servidor no devolvió la clave pública push.');

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const subscription = existingSubscription || await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeApplicationServerKey(publicKey)
  });
  await api(`/api/rooms/${encodeURIComponent(codigoCompleto)}/push-subscriptions`, {
    method: 'POST',
    body: JSON.stringify(subscription)
  });
}

export default function GuestPushNotifications({ codigoCompleto, beforeStart = false }) {
  const [unsupported, setUnsupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    const isSupported = (
      'serviceWorker' in navigator
      && 'PushManager' in window
      && 'Notification' in window
    );
    setUnsupported(!isSupported);
    if (!isSupported || Notification.permission !== 'granted') {
      return () => {
        active = false;
      };
    }

    async function restoreSubscription() {
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) return;
      await savePushSubscription(codigoCompleto, subscription);
      if (active) setEnabled(true);
    }

    restoreSubscription().catch((error) => {
      console.error('No se pudo restaurar la suscripción a notificaciones.', error);
      if (active) setFeedback('No se pudieron sincronizar las notificaciones. Inténtalo de nuevo.');
    });

    return () => {
      active = false;
    };
  }, [codigoCompleto]);

  async function enableNotifications() {
    setSending(true);
    setFeedback('');
    try {
      if (!('Notification' in window)) {
        setUnsupported(true);
        return;
      }
      if (Notification.permission === 'denied') {
        setFeedback('Permite las notificaciones desde la configuración del navegador para recibir avisos.');
        return;
      }

      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (permission !== 'granted') {
        setFeedback('Permite las notificaciones para recibir avisos de nuevos eventos.');
        return;
      }

      await savePushSubscription(codigoCompleto);
      setEnabled(true);
      setFeedback('Listo, te avisaremos cuando llegue un evento.');
    } catch (error) {
      console.error('No se pudieron activar las notificaciones push.', error);
      setFeedback('No se pudieron activar las notificaciones. Inténtalo de nuevo más tarde.');
    } finally {
      setSending(false);
    }
  }

  if (unsupported) {
    return <p className="guest-push-feedback" role="status">Este navegador no admite notificaciones push.</p>;
  }

  return (
    <div className={`guest-push-notifications${beforeStart ? ' guest-push-before-start' : ''}`}>
      {beforeStart && !enabled && (
        <p>Activa los avisos antes de que el Anfitrión inicie la sorpresa.</p>
      )}
      <button
        type="button"
        className={beforeStart ? 'guest-push-enable-button' : undefined}
        onClick={enableNotifications}
        disabled={sending || enabled}
      >
        {sending ? 'Activando…' : enabled ? 'Notificaciones activadas' : 'Activar notificaciones'}
      </button>
      {feedback && <p className="guest-push-feedback" role="status">{feedback}</p>}
    </div>
  );
}

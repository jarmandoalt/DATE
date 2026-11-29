import React, { useEffect, useState } from 'react';
import { clearInstallPrompt, subscribeToInstallPrompt } from '../pwaInstall.js';

export default function InstallPwaButton({ codigoCompleto }) {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isIos, setIsIos] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosInstructions, setShowIosInstructions] = useState(false);

  useEffect(() => {
    localStorage.setItem('miCita', codigoCompleto);
    const manifestLink = document.getElementById('manifest-link');
    if (!manifestLink) {
      throw new Error('No se encontró el enlace al manifest de la cita.');
    }
    manifestLink.href = `/manifest/${encodeURIComponent(codigoCompleto)}`;
  }, [codigoCompleto]);

  useEffect(() => {
    const iosDevice = /iphone|ipad|ipod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIos(iosDevice);
    setIsInstalled(
      window.matchMedia('(display-mode: standalone)').matches
      || navigator.standalone === true
    );

    function handleAppInstalled() {
      setIsInstalled(true);
      clearInstallPrompt();
    }

    const unsubscribe = subscribeToInstallPrompt(setInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      unsubscribe();
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  async function installApp() {
    if (!installPrompt) {
      if (isIos) {
        setShowIosInstructions(true);
      }
      return;
    }

    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch (error) {
      console.error('No se pudo abrir la instalación de la cita.', error);
    } finally {
      clearInstallPrompt();
    }
  }

  return (
    <>
      <button
        id="btn-instalar"
        className="install-app-button"
        type="button"
        hidden={isInstalled || (!installPrompt && !isIos)}
        onClick={installApp}
      >
        Instalar esta cita como App
      </button>
      {showIosInstructions && (
        <p className="install-app-instructions" role="status">
          En iPhone: Compartir -&gt; Agregar a pantalla de inicio
        </p>
      )}
    </>
  );
}

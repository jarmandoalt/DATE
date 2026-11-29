import React, { useEffect, useState } from 'react';
import { clearInstallPrompt, subscribeToInstallPrompt } from '../pwaInstall.js';

export default function InstallPwaButton({ codigoCompleto }) {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isIos, setIsIos] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showInstallInstructions, setShowInstallInstructions] = useState(false);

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
      setShowInstallInstructions(true);
      return;
    }

    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch (error) {
      console.error('No se pudo abrir la instalación de la cita.', error);
    } finally {
      clearInstallPrompt();
      setShowInstallInstructions(false);
    }
  }

  return (
    <div className="install-app-prompt" hidden={isInstalled}>
      <p>Instala la app para una mejor experiencia</p>
      <button
        id="btn-instalar"
        className="install-app-button"
        type="button"
        onClick={installApp}
      >
        Instalar
      </button>
      {showInstallInstructions && (
        <p className="install-app-instructions" role="status">
          {isIos
            ? 'En iPhone: Compartir -> Agregar a pantalla de inicio'
            : 'Abre el menú del navegador y elige Instalar aplicación o Agregar a pantalla de inicio.'}
        </p>
      )}
    </div>
  );
}

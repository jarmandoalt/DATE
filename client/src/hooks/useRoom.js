import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

export function useRoom(codigoCompleto, role) {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const loggedGuestLoadError = useRef(false);

  useEffect(() => {
    let active = true;
    const loadRoom = () => {
      api(`/api/rooms/${encodeURIComponent(codigoCompleto)}?rol=${role}`)
        .then((result) => {
          if (active) {
            setRoom(result.room);
            setError('');
            loggedGuestLoadError.current = false;
          }
        })
        .catch((requestError) => {
          if (!active) return;
          if (role === 'invitado') {
            if (!loggedGuestLoadError.current) {
              console.error('No se pudo cargar la experiencia del Invitado.', requestError);
              loggedGuestLoadError.current = true;
            }
            return;
          }
          setError(requestError.message);
        });
    };

    setRoom(null);
    setError('');
    loadRoom();
    const refresh = setInterval(loadRoom, 5000);
    return () => {
      active = false;
      clearInterval(refresh);
    };
  }, [codigoCompleto, role]);

  return { room, setRoom, error, setError };
}

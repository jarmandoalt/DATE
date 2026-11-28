export const eventTypeLabels = {
  mensaje: 'Evento Mensaje',
  foto: 'Evento Foto',
  lugar: 'Evento Ir a un lugar',
  pregunta: 'Evento Pregunta',
  timer: 'Evento Timer',
  momento: 'Evento En el momento'
};

export function formatStartDate(value) {
  if (!value) return 'Sin fecha configurada';
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'long' })
    .format(new Date(`${value}T12:00:00`));
}

export function formatStartTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' })
    .format(new Date(`1970-01-01T${value}:00`));
}

import React from 'react';
import { assetUrl } from '../api.js';

export function EventContent({ blocks = [] }) {
  return blocks.map((block, index) => (
    block.tipo === 'foto'
      ? <img className="event-content-photo" src={assetUrl(block.foto)} alt={`Foto adicional ${index + 1}`} key={block._id || index} />
      : <p className="event-message event-content-text" key={block._id || index}>{block.texto}</p>
  ));
}

export function WhatsAppShare({ link, photoUrl }) {
  if (!link || !photoUrl) return null;
  return (
    <section className="whatsapp-share" aria-live="polite">
      <p>La foto quedó guardada. WhatsApp se abrirá con el enlace; para enviarla como imagen, descárgala y adjúntala en la conversación.</p>
      <a className="button-link" href={link} target="_blank" rel="noreferrer">Abrir WhatsApp para enviar la foto</a>
      <a href={assetUrl(photoUrl)} target="_blank" rel="noreferrer">Ver o descargar la foto</a>
    </section>
  );
}

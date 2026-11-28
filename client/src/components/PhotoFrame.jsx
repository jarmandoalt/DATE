import React from 'react';

const photoFrames = new Set(['ninguno', 'corazon', 'polaroid', 'romantico']);

export function PhotoFrame({ src, frame, caption, tilt = 0, alt = 'Foto' }) {
  const selectedFrame = photoFrames.has(frame) ? frame : 'ninguno';
  const rotation = Number.isFinite(Number(tilt)) ? Number(tilt) : 0;

  return (
    <figure
      className={`event-photo-frame event-photo-frame-${selectedFrame}`}
      style={{ '--photo-tilt': `${rotation}deg` }}
    >
      <img className="event-photo" src={src} alt={alt} />
      {selectedFrame === 'polaroid' && caption && (
        <figcaption className="polaroid-caption">{caption}</figcaption>
      )}
    </figure>
  );
}

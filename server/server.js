import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { sendNotification, setVapidDetails } from 'web-push';
import { fileTypeFromFile } from 'file-type';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import Room from './src/models/Room.js';

const app = express();
const port = process.env.PORT || 5000;
const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
const uploadsDirectory = path.join(serverDirectory, 'uploads');
const temporaryUploadsDirectory = path.join(serverDirectory, '.upload-tmp');
const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...(process.env.CLIENT_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
]);
const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || '';
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || '';
const vapidSubject = process.env.VAPID_SUBJECT || '';
const webPushConfigured = Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject);
if (webPushConfigured) {
  setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
}
const imageExtensions = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp']
]);
const eventTypes = new Set(['mensaje', 'foto', 'lugar', 'pregunta', 'timer', 'momento']);

const imageUpload = multer({
  storage: multer.diskStorage({
    destination(_req, _file, callback) {
      callback(null, temporaryUploadsDirectory);
    },
    filename(_req, _file, callback) {
      callback(null, `${randomUUID()}.upload`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 20, fields: 1, parts: 21 },
  fileFilter(_req, file, callback) {
    if (!imageExtensions.has(file.mimetype)) {
      const error = new Error('Solo se aceptan imágenes JPG, PNG o WebP.');
      error.status = 400;
      callback(error);
      return;
    }
    callback(null, true);
  }
});

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  }
}));
app.use(express.json());
app.use('/uploads', express.static(uploadsDirectory, {
  setHeaders(response) {
    response.setHeader('X-Content-Type-Options', 'nosniff');
  }
}));

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function notifyGuestOfNewEvent(room) {
  const subscriptions = room.pushSubscriptions || [];
  if (!subscriptions.length) return;
  if (!webPushConfigured) {
    console.error('Hay suscripciones push, pero faltan las variables VAPID.');
    return;
  }

  const payload = JSON.stringify({
    title: 'La Cita Perfecta',
    body: 'Llegó un nuevo evento a tu cita.',
    url: `/cita/${encodeURIComponent(room.codigoCompleto)}`
  });
  const expiredEndpoints = new Set();
  const results = await Promise.allSettled(subscriptions.map((subscription) => (
    sendNotification(subscription.toObject(), payload)
  )));

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') return;
    const error = result.reason;
    if ([404, 410].includes(error?.statusCode)) {
      expiredEndpoints.add(subscriptions[index].endpoint);
      return;
    }
    console.error('No se pudo enviar una notificación push:', error?.message || error);
  });

  if (expiredEndpoints.size) {
    room.pushSubscriptions = room.pushSubscriptions.filter(
      (subscription) => !expiredEndpoints.has(subscription.endpoint)
    );
    try {
      await room.save();
    } catch (error) {
      console.error('No se pudieron eliminar suscripciones push caducadas:', error.message);
    }
  }
}

function requireAdmin(req, res, next) {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : null;

  if (!token) {
    return res.status(401).json({ message: 'Se requiere iniciar sesión como admin.' });
  }

  try {
    jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ message: 'La sesión de admin no es válida.' });
  }
}

function receiveImages(req, res, next) {
  imageUpload.any()(req, res, (error) => {
    if (error) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        error.status = 413;
        error.message = 'Cada foto puede pesar hasta 5 MB.';
      } else if (error.code === 'LIMIT_FILE_COUNT') {
        error.status = 400;
        error.message = 'Se permiten hasta 20 fotos por solicitud.';
      } else if (!error.status) {
        error.status = 400;
      }

      removeFiles((req.files || []).map((file) => file.path))
        .finally(() => next(error));
      return;
    }
    next();
  });
}

async function removeFiles(filePaths) {
  for (const filePath of new Set(filePaths.filter(Boolean))) {
    try {
      await fs.rm(filePath, { force: true });
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error('No se pudo limpiar un archivo temporal:', error.message);
      }
    }
  }
}

async function storeVerifiedImage(file) {
  let detectedType;
  try {
    detectedType = await fileTypeFromFile(file.path);
  } catch {
    throw httpError(400, 'No se pudo leer el archivo de imagen.');
  }

  const extension = imageExtensions.get(detectedType?.mime);
  if (!extension) {
    throw httpError(400, 'El archivo no contiene una imagen JPG, PNG o WebP válida.');
  }

  const filename = `${randomUUID()}.${extension}`;
  const filePath = path.join(uploadsDirectory, filename);
  await fs.rename(file.path, filePath);
  return { url: `/uploads/${filename}`, path: filePath };
}

function findRoomByCode(codigoCompleto) {
  return Room.findOne({
    $or: [
      { codigoCompleto },
      { codigo: codigoCompleto.toUpperCase() }
    ]
  });
}

function roomPages(room) {
  if (room.paginas?.length) return room.paginas;
  if (room.eventos?.length) {
    const lastEvent = room.eventos[room.eventos.length - 1];
    return [{
      _id: room.eventos[0]._id,
      orden: 1,
      avanzarPor: lastEvent.avanzarPor || 'invitado',
      eventos: room.eventos,
      legacy: true
    }];
  }
  return [];
}

function findRoomEvent(room, eventId) {
  for (const page of room.paginas || []) {
    const event = page.eventos.id(eventId);
    if (event) return { page, event, legacy: false };
  }
  const event = room.eventos.id(eventId);
  if (event) {
    return {
      page: { orden: 1, avanzarPor: event.avanzarPor || 'invitado', eventos: room.eventos },
      event,
      legacy: true
    };
  }
  return null;
}

function hostRoomResponse(room) {
  const response = room.toJSON();
  if (!response.paginas?.length && response.eventos?.length) {
    const lastEvent = response.eventos[response.eventos.length - 1];
    response.paginas = [{
      _id: response.eventos[0]._id,
      orden: 1,
      avanzarPor: lastEvent.avanzarPor || 'invitado',
      eventos: response.eventos,
      legacy: true
    }];
  }
  return { room: response };
}

function pageIsComplete(page) {
  return page.eventos.length > 0 && page.eventos.every((event) => (
    event.estado === 'completado'
    && (event.tipo !== 'pregunta' || questionAnsweredCorrectly(event))
    && timerHasCompleted(event)
    && (event.tipo !== 'momento' || Boolean(event.momentoPublicadoEn))
  ));
}

function timerHasCompleted(event) {
  if (event.tipo !== 'timer') return true;
  if (event.timerConfigurarAnfitrion || !event.timerModo) return false;
  const targetTime = event.timerModo === 'duracion'
    ? (event.liberadoEn ? new Date(event.liberadoEn).getTime() : Number.NaN) + Number(event.duracionMinutos) * 60_000
    : new Date(event.fechaObjetivo).getTime();
  return Number.isFinite(targetTime) && targetTime <= Date.now();
}

function pageHasUnconfiguredTimer(page) {
  const pendingEvents = page.legacy ? page.eventos.slice(0, 1) : page.eventos;
  return pendingEvents.some((event) => (
    event.estado === 'pendiente'
    && event.tipo === 'timer'
    && event.timerConfigurarAnfitrion
  ));
}

function questionAnsweredCorrectly(event) {
  if (event.tipo !== 'pregunta' || !event.respuestaInvitado) return false;
  if (!event.respuestaCorrecta) return true;
  return event.respuestaInvitado.trim().toLocaleLowerCase('es')
    === event.respuestaCorrecta.trim().toLocaleLowerCase('es');
}

function guestRoomResponse(room) {
  const pages = roomPages(room);
  const currentPage = pages.find((page) => page.eventos.some((event) => event.estado === 'liberado')) || null;
  const currentEvents = currentPage
    ? currentPage.legacy
      ? currentPage.eventos.filter((event) => event.estado === 'liberado')
      : currentPage.eventos
    : [];
  const waitingForGuestPage = !currentPage
    ? pages.find((page) => {
        if (page.legacy || page.avanzarPor !== 'invitado' || !pageIsComplete(page)) return false;
        const nextPage = pages.find((candidate) => candidate.orden === page.orden + 1);
        return nextPage?.eventos.some((event) => event.estado === 'pendiente') || false;
      }) || null
    : null;
  const visiblePage = currentPage || waitingForGuestPage;
  const visibleEvents = currentPage
    ? currentEvents
    : waitingForGuestPage?.eventos || [];
  const nextPage = visiblePage && pages.find((page) => page.orden === visiblePage.orden + 1);
  const paginaSiguienteBloqueadaPorTimer = Boolean(
    (visiblePage?.legacy && currentEvents.some((event) => {
      const nextEvent = visiblePage.eventos.find((candidate) => candidate.orden === event.orden + 1);
      return event.avanzarPor === 'invitado'
        && nextEvent?.estado === 'pendiente'
        && nextEvent.tipo === 'timer'
        && nextEvent.timerConfigurarAnfitrion;
    }))
    || (
      nextPage
      && visiblePage.avanzarPor === 'invitado'
      && pageHasUnconfiguredTimer(nextPage)
    )
  );
  const waitingForHost = !currentPage && pages.some((page) => {
    if (page.legacy) {
      return page.eventos.some((event) => {
        const nextEvent = page.eventos.find((candidate) => candidate.orden === event.orden + 1);
        return event.estado === 'completado'
          && nextEvent?.estado === 'pendiente'
          && (
            event.avanzarPor === 'anfitrion'
            || (nextEvent.tipo === 'timer' && nextEvent.timerConfigurarAnfitrion)
          );
      });
    }
    if (!pageIsComplete(page) || page.avanzarPor !== 'anfitrion') return false;
    const nextPage = pages.find((candidate) => candidate.orden === page.orden + 1);
    return nextPage?.eventos.some((event) => event.estado === 'pendiente') || false;
  });
  const waitingForStart = !currentPage
    && pages.length > 0
    && pages[0].eventos.every((event) => event.estado === 'pendiente')
    && pages.every((page) => page.eventos.every((event) => event.estado === 'pendiente'));
  const complete = pages.length > 0 && pages.every(pageIsComplete);

  return {
    room: {
      codigoCompleto: room.codigoCompleto,
      nombreInvitado: room.nombreInvitado,
      paletaFondo: room.paletaFondo || 'rosa',
      mensajeEspera: room.mensajeEspera,
      fechaInicio: room.fechaInicio,
      horaInicio: room.horaInicio,
      modoInicio: room.modoInicio,
      whatsappPareja: room.whatsappPareja,
      esperandoInicio: waitingForStart,
      esperandoAnfitrion: waitingForHost,
      paginaSiguienteBloqueadaPorTimer,
      completado: complete,
      totalPaginas: pages.length,
      paginaActual: visiblePage
        ? {
            _id: visiblePage._id,
            orden: visiblePage.orden,
            avanzarPor: visiblePage.avanzarPor,
            legacy: Boolean(visiblePage.legacy),
            eventos: visibleEvents.map((event) => {
              const responseEvent = event.toObject();
              delete responseEvent.respuestaCorrecta;
              delete responseEvent.esquivarRespuestaCorrecta;
              delete responseEvent.vecesEsquiva;
              delete responseEvent.vecesEsquivaRealizadas;
              if (responseEvent.tipo === 'pregunta') {
                responseEvent.respuestaCorrectaAlUltimoIntento = Boolean(event.respuestaInvitado)
                  && questionAnsweredCorrectly(event);
              }
              return responseEvent;
            })
          }
        : null
    }
  };
}

function releasePage(page) {
  const pendingEvents = page.eventos.filter((event) => event.estado === 'pendiente');
  if (!pendingEvents.length) return false;
  if (pageHasUnconfiguredTimer(page)) return false;

  const now = new Date();
  pendingEvents.forEach((event) => {
    event.estado = 'liberado';
    event.liberadoEn = now;
  });
  return true;
}

function releaseNextPage(room, page) {
  const nextPage = room.paginas.find((candidate) => candidate.orden === page.orden + 1);
  return nextPage ? releasePage(nextPage) : false;
}

function releaseNextLegacyEvent(room, event) {
  const nextEvent = room.eventos.find((candidate) => candidate.orden === event.orden + 1);
  if (!nextEvent || nextEvent.estado !== 'pendiente') return false;
  if (nextEvent.tipo === 'timer' && nextEvent.timerConfigurarAnfitrion) return false;
  nextEvent.estado = 'liberado';
  nextEvent.liberadoEn = new Date();
  return true;
}

function completeEvent(room, page, event, legacy) {
  event.estado = 'completado';
  event.completadoEn = new Date();

  if (legacy) {
    if (event.avanzarPor === 'invitado') releaseNextLegacyEvent(room, event);
  }
}

function releaseFirstPage(room) {
  const firstPage = roomPages(room)[0];
  if (!firstPage) return false;
  if (firstPage.legacy) {
    const firstEvent = firstPage.eventos[0];
    if (firstEvent.tipo === 'timer' && firstEvent.timerConfigurarAnfitrion) return false;
    firstEvent.estado = 'liberado';
    firstEvent.liberadoEn = new Date();
    return true;
  }
  return releasePage(firstPage);
}

async function releaseScheduledEvents() {
  const now = new Date();
  const [pageResult, legacyResult] = await Promise.all([
    Room.updateMany(
      {
        modoInicio: 'hora_concreta',
        programadaPara: { $lte: now },
        'paginas.0.eventos.0.estado': 'pendiente',
        'paginas.0.eventos': {
          $not: {
            $elemMatch: { tipo: 'timer', timerConfigurarAnfitrion: true }
          }
        }
      },
      {
        $set: {
          'paginas.0.eventos.$[event].estado': 'liberado',
          'paginas.0.eventos.$[event].liberadoEn': now
        }
      },
      { arrayFilters: [{ 'event.estado': 'pendiente' }] }
    ),
    Room.updateMany(
      {
        modoInicio: 'hora_concreta',
        programadaPara: { $lte: now },
        'eventos.0.estado': 'pendiente',
        $nor: [{
          'eventos.0.tipo': 'timer',
          'eventos.0.timerConfigurarAnfitrion': true
        }]
      },
      {
        $set: {
          'eventos.0.estado': 'liberado',
          'eventos.0.liberadoEn': now
        }
      }
    )
  ]);
  const releasedCount = pageResult.modifiedCount + legacyResult.modifiedCount;

  if (releasedCount > 0) {
    console.log(`Se liberó la primera página de ${releasedCount} sorpresa(s).`);
  }
}

app.get('/', (_req, res) => {
  res.send('Servidor funcionando');
});

app.get('/manifest/:codigo', (req, res) => {
  const codigo = encodeURIComponent(req.params.codigo);
  const citaPath = `/cita/${codigo}`;

  return res
    .set('Cache-Control', 'no-store')
    .set('Content-Type', 'application/manifest+json; charset=utf-8')
    .json({
      name: 'La Cita Perfecta',
      short_name: 'Cita Perfecta',
      start_url: citaPath,
      scope: '/',
      display: 'standalone',
      background_color: '#fff5f5',
      theme_color: '#e91e63',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }
      ]
    });
});

app.get('/api/push/public-key', (_req, res) => {
  if (!webPushConfigured) {
    return res.status(503).json({ message: 'Las notificaciones push todavía no están configuradas.' });
  }
  return res.json({ publicKey: vapidPublicKey });
});

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;

  if (!process.env.ADMIN_PASSWORD || !process.env.JWT_SECRET) {
    return res.status(500).json({ message: 'Falta configurar el acceso de admin en el servidor.' });
  }
  if (password !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ message: 'Clave de admin incorrecta.' });
  }

  const token = jwt.sign({ role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '8h' });
  return res.json({ token });
});

app.get('/api/rooms', requireAdmin, async (_req, res, next) => {
  try {
    const rooms = await Room.find().select('+codigo').sort({ createdAt: -1 });
    const response = rooms.map((room) => {
      const roomData = room.toJSON();
      const pages = roomPages(room);
      roomData.sorpresaTerminada = room.estado === 'terminado'
        || (pages.length > 0 && pages.every(pageIsComplete));
      return roomData;
    });
    return res.json(response);
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/reiniciar', requireAdmin, async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const events = [
      ...room.eventos,
      ...room.paginas.flatMap((page) => page.eventos)
    ];
    const obsoleteMomentImages = events
      .map((event) => event.fotoMomento)
      .filter((image) => typeof image === 'string' && image.startsWith('/uploads/'))
      .map((image) => path.join(uploadsDirectory, path.basename(image)));
    events.forEach((event) => {
      event.estado = 'pendiente';
      event.respuestaInvitado = '';
      event.evidencia = '';
      event.liberadoEn = null;
      event.completadoEn = null;
      event.mensajeMomento = '';
      event.fotoMomento = '';
      event.momentoPublicadoEn = null;
      event.vecesEsquivaRealizadas = 0;
    });
    room.estado = 'activo';

    const scheduledStart = room.modoInicio === 'hora_concreta'
      && room.programadaPara
      && room.programadaPara > new Date();
    if (!scheduledStart && room.modoInicio !== 'anfitrion') {
      releaseFirstPage(room);
    }

    await room.save();
    await removeFiles(obsoleteMomentImages);
    return res.json(hostRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/rooms/:codigoCompleto', requireAdmin, async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const events = [
      ...room.eventos,
      ...room.paginas.flatMap((page) => page.eventos)
    ];
    const imageUrls = events.flatMap((event) => [
      event.foto,
      event.fotoMomento,
      event.evidencia,
      ...(event.contenido || []).filter((block) => block.tipo === 'foto').map((block) => block.foto)
    ]);
    const imagePaths = imageUrls
      .filter((image) => typeof image === 'string' && image.startsWith('/uploads/'))
      .map((image) => path.join(uploadsDirectory, path.basename(image)));

    await Room.deleteOne({ _id: room._id });
    await removeFiles(imagePaths);
    return res.json({ message: 'La sorpresa se eliminó correctamente.' });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms', requireAdmin, receiveImages, async (req, res, next) => {
  const uploadedFiles = req.files || [];
  const storedPaths = [];

  try {
    if (typeof req.body.payload !== 'string') {
      throw httpError(400, 'Los datos de la sorpresa no son válidos.');
    }

    let payload;
    try {
      payload = JSON.parse(req.body.payload);
    } catch {
      throw httpError(400, 'Los datos de la sorpresa no son válidos.');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw httpError(400, 'Los datos de la sorpresa no son válidos.');
    }

    const { codigoCompleto } = payload;
    if (typeof codigoCompleto !== 'string' || !codigoCompleto.trim()) {
      throw httpError(400, 'El Nombre del Room es obligatorio.');
    }

    const roomCode = codigoCompleto.trim();
    if (roomCode.length > 70 || !/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(roomCode)) {
      throw httpError(400, 'Usa letras, números y guiones en el Nombre del Room.');
    }
    const paginas = Array.isArray(payload.paginas)
      ? payload.paginas
      : Array.isArray(payload.eventos)
        ? [{ avanzarPor: 'invitado', eventos: payload.eventos }]
        : null;
    if (!paginas?.length || paginas.some((page) => (
      !page || typeof page !== 'object' || Array.isArray(page)
      || !Array.isArray(page.eventos) || page.eventos.length === 0
    ))) {
      throw httpError(400, 'Agrega al menos una página y un evento en cada página.');
    }
    if (paginas.some((page) => !['invitado', 'anfitrion'].includes(page.avanzarPor))) {
      throw httpError(400, 'Selecciona quién puede avanzar cada página.');
    }

    const allEvents = paginas.flatMap((page) => page.eventos);
    if (allEvents.some((event) => !eventTypes.has(event?.tipo))) {
      throw httpError(400, 'Selecciona uno de los seis tipos de evento disponibles.');
    }
    if (allEvents.some((event) => (
      event.tipo === 'pregunta'
      && (
        typeof event.respuestaCorrecta !== 'string'
        || !event.opciones?.some((option) => (
          typeof option === 'string'
          && option.trim().toLocaleLowerCase('es') === event.respuestaCorrecta.trim().toLocaleLowerCase('es')
        ))
      )
    ))) {
      throw httpError(400, 'Cada pregunta debe tener una respuesta correcta entre sus opciones.');
    }
    if (allEvents.some((event) => (
      event.tipo === 'pregunta'
      && event.esquivarRespuestaCorrecta !== undefined
      && typeof event.esquivarRespuestaCorrecta !== 'boolean'
    ))) {
      throw httpError(400, 'La opción para esquivar el clic debe ser verdadera o falsa.');
    }
    if (allEvents.some((event) => (
      event.tipo === 'pregunta'
      && event.esquivarRespuestaCorrecta
      && (!Number.isSafeInteger(Number(event.vecesEsquiva)) || Number(event.vecesEsquiva) < 1 || Number(event.vecesEsquiva) > 20)
    ))) {
      throw httpError(400, 'Configura entre 1 y 20 veces para esquivar el clic en cada pregunta.');
    }
    if (allEvents.some((event) => (
      event.tipo === 'timer'
      && event.timerConfigurarAnfitrion !== undefined
      && typeof event.timerConfigurarAnfitrion !== 'boolean'
    ))) {
      throw httpError(400, 'Indica si el timer se configurará desde la página del Anfitrión.');
    }
    if (allEvents.some((event) => (
      event.tipo === 'timer'
      && !event.timerConfigurarAnfitrion
      && (
      event.timerModo === 'hora_llegada'
        ? !Number.isFinite(new Date(event.fechaObjetivo).getTime()) || new Date(event.fechaObjetivo).getTime() <= Date.now()
        : event.timerModo !== 'duracion'
          || !Number.isSafeInteger(Number(event.duracionMinutos))
          || Number(event.duracionMinutos) < 1
          || !Number.isFinite(new Date(Date.now() + Number(event.duracionMinutos) * 60_000).getTime())
      )
    ))) {
      throw httpError(400, 'Configura cada timer con una hora futura o una duración entera de minutos mayor que cero.');
    }
    if (payload.modoInicio === 'hora_concreta') {
      const schedule = new Date(payload.programadaPara);
      if (Number.isNaN(schedule.getTime()) || schedule.getTime() <= Date.now()) {
        throw httpError(400, 'La fecha y hora de inicio deben ser futuras.');
      }
    }

    if (allEvents.some((event) => event.contenido !== undefined && !Array.isArray(event.contenido))) {
      throw httpError(400, 'El contenido adicional de los eventos no es válido.');
    }
    if (allEvents.some((event) => (event.contenido || []).some((block) => (
      !block || typeof block !== 'object' || Array.isArray(block) || !['texto', 'foto'].includes(block.tipo)
    )))) {
      throw httpError(400, 'Cada bloque adicional debe ser de texto o foto.');
    }
    if (allEvents.some((event) => event.tipo === 'mensaje' && event.contenido?.length)) {
      throw httpError(400, 'Los eventos de mensaje solo admiten el texto del mensaje.');
    }
    if (allEvents.some((event) => event.tipo === 'pregunta' && event.contenido?.length)) {
      throw httpError(400, 'Los eventos de pregunta no admiten texto ni fotos adicionales.');
    }

    const needsWhatsApp = allEvents.some((event) => (
      event?.tipo === 'lugar' && event.modoFinalizacion === 'foto_whatsapp'
    ));
    const whatsappPareja = typeof payload.whatsappPareja === 'string'
      ? payload.whatsappPareja.trim()
      : '';
    if (needsWhatsApp && !/^\+52\d{10}$/.test(whatsappPareja)) {
      throw httpError(400, 'Agrega los 10 dígitos del WhatsApp de la pareja.');
    }

    const expectedPhotos = new Map();
    paginas.forEach((page, pageIndex) => {
      page.eventos.forEach((event, eventIndex) => {
        if (event.tipo === 'foto') {
          expectedPhotos.set(`foto-${pageIndex}-${eventIndex}`, { pageIndex, eventIndex, blockIndex: null });
        }
        (event.contenido || []).forEach((block, blockIndex) => {
          if (block.tipo === 'foto') {
            expectedPhotos.set(`contenido-${pageIndex}-${eventIndex}-${blockIndex}`, { pageIndex, eventIndex, blockIndex });
          }
        });
      });
    });

    const filesByField = new Map();
    for (const file of uploadedFiles) {
      if (!expectedPhotos.has(file.fieldname) || filesByField.has(file.fieldname)) {
        throw httpError(400, 'Cada foto debe corresponder a un bloque de foto del room.');
      }
      filesByField.set(file.fieldname, file);
    }
    for (const fieldName of expectedPhotos.keys()) {
      if (!filesByField.has(fieldName)) {
        throw httpError(400, 'Falta una de las fotos seleccionadas en los eventos.');
      }
    }

    const pageData = paginas.map((page, pageIndex) => ({
      orden: pageIndex + 1,
      avanzarPor: page.avanzarPor,
      eventos: page.eventos.map((event, eventIndex) => {
        const data = {
          tipo: event.tipo,
          orden: eventIndex + 1
        };
        if (event.tipo !== 'lugar') {
          data.contenido = (event.contenido || []).map((block) => (
            block.tipo === 'foto'
              ? { tipo: block.tipo, foto: 'pending' }
              : { tipo: block.tipo, texto: block.texto }
          ));
        }
        if (event.tipo === 'mensaje') {
          data.mensaje = event.mensaje;
        } else if (event.tipo === 'foto') {
          data.foto = 'pending';
          data.marco = event.marco || 'ninguno';
          data.textoMarco = event.textoMarco || '';
          data.inclinacion = event.inclinacion ?? 0;
        } else if (event.tipo === 'lugar') {
          data.direccion = event.direccion;
          data.hora = event.hora || undefined;
          data.modoFinalizacion = event.modoFinalizacion || 'solo_confirmacion';
          if (data.modoFinalizacion === 'foto_whatsapp') {
            data.modoEnvioWhatsApp = event.modoEnvioWhatsApp || 'chat';
          }
        } else if (event.tipo === 'pregunta') {
          data.pregunta = event.pregunta;
          data.opciones = event.opciones;
          data.respuestaCorrecta = event.respuestaCorrecta;
          data.mensajeRespuestaCorrecta = event.mensajeRespuestaCorrecta || '';
          data.mensajeRespuestaIncorrecta = event.mensajeRespuestaIncorrecta || '';
          data.esquivarRespuestaCorrecta = Boolean(event.esquivarRespuestaCorrecta);
          data.vecesEsquiva = data.esquivarRespuestaCorrecta ? Number(event.vecesEsquiva) : 0;
        } else if (event.tipo === 'timer') {
          data.timerConfigurarAnfitrion = event.timerConfigurarAnfitrion === true;
          if (!data.timerConfigurarAnfitrion) {
            data.timerModo = event.timerModo;
            data.fechaObjetivo = event.timerModo === 'hora_llegada' ? event.fechaObjetivo : undefined;
            data.duracionMinutos = event.timerModo === 'duracion' ? event.duracionMinutos : undefined;
          }
        }
        return data;
      })
    }));

    const existingRoom = await Room.exists({
      $or: [{ codigoCompleto: roomCode }, { codigo: roomCode.toUpperCase() }]
    });
    if (existingRoom) {
      throw httpError(409, 'Ya existe una sorpresa con ese Nombre del Room.');
    }

    const room = new Room({
      codigoCompleto: roomCode,
      codigo: roomCode,
      nombreAnfitrion: payload.nombreAnfitrion,
      nombreInvitado: payload.nombreInvitado,
      paletaFondo: payload.paletaFondo || 'rosa',
      mensajeEspera: typeof payload.mensajeEspera === 'string' ? payload.mensajeEspera.trim() : '',
      whatsappPareja: whatsappPareja || undefined,
      fechaInicio: payload.fechaInicio,
      modoInicio: payload.modoInicio,
      horaInicio: payload.modoInicio === 'hora_concreta' ? payload.horaInicio : undefined,
      programadaPara: payload.modoInicio === 'hora_concreta' ? payload.programadaPara : undefined,
      paginas: pageData
    });
    await room.validate();

    for (const [fieldName, file] of filesByField) {
      const storedImage = await storeVerifiedImage(file);
      storedPaths.push(storedImage.path);
      const { pageIndex, eventIndex, blockIndex } = expectedPhotos.get(fieldName);
      if (blockIndex === null) {
        room.paginas[pageIndex].eventos[eventIndex].foto = storedImage.url;
      } else {
        room.paginas[pageIndex].eventos[eventIndex].contenido[blockIndex].foto = storedImage.url;
      }
    }

    await room.save();
    return res.status(201).json({ room });
  } catch (error) {
    await removeFiles([
      ...uploadedFiles.map((file) => file.path),
      ...storedPaths
    ]);

    if (error.code === 11000) {
      return res.status(409).json({ message: 'Ya existe una sorpresa con ese Nombre del Room.' });
    }
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({ message: error.message });
    }
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    return next(error);
  }
});

app.get('/api/rooms/:codigoCompleto', async (req, res, next) => {
  try {
    const role = req.query.rol;
    if (!['anfitrion', 'invitado'].includes(role)) {
      return res.status(400).json({ message: 'Indica la vista de Anfitrión o Invitado.' });
    }

    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    return res.json(role === 'invitado' ? guestRoomResponse(room) : hostRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/push-subscriptions', async (req, res, next) => {
  try {
    if (!webPushConfigured) {
      return res.status(503).json({ message: 'Las notificaciones push todavía no están configuradas.' });
    }

    const subscription = req.body;
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;
    let endpointUrl;
    if (typeof endpoint !== 'string') {
      return res.status(400).json({ message: 'La suscripción push no es válida.' });
    }
    try {
      endpointUrl = new URL(endpoint);
    } catch {
      return res.status(400).json({ message: 'La suscripción push no es válida.' });
    }
    if (
      endpointUrl.protocol !== 'https:'
      || endpoint.length > 2048
      || typeof p256dh !== 'string'
      || p256dh.length > 256
      || typeof auth !== 'string'
      || auth.length > 256
    ) {
      return res.status(400).json({ message: 'La suscripción push no es válida.' });
    }

    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    room.pushSubscriptions = [
      ...room.pushSubscriptions.filter((saved) => saved.endpoint !== endpoint),
      {
        endpoint,
        expirationTime: Number.isFinite(subscription.expirationTime)
          ? subscription.expirationTime
          : null,
        keys: { p256dh, auth }
      }
    ].slice(-10);
    await room.save();
    return res.json({ message: 'Notificaciones activadas.' });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({ message: error.message });
    }
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/mandar-primer-mensaje', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }
    if (room.modoInicio !== 'anfitrion') {
      return res.status(409).json({ message: 'Este room tiene un inicio programado.' });
    }
    const firstPage = roomPages(room)[0];
    if (!firstPage?.eventos.length) {
      return res.status(409).json({ message: 'La sorpresa no tiene eventos.' });
    }
    if (firstPage.eventos.some((event) => event.estado !== 'pendiente')) {
      return res.status(409).json({ message: 'La primera página ya fue liberada.' });
    }
    if (pageHasUnconfiguredTimer(firstPage)) {
      return res.status(409).json({ message: 'El Anfitrión debe configurar el timer antes de iniciar la sorpresa.' });
    }

    releaseFirstPage(room);
    await room.save();
    await notifyGuestOfNewEvent(room);
    return res.json(hostRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/paginas/:pageId/liberar-siguiente', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const page = room.paginas.id(req.params.pageId);
    if (!page || page.avanzarPor !== 'anfitrion' || !pageIsComplete(page)) {
      return res.status(409).json({ message: 'La página aún no está lista para que el Anfitrión libere la siguiente.' });
    }
    const nextPage = room.paginas.find((candidate) => candidate.orden === page.orden + 1);
    if (nextPage && pageHasUnconfiguredTimer(nextPage)) {
      return res.status(409).json({ message: 'Configura el timer de la siguiente página antes de liberarla.' });
    }
    if (!releaseNextPage(room, page)) {
      return res.status(409).json({ message: 'No hay una página siguiente pendiente para liberar.' });
    }

    await room.save();
    await notifyGuestOfNewEvent(room);
    return res.json(hostRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/eventos/:eventId/liberar-siguiente', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const found = findRoomEvent(room, req.params.eventId);
    const { event, legacy } = found || {};
    if (!event || !legacy || event.estado !== 'completado' || event.avanzarPor !== 'anfitrion') {
      return res.status(409).json({ message: 'Este evento no está esperando que el Anfitrión libere el siguiente.' });
    }
    const nextEvent = room.eventos.find((candidate) => candidate.orden === event.orden + 1);
    if (nextEvent?.tipo === 'timer' && nextEvent.estado === 'pendiente' && nextEvent.timerConfigurarAnfitrion) {
      return res.status(409).json({ message: 'Configura el timer desde la página del Anfitrión antes de liberarlo.' });
    }
    if (!releaseNextLegacyEvent(room, event)) {
      return res.status(409).json({ message: 'No hay un siguiente evento pendiente para liberar.' });
    }

    await room.save();
    await notifyGuestOfNewEvent(room);
    return res.json(hostRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/eventos/:eventId/responder', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const found = findRoomEvent(room, req.params.eventId);
    const { event } = found || {};
    const answer = req.body?.respuesta;
    if (!event || event.tipo !== 'pregunta' || event.estado !== 'liberado') {
      return res.status(404).json({ message: 'No se encontró una pregunta activa.' });
    }
    if (typeof answer !== 'string' || !event.opciones.includes(answer)) {
      return res.status(400).json({ message: 'Selecciona una de las respuestas disponibles.' });
    }

    event.respuestaInvitado = answer;
    if (
      questionAnsweredCorrectly(event)
      && event.esquivarRespuestaCorrecta
      && event.vecesEsquivaRealizadas < event.vecesEsquiva
    ) {
      event.vecesEsquivaRealizadas += 1;
      await room.save();
      return res.json({ ...guestRoomResponse(room), esquivado: true });
    }
    if (questionAnsweredCorrectly(event) && !found.legacy) {
      event.estado = 'completado';
      event.completadoEn = new Date();
    }
    await room.save();
    const response = guestRoomResponse(room);
    if (questionAnsweredCorrectly(event)) {
      response.respuestaCorrecta = true;
      response.mensajeRespuestaCorrecta = event.mensajeRespuestaCorrecta;
    }
    return res.json(response);
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/eventos/:eventId/configurar-timer', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const found = findRoomEvent(room, req.params.eventId);
    const { event } = found || {};
    if (!event || event.tipo !== 'timer') {
      return res.status(404).json({ message: 'No se encontró un evento timer con ese identificador.' });
    }
    if (event.estado !== 'pendiente' || !event.timerConfigurarAnfitrion) {
      return res.status(409).json({ message: 'Este timer ya está configurado o ya fue liberado.' });
    }

    if (req.body?.timerModo === 'hora_llegada') {
      const fechaObjetivo = new Date(req.body.fechaObjetivo);
      if (!Number.isFinite(fechaObjetivo.getTime()) || fechaObjetivo.getTime() <= Date.now()) {
        return res.status(400).json({ message: 'Configura una fecha y hora futuras para el timer.' });
      }
      event.timerModo = 'hora_llegada';
      event.fechaObjetivo = fechaObjetivo;
      event.duracionMinutos = undefined;
    } else if (req.body?.timerModo === 'duracion') {
      const duracionMinutos = Number(req.body.duracionMinutos);
      if (
        !Number.isSafeInteger(duracionMinutos)
        || duracionMinutos < 1
        || !Number.isFinite(new Date(Date.now() + duracionMinutos * 60_000).getTime())
      ) {
        return res.status(400).json({ message: 'Configura una duración entera de minutos mayor que cero.' });
      }
      event.timerModo = 'duracion';
      event.duracionMinutos = duracionMinutos;
      event.fechaObjetivo = undefined;
    } else {
      return res.status(400).json({ message: 'Selecciona si el timer contará hasta una hora o por duración.' });
    }

    event.timerConfigurarAnfitrion = false;
    await room.save();
    return res.json(hostRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/eventos/:eventId/siguiente', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const found = findRoomEvent(room, req.params.eventId);
    const { page, event, legacy } = found || {};
    if (!event || event.estado !== 'liberado') {
      return res.status(404).json({ message: 'No se encontró un evento activo.' });
    }
    if (event.tipo === 'lugar') {
      return res.status(409).json({ message: 'Confirma que llegaste para finalizar este evento.' });
    }
    if (event.tipo === 'pregunta' && !questionAnsweredCorrectly(event)) {
      return res.status(409).json({ message: 'Responde correctamente la pregunta antes de continuar.' });
    }
    if (event.tipo === 'timer' && !timerHasCompleted(event)) {
      return res.status(409).json({ message: 'Espera a que termine la cuenta regresiva antes de continuar.' });
    }
    if (event.tipo === 'momento' && !event.momentoPublicadoEn) {
      return res.status(409).json({ message: 'El Anfitrión debe publicar el texto y la foto antes de continuar.' });
    }
    if (legacy && event.avanzarPor === 'invitado') {
      const nextEvent = room.eventos.find((candidate) => candidate.orden === event.orden + 1);
      if (nextEvent?.tipo === 'timer' && nextEvent.estado === 'pendiente' && nextEvent.timerConfigurarAnfitrion) {
        return res.status(409).json({ message: 'El Anfitrión debe configurar el timer antes de avanzar.' });
      }
    }

    completeEvent(room, page, event, legacy);
    await room.save();
    return res.json(guestRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/paginas/:pageId/siguiente', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const page = room.paginas.id(req.params.pageId);
    if (page) {
      if (!page.eventos.some((event) => event.estado === 'liberado')) {
        const nextPage = room.paginas.find((candidate) => candidate.orden === page.orden + 1);
        if (pageIsComplete(page) && page.avanzarPor === 'invitado' && nextPage) {
          if (!nextPage.eventos.some((event) => event.estado === 'liberado')) {
            if (pageHasUnconfiguredTimer(nextPage)) {
              return res.status(409).json({ message: 'El Anfitrión debe configurar el timer antes de avanzar.' });
            }
            if (!releaseNextPage(room, page)) {
              return res.status(409).json({ message: 'No hay una página siguiente pendiente para liberar.' });
            }
            await room.save();
          }
          return res.json(guestRoomResponse(room));
        }
        return res.status(409).json({ message: 'Esta página no tiene eventos activos.' });
      }
      if (page.eventos.some((event) => event.estado === 'pendiente')) {
        return res.status(409).json({ message: 'Espera a que todos los eventos de esta página estén disponibles.' });
      }
      if (page.eventos.some((event) => (
        (event.tipo === 'lugar' && event.estado !== 'completado')
        || (event.tipo === 'pregunta' && !questionAnsweredCorrectly(event))
        || (event.tipo === 'timer' && !timerHasCompleted(event))
        || (event.tipo === 'momento' && !event.momentoPublicadoEn)
      ))) {
        return res.status(409).json({ message: 'Confirma los eventos de lugar, responde correctamente todas las preguntas, espera a que terminen los timers y que el Anfitrión publique los eventos En el momento.' });
      }

      const nextPage = room.paginas.find((candidate) => candidate.orden === page.orden + 1);
      if (page.avanzarPor === 'invitado' && nextPage && pageHasUnconfiguredTimer(nextPage)) {
        return res.status(409).json({ message: 'El Anfitrión debe configurar el timer antes de avanzar.' });
      }
      page.eventos
        .filter((event) => event.estado === 'liberado')
        .forEach((event) => completeEvent(room, page, event, false));
      if (page.avanzarPor === 'invitado') releaseNextPage(room, page);
    } else {
      const legacyPage = roomPages(room).find((candidate) => (
        candidate.legacy && String(candidate._id) === req.params.pageId
      ));
      const event = legacyPage?.eventos.find((candidate) => candidate.estado === 'liberado');
      if (!legacyPage || !event) {
        return res.status(404).json({ message: 'No se encontró una página activa.' });
      }
      if (
        event.tipo === 'lugar'
        || (event.tipo === 'pregunta' && !questionAnsweredCorrectly(event))
        || (event.tipo === 'timer' && !timerHasCompleted(event))
        || (event.tipo === 'momento' && !event.momentoPublicadoEn)
      ) {
        return res.status(409).json({ message: 'Confirma el evento de lugar, responde correctamente la pregunta, espera a que termine el timer o a que el Anfitrión publique el evento En el momento.' });
      }
      const nextEvent = legacyPage.eventos.find((candidate) => candidate.orden === event.orden + 1);
      if (event.avanzarPor === 'invitado' && nextEvent?.tipo === 'timer' && nextEvent.estado === 'pendiente' && nextEvent.timerConfigurarAnfitrion) {
        return res.status(409).json({ message: 'El Anfitrión debe configurar el timer antes de avanzar.' });
      }
      completeEvent(room, legacyPage, event, true);
    }

    await room.save();
    return res.json(guestRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/eventos/:eventId/publicar-momento', receiveImages, async (req, res, next) => {
  const uploadedFiles = req.files || [];
  const storedPaths = [];

  try {
    if (uploadedFiles.length > 1 || (uploadedFiles.length === 1 && uploadedFiles[0].fieldname !== 'foto')) {
      throw httpError(400, 'Selecciona una sola foto para guardar este evento.');
    }

    const mensajeMomento = typeof req.body.mensajeMomento === 'string'
      ? req.body.mensajeMomento.trim()
      : '';
    if (!mensajeMomento) {
      throw httpError(400, 'Escribe el texto para guardar este evento.');
    }

    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      throw httpError(404, 'No se encontró un cuarto con ese código.');
    }
    const found = findRoomEvent(room, req.params.eventId);
    const { event } = found || {};
    if (!event || event.tipo !== 'momento') {
      throw httpError(404, 'No se encontró un evento En el momento con ese identificador.');
    }
    if (event.momentoPublicadoEn) {
      throw httpError(409, 'Este evento En el momento ya se guardó y no se puede modificar.');
    }
    if (!uploadedFiles.length && !event.fotoMomento) {
      throw httpError(400, 'Selecciona una foto para guardar este evento.');
    }

    if (uploadedFiles.length) {
      const storedImage = await storeVerifiedImage(uploadedFiles[0]);
      storedPaths.push(storedImage.path);
      event.fotoMomento = storedImage.url;
    }
    event.mensajeMomento = mensajeMomento;
    event.momentoPublicadoEn = new Date();
    await room.save();
    await notifyGuestOfNewEvent(room);
    return res.json(hostRoomResponse(room));
  } catch (error) {
    await removeFiles([
      ...uploadedFiles.map((file) => file.path),
      ...storedPaths
    ]);
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({ message: error.message });
    }
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/eventos/:eventId/completar-anfitrion', async (req, res, next) => {
  try {
    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      return res.status(404).json({ message: 'No se encontró un cuarto con ese código.' });
    }

    const found = findRoomEvent(room, req.params.eventId);
    const { page, event, legacy } = found || {};
    if (!event || event.tipo !== 'lugar' || event.estado !== 'liberado') {
      return res.status(404).json({ message: 'No se encontró un evento de lugar activo.' });
    }

    const hostControlsCompletion = event.modoFinalizacion === 'foto_whatsapp'
      || (legacy ? event.avanzarPor === 'anfitrion' : page.avanzarPor === 'anfitrion');
    if (!hostControlsCompletion) {
      return res.status(409).json({ message: 'Este evento debe confirmarse desde la vista del Invitado.' });
    }

    completeEvent(room, page, event, legacy);
    await room.save();
    return res.json(hostRoomResponse(room));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/rooms/:codigoCompleto/eventos/:eventId/completar', receiveImages, async (req, res, next) => {
  const uploadedFiles = req.files || [];

  try {
    if (uploadedFiles.length > 1 || uploadedFiles.some((file) => file.fieldname !== 'evidencia')) {
      throw httpError(400, 'Solo puedes adjuntar una foto para este evento.');
    }

    const room = await findRoomByCode(req.params.codigoCompleto.trim());
    if (!room) {
      throw httpError(404, 'No se encontró un cuarto con ese código.');
    }
    const found = findRoomEvent(room, req.params.eventId);
    const { page, event, legacy } = found || {};
    if (!event || event.tipo !== 'lugar' || event.estado !== 'liberado') {
      throw httpError(404, 'No se encontró un evento de lugar activo.');
    }

    if (event.modoFinalizacion === 'foto_whatsapp') {
      throw httpError(409, 'Este evento se finaliza desde la vista del Anfitrión después de abrir WhatsApp.');
    }
    if (uploadedFiles.length) {
      throw httpError(400, 'Este evento solo requiere confirmar que terminó.');
    }

    completeEvent(room, page, event, legacy);
    await room.save();
    return res.json({ ...guestRoomResponse(room), eventoCompletado: event.toObject() });
  } catch (error) {
    await removeFiles(uploadedFiles.map((file) => file.path));
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({ message: error.message });
    }
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    return next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  return res.status(error.status || 500).json({ message: error.status ? error.message : 'Ocurrió un error interno.' });
});

async function start() {
  if (!process.env.MONGO_URI) {
    throw new Error('Configura MONGO_URI en server/.env antes de iniciar el servidor.');
  }

  await fs.mkdir(uploadsDirectory, { recursive: true });
  await fs.mkdir(temporaryUploadsDirectory, { recursive: true });
  await mongoose.connect(process.env.MONGO_URI);
  await releaseScheduledEvents();
  const scheduler = setInterval(() => {
    releaseScheduledEvents().catch((error) => {
      console.error('No se pudieron liberar los eventos programados:', error.message);
    });
  }, 5000);
  scheduler.unref();

  app.listen(port, () => {
    console.log(`Servidor funcionando en http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error('No se pudo iniciar el servidor:', error.message);
  process.exitCode = 1;
});

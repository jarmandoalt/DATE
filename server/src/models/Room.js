import mongoose from 'mongoose';

const contentBlockSchema = new mongoose.Schema({
  tipo: { type: String, enum: ['texto', 'foto'], required: true },
  texto: {
    type: String,
    trim: true,
    required() {
      return this.tipo === 'texto';
    }
  },
  foto: {
    type: String,
    required() {
      return this.tipo === 'foto';
    }
  }
});

const pushSubscriptionSchema = new mongoose.Schema({
  endpoint: { type: String, required: true, maxlength: 2048 },
  expirationTime: { type: Number, default: null },
  keys: {
    p256dh: { type: String, required: true, maxlength: 256 },
    auth: { type: String, required: true, maxlength: 256 }
  }
}, { _id: false });

const eventSchema = new mongoose.Schema(
  {
    tipo: { type: String, enum: ['mensaje', 'foto', 'lugar', 'pregunta', 'timer', 'momento'], required: true },
    orden: { type: Number, required: true, min: 1 },
    avanzarPor: { type: String, enum: ['invitado', 'anfitrion'], default: 'invitado' },
    contenido: { type: [contentBlockSchema], default: [] },
    mensaje: {
      type: String,
      trim: true,
      required() {
        return this.tipo === 'mensaje';
      }
    },
    foto: {
      type: String,
      required() {
        return this.tipo === 'foto';
      }
    },
    mensajeMomento: {
      type: String,
      trim: true,
      default: '',
      required() {
        return this.tipo === 'momento' && Boolean(this.momentoPublicadoEn);
      }
    },
    fotoMomento: {
      type: String,
      default: '',
      required() {
        return this.tipo === 'momento' && Boolean(this.momentoPublicadoEn);
      }
    },
    momentoPublicadoEn: { type: Date, default: null },
    marco: {
      type: String,
      enum: ['ninguno', 'corazon', 'polaroid', 'romantico'],
      default: 'ninguno',
      validate: {
        validator(value) {
          return this.tipo === 'foto' || value === 'ninguno';
        },
        message: 'Los marcos solo aplican a eventos de foto.'
      }
    },
    textoMarco: { type: String, trim: true, maxlength: 120, default: '' },
    inclinacion: { type: Number, min: -15, max: 15, default: 0, validate: Number.isInteger },
    titulo: { type: String, trim: true },
    direccion: {
      type: String,
      trim: true,
      required() {
        return this.tipo === 'lugar';
      }
    },
    hora: { type: String, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
    modoFinalizacion: {
      type: String,
      enum: ['solo_confirmacion', 'foto_whatsapp'],
      default: 'solo_confirmacion',
      validate: {
        validator(value) {
          return this.tipo === 'lugar' || value === 'solo_confirmacion';
        },
        message: 'La opción de foto por WhatsApp solo aplica a eventos de lugar.'
      }
    },
    modoEnvioWhatsApp: {
      type: String,
      enum: ['chat', 'camara'],
      default: 'chat',
      validate: {
        validator(value) {
          return this.tipo === 'lugar' || value === 'chat';
        },
        message: 'La forma de compartir por WhatsApp solo aplica a eventos de lugar.'
      }
    },
    pregunta: {
      type: String,
      trim: true,
      required() {
        return this.tipo === 'pregunta';
      }
    },
    opciones: {
      type: [{ type: String, trim: true }],
      default: [],
      validate: {
        validator(opciones) {
          return this.tipo !== 'pregunta' || (opciones.length >= 2 && opciones.every(Boolean));
        },
        message: 'Agrega al menos dos opciones de respuesta.'
      }
    },
    respuestaCorrecta: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator(value) {
          if (this.tipo !== 'pregunta' || !value) return true;
          return this.opciones.some((option) => (
            option.trim().toLocaleLowerCase('es') === value.trim().toLocaleLowerCase('es')
          ));
        },
        message: 'La respuesta correcta debe coincidir con una de las opciones.'
      }
    },
    esquivarRespuestaCorrecta: { type: Boolean, default: false },
    vecesEsquiva: {
      type: Number,
      min: 0,
      max: 20,
      default: 0,
      validate: {
        validator(value) {
          return this.tipo !== 'pregunta'
            || !this.esquivarRespuestaCorrecta
            || (Number.isSafeInteger(value) && value >= 1 && value <= 20);
        },
        message: 'Configura entre 1 y 20 veces para esquivar el clic.'
      }
    },
    vecesEsquivaRealizadas: { type: Number, min: 0, max: 20, default: 0 },
    mensajeRespuestaCorrecta: { type: String, trim: true, default: '', maxlength: 250 },
    mensajeRespuestaIncorrecta: { type: String, trim: true, default: '', maxlength: 250 },
    respuestaInvitado: { type: String, default: '' },
    timerConfigurarAnfitrion: {
      type: Boolean,
      default: false,
      validate: {
        validator(value) {
          return this.tipo === 'timer' || !value;
        },
        message: 'La configuración por el Anfitrión solo aplica a eventos timer.'
      }
    },
    timerModo: {
      type: String,
      enum: ['hora_llegada', 'duracion'],
      required() {
        return this.tipo === 'timer' && !this.timerConfigurarAnfitrion;
      }
    },
    fechaObjetivo: {
      type: Date,
      required() {
        return this.tipo === 'timer' && !this.timerConfigurarAnfitrion && this.timerModo === 'hora_llegada';
      }
    },
    duracionMinutos: {
      type: Number,
      min: 1,
      required() {
        return this.tipo === 'timer' && !this.timerConfigurarAnfitrion && this.timerModo === 'duracion';
      },
      validate: {
        validator(value) {
          return this.tipo !== 'timer'
            || this.timerModo !== 'duracion'
            || (
              Number.isSafeInteger(value)
              && Number.isFinite(new Date(Date.now() + value * 60_000).getTime())
            );
        },
        message: 'La duración debe ser un número entero de minutos mayor que cero.'
      }
    },
    evidencia: { type: String, default: '' },
    estado: { type: String, enum: ['pendiente', 'liberado', 'completado'], default: 'pendiente' },
    liberadoEn: { type: Date, default: null },
    completadoEn: { type: Date, default: null }
  }
);

const pageSchema = new mongoose.Schema({
  orden: { type: Number, required: true, min: 1 },
  avanzarPor: { type: String, enum: ['invitado', 'anfitrion'], required: true },
  eventos: { type: [eventSchema], default: [] }
});

const roomSchema = new mongoose.Schema(
  {
    codigoCompleto: { type: String, required: true, unique: true, sparse: true, trim: true, maxlength: 70 },
    codigo: { type: String, trim: true, uppercase: true, select: false },
    nombreAnfitrion: { type: String, required: true, trim: true },
    nombreInvitado: { type: String, required: true, trim: true },
    paletaFondo: {
      type: String,
      enum: ['rosa', 'lavanda', 'atardecer', 'cielo', 'menta', 'gris', 'grafito', 'negro'],
      default: 'rosa'
    },
    mensajeEspera: { type: String, trim: true, default: '' },
    whatsappPareja: { type: String, match: /^\+52\d{10}$/ },
    fechaInicio: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    modoInicio: { type: String, enum: ['hora_concreta', 'anfitrion'], required: true },
    horaInicio: {
      type: String,
      match: /^(?:[01]\d|2[0-3]):[0-5]\d$/,
      required() {
        return this.modoInicio === 'hora_concreta';
      }
    },
    programadaPara: {
      type: Date,
      required() {
        return this.modoInicio === 'hora_concreta';
      }
    },
    paginas: { type: [pageSchema], default: [] },
    eventos: { type: [eventSchema], default: [] },
    pushSubscriptions: { type: [pushSubscriptionSchema], default: [] },
    estado: { type: String, enum: ['activo', 'terminado'], default: 'activo' }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_document, room) {
        if (!room.codigoCompleto && room.codigo) {
          room.codigoCompleto = room.codigo;
        }
        delete room.codigo;
        delete room.pushSubscriptions;
        return room;
      }
    }
  }
);

roomSchema.pre('validate', function validateWhatsAppNumber() {
  const allEvents = [
    ...this.eventos,
    ...this.paginas.flatMap((page) => page.eventos)
  ];
  const needsWhatsApp = allEvents.some((event) => (
    event.tipo === 'lugar' && event.modoFinalizacion === 'foto_whatsapp'
  ));
  if (needsWhatsApp && !this.whatsappPareja) {
    this.invalidate('whatsappPareja', 'Agrega un número mexicano de 10 dígitos para compartir fotos por WhatsApp.');
  }
});

export default mongoose.model('Room', roomSchema);

# DATE

## Publicar el cliente en Cloudflare Workers

El cliente React/Vite se sirve como assets estáticos mediante un Cloudflare
Worker. El API de `server/` es una aplicación Express separada: debe desplegarse
en un servicio que ejecute Node.js y pueda conectarse a MongoDB. El Worker
reenvía `/manifest/:codigo` al API para entregar el manifest desde el mismo
origen que la aplicación.

### Build y despliegue del cliente

Desde `client/`, ejecuta `npm ci`, `npm run build` y `npx wrangler deploy`.
Inicia sesión con `npx wrangler login` si Wrangler lo solicita. El archivo
`client/wrangler.jsonc` publica `dist/` y configura la URL del API como
`API_URL`. Si cambias la URL del API, actualízala también en `client/src/api.js`
o define `VITE_API_URL` durante el build. No pongas secretos en variables
`VITE_*`.

La ruta `/cita/:codigo` abre la experiencia del Invitado; el manifest dinámico
se sirve por `/manifest/:codigo`. El API debe permitir el origen público del
Worker mediante `CLIENT_ORIGIN`.

### Desplegar y configurar el API

Despliega `server/` en un servicio Node.js compatible con Express. Usa
`server/` como directorio de la aplicación, instala con `npm ci` y arranca con
`npm start`. Configura estas variables en el servicio:

- `MONGO_URI`: conexión a una base de datos MongoDB accesible desde el servicio.
- `ADMIN_PASSWORD`: contraseña de administración.
- `JWT_SECRET`: secreto aleatorio largo para firmar las sesiones.
- `CLIENT_ORIGIN`: origen(es) permitido(s) por CORS, separados por comas. Por
  ejemplo: `https://mi-proyecto.workers.dev,https://www.midominio.com`.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT`: credenciales para
  Web Push. Genera un par desde `server/` con `npx web-push generate-vapid-keys`
  y guarda los valores como variables privadas del servicio (la clave pública
  se entrega al cliente mediante el API). Usa, por ejemplo,
  `VAPID_SUBJECT=mailto:tu-correo@example.com`.
- `PORT`: solo si el proveedor no lo configura automáticamente.

El Invitado debe pulsar **Activar notificaciones** y aceptar el permiso del
navegador. iPhone requiere iOS 16.4 o posterior y que la cita se haya agregado
a la pantalla de inicio. Se notifica al iniciar/liberar páginas o eventos y al
publicar un evento «En el momento».

El API sirve fotos desde `server/uploads/`. El almacenamiento local de algunos
proveedores se borra al reiniciar o volver a desplegar; para conservar las
fotos, usa un disco persistente en el host del API o migra los uploads a un
almacenamiento de objetos antes de producción.

### Verificación

Antes de publicar, desde `client/` ejecuta `npm ci` y `npm run build`. Comprueba
que el API desplegado responda en su URL y que su `CLIENT_ORIGIN` incluya el
origen exacto del Worker. Luego prueba la administración, una ruta de invitado
abierta directamente, la instalación de una cita y la carga de fotos.
S
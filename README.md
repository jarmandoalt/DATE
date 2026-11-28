# DATE

## Publicar el cliente en Cloudflare Pages

Cloudflare Pages publica el cliente React/Vite como sitio estático. El API de
`server/` es una aplicación Express separada: debe desplegarse en un servicio
que ejecute Node.js y pueda conectarse a MongoDB. Pages no ejecuta este servidor
ni conserva las fotos que actualmente se guardan en el disco del servidor.

### Configuración de Pages

1. Importa el repositorio en Cloudflare Pages y elige **Create a Pages project**.
2. Usa estos valores de build:
   - **Root directory:** `client`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Node.js version:** `20` o posterior
3. El cliente usa `https://date-08wb.onrender.com` para builds de producción y
   `http://localhost:5000` durante el desarrollo local. Si cambias la URL del
   API, define `VITE_API_URL` en **Settings → Environment variables**. Se
   incorpora al cliente durante el build; no pongas secretos en variables
   `VITE_*`.
4. Si defines `VITE_API_URL`, configúrala para **Production** y **Preview**
   según corresponda. Vuelve a desplegar después de cambiarla.
5. Si usas un dominio propio, agrégalo en Pages y también en la configuración
   del API descrita abajo.

`client/public/_redirects` envía las rutas de React Router a `index.html`, así
que enlaces como `/rooms/codigo/invitado` funcionan al abrirlos directamente.

### Desplegar y configurar el API

Despliega `server/` en un servicio Node.js compatible con Express. Usa
`server/` como directorio de la aplicación, instala con `npm ci` y arranca con
`npm start`. Configura estas variables en el servicio:

- `MONGO_URI`: conexión a una base de datos MongoDB accesible desde el servicio.
- `ADMIN_PASSWORD`: contraseña de administración.
- `JWT_SECRET`: secreto aleatorio largo para firmar las sesiones.
- `CLIENT_ORIGIN`: origen(es) permitido(s) por CORS, separados por comas. Por
  ejemplo: `https://mi-proyecto.pages.dev,https://www.midominio.com`.
- `PORT`: solo si el proveedor no lo configura automáticamente.

El API sirve fotos desde `server/uploads/`. El almacenamiento local de algunos
proveedores se borra al reiniciar o volver a desplegar; para conservar las
fotos, usa un disco persistente en el host del API o migra los uploads a un
almacenamiento de objetos antes de producción.

### Verificación

Antes de publicar, desde `client/` ejecuta `npm ci` y `npm run build`. Comprueba
que el API desplegado responda en su URL y que su `CLIENT_ORIGIN` incluya el
origen exacto de Pages. Luego prueba la administración, una ruta de invitado
abierta directamente y la carga de fotos.

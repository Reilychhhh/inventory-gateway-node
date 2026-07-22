# Inventory Gateway API

API REST multi-tenant para recibir, almacenar y consultar inventarios de software reportados por dispositivos.

La solución fue desarrollada con **NestJS, TypeScript, PostgreSQL, Prisma ORM, JWT, Argon2, Jest, Swagger y Docker Compose**. La ejecución recomendada se realiza completamente con Docker, por lo que no es necesario instalar Node.js, PostgreSQL ni Prisma en la computadora.

---

## 1. Objetivo

El sistema permite que diferentes empresas registren el inventario de sus equipos sin compartir información entre ellas.

Cada usuario inicia sesión dentro de un tenant. La API emite un JWT que incluye el identificador del tenant y utiliza ese valor para limitar todas las operaciones de lectura y escritura.

La aplicación permite:

- autenticar usuarios;
- registrar hostname, sistema operativo y software;
- actualizar inventarios existentes;
- consultar dispositivos y aplicaciones instaladas;
- impedir el acceso cruzado entre tenants;
- ejecutar PostgreSQL, migraciones, seed y API con Docker Compose;
- probar los endpoints desde Swagger;
- comprobar el estado de la aplicación mediante un health check.

---

## 2. Arquitectura

La aplicación utiliza una arquitectura modular basada en NestJS.

```text
Cliente
   │
   ├── POST /api/v1/auth/login
   │        ├── AuthController
   │        ├── AuthService
   │        ├── Argon2
   │        └── JWT con tenantId
   │
   ├── POST /api/v1/inventories
   │        ├── JwtAuthGuard
   │        ├── CurrentUser
   │        ├── InventoriesController
   │        ├── InventoriesService
   │        └── Transacción Prisma
   │
   └── GET /api/v1/devices
            ├── JwtAuthGuard
            ├── CurrentUser
            ├── DevicesController
            ├── DevicesService
            └── Consulta filtrada por tenantId
```

### Estructura principal

```text
src/
├── auth/                  # Login, JWT, guard y usuario autenticado
├── database/              # PrismaService y conexión a PostgreSQL
├── devices/               # Consulta paginada de equipos y software
├── inventories/           # Ingesta y reemplazo de inventarios
├── generated/prisma/      # Prisma Client generado
├── app.module.ts
└── main.ts

prisma/
├── migrations/            # Migraciones versionadas
├── schema.prisma          # Modelo relacional
└── seed.ts                # Tenants y usuarios demo
```

---

## 3. Tecnologías

| Tecnología | Uso dentro del proyecto |
|---|---|
| Node.js 22 | Runtime de la API dentro del contenedor |
| TypeScript | Lenguaje principal |
| NestJS | Framework backend |
| PostgreSQL 16 | Base de datos relacional |
| Prisma ORM 7 | Modelo, migraciones, seed y consultas |
| `@prisma/adapter-pg` | Integración entre Prisma y PostgreSQL |
| JWT | Autenticación e identificación del tenant |
| Argon2id | Protección de contraseñas |
| Jest y Supertest | Pruebas end-to-end |
| Swagger | Documentación y prueba interactiva |
| Docker | Construcción de la imagen de la API |
| Docker Compose | Ejecución coordinada de base, migraciones y API |

---

## 4. Seguridad multi-tenant

El aislamiento se implementa en varias capas.

### JWT con tenant

El token contiene:

```text
sub
tenantId
email
iss
aud
exp
```

### Tenant no controlado por el cliente

El cliente no envía `tenantId` en los endpoints protegidos. La API lo obtiene del usuario autenticado.

### Validación del token

El guard verifica:

- firma;
- algoritmo HS256;
- emisor;
- audiencia;
- expiración;
- existencia del usuario en PostgreSQL;
- coincidencia entre usuario y tenant.

### Filtros de base de datos

Todas las consultas y escrituras empresariales utilizan `tenantId`.

### Unicidad por tenant

```prisma
@@unique([tenantId, hostname])
```

Dos empresas pueden utilizar el mismo hostname sin compartir información.

### Validación de entradas

La aplicación utiliza:

```typescript
whitelist: true
forbidNonWhitelisted: true
transform: true
```

Una solicitud que intente incluir `tenantId` en el body es rechazada con `400 Bad Request`.

---

# 5. Ejecución con Docker

## 5.1 Requisito

Instalar y abrir **Docker Desktop**.

No es necesario instalar Node.js, PostgreSQL, Prisma ni dependencias npm en la computadora.

## 5.2 Abrir el proyecto

Descarga o clona el repositorio y abre una terminal en la carpeta raíz:

```text
inventory-gateway-node/
```

La raíz debe contener al menos:

```text
compose.yaml
Dockerfile
package.json
prisma.config.ts
.env.example
src/
prisma/
```

## 5.3 Crear el archivo de entorno

### Windows CMD

```cmd
copy .env.example .env
```

### Linux o macOS

```bash
cp .env.example .env
```

## 5.4 Generar un secreto JWT con Docker

Ejecuta:

```bash
docker run --rm node:22-bookworm-slim node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Copia el valor generado y reemplaza esta línea dentro de `.env`:

```env
JWT_SECRET=replace_with_a_long_random_secret
```

Debe quedar similar a:

```env
JWT_SECRET=VALOR_ALEATORIO_GENERADO
```

No publiques el archivo `.env`.

## 5.5 Validar la configuración

```bash
docker compose -f ./compose.yaml config --quiet
```

Si el comando no muestra errores, la estructura de Compose es válida.

## 5.6 Construir e iniciar el proyecto

### Windows CMD

```cmd
docker compose -f .\compose.yaml up --build -d
```

### Linux o macOS

```bash
docker compose -f ./compose.yaml up --build -d
```

Este comando realiza automáticamente lo siguiente:

1. Construye la imagen de la API.
2. Construye la imagen utilizada para migraciones.
3. Inicia PostgreSQL.
4. Espera a que PostgreSQL esté saludable.
5. Aplica las migraciones de Prisma.
6. Ejecuta el seed.
7. Inicia la API NestJS.
8. Comprueba el health check de la API.

La primera construcción puede tardar varios minutos.

## 5.7 Verificar los contenedores

```bash
docker compose -f ./compose.yaml ps -a
```

Estado esperado:

```text
db       Up (healthy)
migrate  Exited (0)
api      Up (healthy)
```

`migrate` en `Exited (0)` es correcto. Es un servicio temporal que termina después de aplicar las migraciones y ejecutar el seed.

## 5.8 Verificar el health check

```bash
curl http://localhost:3000/api/v1/health
```

Respuesta esperada:

```json
{"status":"ok"}
```

## 5.9 Abrir Swagger

Abre en el navegador:

```text
http://localhost:3000/api/docs
```

---

## 6. Ejecuciones posteriores

Después de construir las imágenes por primera vez, inicia el proyecto con:

```bash
docker compose -f ./compose.yaml up -d
```

No es necesario volver a ejecutar `--build` mientras no cambien el código, las dependencias, el Dockerfile o la configuración de construcción.

Para revisar el estado:

```bash
docker compose -f ./compose.yaml ps -a
```

No es necesario reiniciar la computadora.

Cuando Docker Desktop esté cerrado, solo debes abrirlo, esperar a que el motor esté listo y ejecutar nuevamente:

```bash
docker compose -f ./compose.yaml up -d
```

---

## 7. Credenciales de demostración

El seed crea dos tenants.

### Empresa A

```text
tenantSlug: empresa-a
email: admin@empresa-a.com
password: Demo123!
```

### Empresa B

```text
tenantSlug: empresa-b
email: admin@empresa-b.com
password: Demo123!
```

Estas credenciales son únicamente para evaluación y demostración.

---

## 8. Probar la API desde Swagger

### 8.1 Iniciar sesión

Abre la operación:

```text
POST /api/v1/auth/login
```

Utiliza:

```json
{
  "tenantSlug": "empresa-a",
  "email": "admin@empresa-a.com",
  "password": "Demo123!"
}
```

La respuesta incluye:

```json
{
  "accessToken": "<JWT>",
  "tokenType": "Bearer",
  "expiresIn": 3600
}
```

### 8.2 Autorizar las rutas protegidas

1. Copia el valor de `accessToken`.
2. Pulsa `Authorize`.
3. Pega el token.
4. Confirma la autorización.

### 8.3 Registrar un inventario

Abre:

```text
POST /api/v1/inventories
```

Body de ejemplo:

```json
{
  "hostname": "PC-001",
  "operatingSystem": "Windows 11 Pro",
  "software": [
    {
      "name": "Google Chrome",
      "version": "126.0",
      "publisher": "Google"
    },
    {
      "name": "Visual Studio Code",
      "version": "1.92",
      "publisher": "Microsoft"
    }
  ]
}
```

La API:

- crea el dispositivo si no existe;
- actualiza el dispositivo si ya existe dentro del tenant;
- elimina la lista anterior de software;
- guarda la nueva lista;
- ejecuta toda la operación dentro de una transacción.

### 8.4 Consultar dispositivos

Abre:

```text
GET /api/v1/devices?limit=50&offset=0
```

La respuesta contiene únicamente dispositivos y software del tenant autenticado.

### 8.5 Consultar al usuario autenticado

```text
GET /api/v1/auth/me
```

---

## 9. Endpoints

| Método | Endpoint | Protección | Descripción |
|---|---|---|---|
| GET | `/api/v1/health` | Pública | Estado de la API |
| POST | `/api/v1/auth/login` | Pública | Iniciar sesión |
| GET | `/api/v1/auth/me` | JWT | Consultar usuario autenticado |
| POST | `/api/v1/inventories` | JWT | Registrar o reemplazar inventario |
| GET | `/api/v1/devices` | JWT | Consultar dispositivos y software |

---

## 10. Servicios de Docker Compose

### `db`

Ejecuta PostgreSQL 16 y conserva la información en un volumen persistente.

### `migrate`

Aplica las migraciones y ejecuta el seed.

Finaliza automáticamente después de completar su trabajo.

Estado correcto:

```text
Exited (0)
```

### `api`

Ejecuta la aplicación NestJS y expone el puerto `3000`.

---

## 11. Comandos de operación

### Iniciar

```bash
docker compose -f ./compose.yaml up -d
```

### Reconstruir e iniciar

```bash
docker compose -f ./compose.yaml up --build -d
```

### Ver el estado

```bash
docker compose -f ./compose.yaml ps -a
```

### Ver logs de la API

```bash
docker compose -f ./compose.yaml logs api
```

### Ver logs de PostgreSQL

```bash
docker compose -f ./compose.yaml logs db
```

### Ver logs de migraciones

```bash
docker compose -f ./compose.yaml logs migrate
```

### Seguir logs de la API

```bash
docker compose -f ./compose.yaml logs -f api
```

### Detener y conservar los datos

```bash
docker compose -f ./compose.yaml down
```

### Detener y eliminar también los datos

```bash
docker compose -f ./compose.yaml down -v
```

Utiliza `down -v` únicamente cuando quieras borrar completamente la base de datos.

---

## 12. Solución de problemas

### La API no responde

```bash
docker compose -f ./compose.yaml ps -a
docker compose -f ./compose.yaml logs api
```

### PostgreSQL no inicia

```bash
docker compose -f ./compose.yaml logs db
```

### El servicio `migrate` está detenido

Si muestra:

```text
Exited (0)
```

no existe un error.

### El puerto 3000 está ocupado

Revisa los logs:

```bash
docker compose -f ./compose.yaml logs api
```

Detén el proceso o contenedor que ya esté utilizando el puerto.

### Existe un contenedor anterior con el mismo nombre

Revisa:

```bash
docker ps -a --filter "name=inventory_gateway"
```

Elimina únicamente el contenedor anterior que cause el conflicto:

```bash
docker rm -f inventory_gateway_db
```

Después inicia nuevamente:

```bash
docker compose -f ./compose.yaml up -d
```

### Docker Desktop estaba cerrado

Abre Docker Desktop, espera a que el motor esté listo y ejecuta:

```bash
docker compose -f ./compose.yaml up -d
```

No es necesario reiniciar la computadora.

---

## 13. Pruebas y validaciones realizadas

La suite end-to-end validada durante el desarrollo contiene siete casos:

- rechazo de rutas protegidas sin token;
- rechazo de credenciales incorrectas;
- rechazo de JWT manipulado;
- aislamiento entre tenants;
- mismo hostname en tenants diferentes;
- rechazo de `tenantId` enviado por el cliente;
- reemplazo de software durante una reingesta.

Resultado observado:

```text
Test Suites: 1 passed, 1 total
Tests:       7 passed, 7 total
Snapshots:   0 total
```

También se realizó una prueba manual con el mismo hostname:

```text
Empresa A → Windows 11 Pro
Empresa B → Ubuntu 24.04
```

Cada token consultó únicamente los datos de su propio tenant.

---

## 14. Archivos sensibles

No publiques:

- `.env`;
- secretos JWT;
- tokens;
- contraseñas reales;
- logs sensibles;
- respaldos de la base de datos.

Comprueba que `.env` esté ignorado:

```bash
git check-ignore .env
```

Comprueba que Git no lo esté rastreando:

```bash
git ls-files .env
```

El segundo comando no debe devolver resultados.

---

## 15. Validación final

Ejecuta:

```bash
docker compose -f ./compose.yaml up --build -d
docker compose -f ./compose.yaml ps -a
curl http://localhost:3000/api/v1/health
```

Resultados esperados:

```text
db: Up (healthy)
migrate: Exited (0)
api: Up (healthy)
health: {"status":"ok"}
```

Swagger debe estar disponible en:

```text
http://localhost:3000/api/docs
```

---

## 16. Uso de inteligencia artificial

La IA se utilizó como apoyo para:

- analizar requisitos;
- proponer estructuras;
- generar borradores;
- explicar conceptos;
- diagnosticar errores;
- preparar pruebas;
- mejorar documentación.

El desarrollador revisó, adaptó, ejecutó, corrigió y validó las propuestas.

La responsabilidad final sobre el código y la entrega corresponde al desarrollador.

El proceso se encuentra documentado en `PLANNING.md`.

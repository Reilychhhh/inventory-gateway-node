# Planificación y uso responsable de asistencia de IA

## 1. Objetivo

Desarrollar una API REST multi-tenant capaz de recibir inventarios de software enviados por equipos, almacenarlos en una base de datos relacional y permitir su consulta sin exponer información entre empresas.

La solución debía identificar de forma confiable al tenant autenticado, impedir que el cliente pudiera seleccionar manualmente una organización distinta y garantizar que todas las operaciones de lectura y escritura quedaran delimitadas por el `tenantId` incluido en el JWT.

El resultado esperado fue una aplicación:

- funcional;
- segura dentro del alcance de la prueba;
- reproducible;
- documentada;
- validada mediante pruebas manuales y automatizadas;
- ejecutable localmente o con Docker Compose.

Este documento resume la estrategia aplicada, las decisiones técnicas, el uso de inteligencia artificial, los errores relevantes y la evidencia utilizada para aceptar la solución.

---

## 2. Alcance funcional

El proyecto incluyó las siguientes capacidades:

- Autenticación de usuarios por tenant, correo y contraseña.
- Emisión de JWT con:
  - identificador de usuario;
  - `tenantId`;
  - correo;
  - emisor;
  - audiencia;
  - expiración.
- Validación de JWT mediante un guard de NestJS.
- Revalidación del usuario autenticado contra PostgreSQL.
- Endpoint protegido para registrar inventarios:
  - hostname;
  - sistema operativo;
  - lista de software.
- Creación del dispositivo durante la primera ingesta.
- Actualización del dispositivo durante ingestas posteriores.
- Sustitución completa y transaccional del software reportado.
- Endpoint protegido para consultar dispositivos y software.
- Paginación mediante `limit` y `offset`.
- Aislamiento de datos por tenant.
- Rechazo de propiedades no autorizadas como `tenantId`.
- Contraseñas protegidas mediante Argon2id.
- Migraciones versionadas con Prisma.
- Seed idempotente con dos tenants de demostración.
- Documentación interactiva mediante Swagger.
- Pruebas end-to-end con Jest y Supertest.
- Dockerfile multi-stage.
- Docker Compose con PostgreSQL, migraciones y API.
- Healthchecks para base de datos y aplicación.
- README, `.env.example` y documentación del uso de IA.

---

## 3. Plan de implementación

| Fase | Trabajo realizado | Criterio de aceptación |
|---|---|---|
| 1. Análisis del reto | Se separaron los requisitos en autenticación, persistencia, ingesta, consulta, seguridad, pruebas, Docker y documentación. | Todos los requisitos del correo debían quedar asociados con una implementación y una evidencia verificable. |
| 2. Diseño técnico | Se seleccionó NestJS, TypeScript, PostgreSQL, Prisma, JWT, Argon2, Jest, Supertest, Swagger y Docker. | El stack debía ser modular, compatible con Windows y reproducible mediante contenedores. |
| 3. Preparación del entorno | Se creó la aplicación NestJS, se configuró Docker Desktop, PostgreSQL, variables de entorno y health check. | La API base y PostgreSQL debían iniciar sin errores. |
| 4. Persistencia multi-tenant | Se diseñaron Tenant, User, Device y Software, incluyendo restricciones e índices por tenant. | Dos tenants debían poder utilizar el mismo hostname sin compartir registros. |
| 5. Autenticación | Se implementaron login, emisión JWT, guard, validación de claims y `/auth/me`. | Credenciales válidas debían emitir un token; solicitudes sin token o con token alterado debían devolver `401`. |
| 6. Ingesta | Se creó `POST /api/v1/inventories` con upsert de dispositivo y reemplazo transaccional de software. | La ingesta debía crear o actualizar datos únicamente dentro del tenant autenticado. |
| 7. Consulta | Se creó `GET /api/v1/devices` con paginación y software relacionado. | La respuesta debía contener exclusivamente datos del tenant autenticado. |
| 8. Seguridad y validación | Se configuró `ValidationPipe`, se rechazó `tenantId` en el body y se aplicaron filtros por tenant en Prisma. | No debía ser posible seleccionar otro tenant desde la solicitud. |
| 9. Pruebas | Se desarrollaron siete pruebas end-to-end y pruebas manuales con dos tenants. | La suite debía finalizar sin fallos y demostrar aislamiento real. |
| 10. Documentación | Se integró Swagger y se prepararon README, `.env.example` y PLANNING. | El evaluador debía poder entender y consumir la API sin revisar primero todo el código. |
| 11. Dockerización | Se creó un Dockerfile multi-stage y Compose con `db`, `migrate` y `api`. | La solución completa debía iniciar mediante un solo comando. |
| 12. Auditoría final | Se revisaron build, pruebas, healthchecks, secretos, rutas, logs y archivos de entrega. | Solo se aceptarían cambios que compilaran, funcionaran y conservaran el aislamiento multi-tenant. |

---

## 4. Decisiones técnicas

### 4.1 NestJS y TypeScript

Se eligió NestJS por su estructura modular y porque facilita la separación entre controladores, servicios, guards, decoradores y módulos.

TypeScript permitió detectar errores de tipos e imports antes de ejecutar la aplicación.

La organización principal quedó distribuida en:

- `auth`;
- `database`;
- `inventories`;
- `devices`;
- `test`;
- `prisma`.

Esta estructura permitió mantener la lógica HTTP separada de la lógica de negocio y del acceso a datos.

### 4.2 PostgreSQL y Prisma ORM

PostgreSQL fue seleccionado por tratarse de una base relacional adecuada para representar tenants, usuarios, dispositivos y software mediante claves, restricciones e índices.

Prisma se utilizó para:

- definir el modelo;
- generar migraciones;
- crear Prisma Client;
- ejecutar transacciones;
- realizar consultas tipadas;
- implementar el seed.

La combinación:

```prisma
@@unique([tenantId, hostname])
```

permite que dos empresas tengan un dispositivo con el mismo hostname sin considerarlo un duplicado global.

### 4.3 JWT con tenant

La autenticación utiliza JWT firmado mediante HS256.

El token contiene:

- `sub`;
- `tenantId`;
- `email`;
- `iss`;
- `aud`;
- `exp`.

El tenant utilizado por los endpoints protegidos se deriva exclusivamente del JWT validado. No se acepta desde el body.

El guard también vuelve a consultar al usuario en PostgreSQL antes de autorizar, evitando depender únicamente del contenido del token.

### 4.4 Aislamiento multi-tenant en varias capas

El aislamiento se implementó mediante defensa en profundidad:

- claim `tenantId` dentro del JWT;
- validación del token;
- revalidación del usuario;
- `CurrentUser`;
- filtros por `tenantId` en servicios Prisma;
- restricción única compuesta;
- relación compuesta entre software, dispositivo y tenant;
- pruebas con dos tenants independientes.

No se confió en una sola condición de aplicación.

### 4.5 Reingesta transaccional

La combinación `tenantId + hostname` identifica al dispositivo.

La operación de reingesta realiza:

1. upsert del dispositivo;
2. eliminación del software anterior;
3. inserción de la nueva lista.

Todo se ejecuta dentro de una transacción Prisma.

La decisión de reemplazar la lista evita conservar software que el agente ya no reporta.

### 4.6 Validación de entradas

Se configuró:

```typescript
whitelist: true
forbidNonWhitelisted: true
transform: true
```

Con esto, cualquier propiedad no declarada en los DTOs se rechaza.

El cliente no puede enviar `tenantId` dentro del inventario.

### 4.7 Paginación

La consulta de dispositivos utiliza:

- `limit` con valor predeterminado;
- máximo permitido de 100;
- `offset`.

Esta medida evita devolver cantidades ilimitadas de registros en una sola respuesta.

No se realizaron pruebas formales de carga, por lo que la mejora de rendimiento se limitó a paginación, índices y consultas delimitadas.

### 4.8 Docker multi-stage

El Dockerfile separa:

- dependencias de desarrollo;
- generación de Prisma Client;
- compilación;
- dependencias de producción;
- runtime.

La imagen final ejecuta la API como usuario `node`, no como root.

Docker Compose coordina:

```text
PostgreSQL saludable
        ↓
migraciones y seed
        ↓
API NestJS
        ↓
healthcheck de la API
```

### 4.9 Alternativas evaluadas

Durante la planeación se compararon conceptualmente NestJS, Express y Fastify.

Se mantuvo NestJS porque el reto requería:

- estructura;
- guards;
- validación;
- Swagger;
- pruebas integradas;
- separación por módulos.

No se implementó una segunda alternativa porque habría añadido complejidad sin aportar evidencia adicional al reto.

---

## 5. Uso de asistencia de IA

### 5.1 Modelo utilizado

El modelo utilizado como apoyo fue:

```text
OpenAI GPT-5.6 Thinking
```

### 5.2 Distribución aproximada de participación

La participación se describe de forma aproximada como:

```text
50 % trabajo, criterio y validación humana.
50 % asistencia de IA.
```

No representa una medición exacta de líneas de código.

La IA contribuyó principalmente en:

- análisis de requisitos;
- propuestas de arquitectura;
- borradores de código;
- explicaciones;
- diseño de pruebas;
- análisis de logs;
- diagnóstico de errores;
- documentación.

Mi participación incluyó:

- interpretar la prueba;
- elegir y aceptar el stack;
- crear y organizar archivos;
- copiar, adaptar e integrar propuestas;
- ejecutar comandos;
- detectar cuándo una propuesta no funcionaba;
- proporcionar logs reales;
- probar endpoints;
- validar datos en PostgreSQL;
- comprobar aislamiento;
- ejecutar pruebas;
- validar Docker;
- rotar secretos;
- decidir qué cambios conservar.

### 5.3 Criterio de aceptación de una propuesta

Ninguna salida de IA se consideró correcta de forma automática.

Cada propuesta debía pasar por:

1. lectura y revisión;
2. adaptación al proyecto;
3. compilación;
4. ejecución;
5. prueba funcional;
6. prueba negativa cuando correspondiera;
7. validación de seguridad;
8. verificación de que no introdujera regresiones.

Una solución solo se conservó cuando podía explicarse y existía evidencia de funcionamiento.

---

## 6. Prompts representativos

Los siguientes prompts representan de forma profesional las solicitudes utilizadas durante el desarrollo. Están redactados para mostrar contexto, restricciones y resultado esperado.

### 6.1 Planeación de la solución

> Actúa como arquitecto de backend. Analiza una prueba técnica que solicita una API REST multi-tenant para recibir inventarios de software, almacenarlos en PostgreSQL y permitir su consulta. Los endpoints deben protegerse con JWT y el token debe incluir `tenantId`. Divide el desarrollo en fases, identifica los principales riesgos de fuga de datos y define criterios de aceptación verificables. No generes todavía el proyecto completo.

### 6.2 Selección del stack

> Compara NestJS, Express y Fastify para implementar una API multi-tenant en Node.js con TypeScript. Considera modularidad, guards, validación, Swagger, integración con PostgreSQL, Prisma, Jest y Docker. Recomienda una opción adecuada para una prueba técnica ejecutada en Windows y explica por qué.

### 6.3 Diseño del modelo relacional

> Diseña un esquema Prisma con Tenant, User, Device y Software. Todos los datos empresariales deben estar asociados a `tenantId`. El hostname debe ser único solo dentro del tenant. Refuerza mediante relaciones y restricciones que el software no pueda vincularse con un dispositivo de otra organización.

### 6.4 Autenticación JWT

> Diseña un flujo de autenticación para NestJS donde el usuario inicie sesión con `tenantSlug`, email y contraseña. El JWT debe incluir `sub`, `tenantId` y `email`, además de issuer, audience y expiration. El guard debe limitar el algoritmo a HS256 y revalidar al usuario en PostgreSQL antes de autorizar.

### 6.5 Ingesta transaccional

> Implementa un caso de uso para `POST /inventories`. El body debe recibir hostname, sistema operativo y software, pero nunca `tenantId`. El tenant debe obtenerse del usuario autenticado. Realiza un upsert del dispositivo y reemplaza la lista de software dentro de una transacción Prisma.

### 6.6 Consulta paginada

> Implementa `GET /devices` con `limit` y `offset`. Aplica el mismo filtro `tenantId` al conteo y a la consulta. Devuelve dispositivos con software relacionado y evita incluir campos internos innecesarios.

### 6.7 Auditoría multi-tenant

> Revisa el flujo completo desde el JWT hasta PostgreSQL. Identifica cualquier consulta, actualización o eliminación que no esté delimitada por `tenantId`. Revisa también DTOs y relaciones. Propón una prueba con dos tenants que utilicen el mismo hostname y que demuestre ausencia de acceso cruzado.

### 6.8 Pruebas end-to-end

> Diseña una suite e2e con Jest y Supertest para comprobar: acceso sin token, credenciales incorrectas, JWT manipulado, aislamiento entre tenants, mismo hostname en tenants distintos, rechazo de `tenantId` en el body y reemplazo de software durante una reingesta. Los datos de prueba no deben afectar los tenants demo.

### 6.9 Docker completo

> Diseña un Dockerfile multi-stage para NestJS y Prisma y un `compose.yaml` con servicios `db`, `migrate` y `api`. PostgreSQL debe tener volumen y healthcheck. Las migraciones deben ejecutarse antes de iniciar la API. No copies `.env` dentro de la imagen y ejecuta el runtime como usuario no root.

### 6.10 Documentación de entrega

> Redacta un README basado únicamente en la implementación real. Incluye arquitectura, configuración, ejecución local, ejecución Docker, credenciales demo, endpoints, Swagger, pruebas, solución de problemas y advertencias sobre secretos. No inventes rutas ni resultados.

### 6.11 Error de Prisma Client

> Contexto: NestJS importa Prisma Client generado dentro de `src/generated/prisma`. El comportamiento esperado es que el cliente cargue durante desarrollo, build y pruebas. El resultado obtenido es `Cannot find module './internal/class.js'`. Revisa `moduleFormat`, extensiones generadas, archivos antiguos y compatibilidad con CommonJS. Entrega una corrección que pueda validarse con `prisma generate` y `npm run build`.

### 6.12 Error de Jest y runtime WASM

> Contexto: las siete pruebas e2e fallan antes de ejecutar aserciones. Se esperaba que NestJS iniciara dentro de Jest. El error obtenido es `A dynamic import callback was invoked without --experimental-vm-modules`. El entorno es Windows CMD y Prisma 7. Indica cómo modificar el script `test:e2e`, cómo verificar el comando efectivo y cómo confirmar que no es necesario ejecutar `start:dev`.

### 6.13 Error del runtime compilado

> Contexto: la aplicación funciona con TypeScript, pero después de `nest build` falla desde `dist`. El comportamiento esperado es que Prisma Client cargue como JavaScript compilado. El resultado obtenido es `MODULE_NOT_FOUND` desde `dist/src/generated/prisma/client.js`. Se requiere conservar compatibilidad con Jest. Propón una configuración separada para runtime y pruebas.

### 6.14 Error de Swagger

> Contexto: la API compila, pero se cierra antes de abrir el puerto 3000. El error observado es `Cannot access 'swagger_1' before initialization` al evaluar decoradores. Revisa el orden de imports en los controladores y entrega versiones donde `@nestjs/swagger` esté importado antes de cualquier decorador.

### 6.15 Dockerfile no encontrado

> Contexto: `docker compose up --build` intenta construir `api` y `migrate`. El comportamiento esperado es leer el Dockerfile de la raíz. El resultado obtenido es `failed to read dockerfile: open Dockerfile: no such file or directory`. Verifica nombre, extensión oculta de Windows, ubicación de Compose y contexto de build.

### 6.16 Contexto de Compose incorrecto

> Contexto: el Dockerfile existe dentro de `inventory-gateway-node`, pero `docker compose config` muestra que `build.context` apunta a la carpeta `PRUEBA TECNICA`. Explica por qué Compose está usando un archivo ubicado en la carpeta padre, cómo moverlo y cómo forzar el archivo correcto mediante `-f .\compose.yaml`.

### 6.17 `DATABASE_URL` durante el build

> Contexto: Docker ejecuta `npm ci`, copia los archivos y falla en `npx prisma generate`. El error es `PrismaConfigEnvError: Cannot resolve environment variable: DATABASE_URL`. Se requiere generar Prisma Client sin copiar `.env` ni conectarse a una base real. Propón una variable placeholder limitada al paso de build.

### 6.18 Conflicto de contenedor

> Contexto: las imágenes se construyeron, pero Compose no puede crear PostgreSQL. El error es `The container name "/inventory_gateway_db" is already in use`. La base utiliza un volumen persistente que no debe eliminarse. Indica cómo retirar solo el contenedor anterior y volver a iniciar la composición.

### 6.19 Reinicio de Windows

> Contexto: después de reiniciar la laptop, los archivos siguen en disco, pero la API no responde. Se esperaba recuperar el entorno sin reconstruir todo. Explica cómo iniciar Docker Desktop, levantar Compose en segundo plano, revisar `ps -a`, interpretar `Exited (0)` en `migrate` y validar health check y Swagger.

### 6.20 Secreto JWT expuesto

> Contexto: `docker compose config` imprimió el valor completo de `JWT_SECRET` en una salida compartida. El secreto debe considerarse comprometido. Indica cómo generar uno nuevo, actualizar `.env`, reiniciar los servicios, comprobar que `.env` esté ignorado y evitar volver a imprimir secretos.

---

## 7. Auditoría del código

La auditoría se realizó de forma incremental. No se esperó hasta el final para revisar toda la solución.

### 7.1 Lista de control

| Área | Comprobación realizada | Evidencia |
|---|---|---|
| Autenticación | Contraseña comparada con Argon2id | Servicio de autenticación y seed |
| JWT | Firma HS256, issuer, audience y expiración | Configuración JWT y guard |
| Usuario | Revalidación contra PostgreSQL | `JwtAuthGuard` |
| Tenant | `tenantId` obtenido del usuario autenticado | `CurrentUser` y controladores |
| DTOs | Rechazo de propiedades no declaradas | `ValidationPipe` y prueba e2e |
| Persistencia | Consultas y escrituras filtradas por tenant | Servicios de inventarios y dispositivos |
| Integridad | Unicidad compuesta por tenant y hostname | `schema.prisma` |
| Relaciones | Software asociado a dispositivo y tenant | Relación compuesta Prisma |
| Transacciones | Reingesta atómica | Servicio de inventarios |
| Paginación | `limit`, `offset` y máximo 100 | DTO de consulta |
| Errores HTTP | Respuestas 400 y 401 verificadas | Pruebas manuales y e2e |
| Secretos | `.env` excluido y secreto rotado | `.gitignore` y nueva variable |
| Docker | Runtime como usuario no root | Dockerfile |
| Operación | PostgreSQL y API con healthcheck | `compose.yaml` |
| Documentación | Swagger, README y PLANNING | Archivos de entrega |

### 7.2 Riesgos revisados

- JWT manipulado.
- Token sin tenant válido.
- Acceso horizontal entre tenants.
- Inyección de `tenantId` desde el cliente.
- Hostnames iguales entre organizaciones.
- Reingesta parcial.
- Software relacionado con otro tenant.
- Paginación sin límites.
- Secretos incluidos en Git o Docker.
- Aplicación ejecutada como root.
- Datos perdidos al eliminar volúmenes.
- Dependencias con vulnerabilidades moderadas.

### 7.3 Diferencia entre evidencia e inferencia

**Comprobado mediante ejecución:**

- login;
- JWT;
- `/auth/me`;
- ingesta;
- consulta;
- reingesta;
- aislamiento A/B;
- siete pruebas e2e;
- Swagger;
- Docker;
- healthchecks.

**Inferido por diseño, sin benchmark formal:**

- mejora de rendimiento por índices;
- beneficio del usuario no root;
- comportamiento bajo carga elevada.

**Pendiente antes de publicación:**

- confirmar archivos finales;
- comprobar que `.env` no esté versionado;
- revisar secretos;
- crear repositorio;
- invitar al evaluador.

---

## 8. Validación realizada

### 8.1 Compilación

```bash
npm run build
```

El criterio de aceptación fue finalizar sin errores de TypeScript ni imports incompatibles.

### 8.2 Pruebas automatizadas

```bash
npm run test:e2e
```

Resultado observado:

```text
Test Suites: 1 passed, 1 total
Tests:       7 passed, 7 total
Snapshots:   0 total
```

Casos aprobados:

1. Ruta protegida sin token.
2. Credenciales incorrectas.
3. JWT manipulado.
4. Tenant B no ve inventario de Tenant A.
5. Mismo hostname en tenants distintos.
6. `tenantId` enviado por el cliente.
7. Reingesta que reemplaza software.

### 8.3 Prueba manual de autenticación

Solicitud:

```http
POST /api/v1/auth/login
```

Body:

```json
{
  "tenantSlug": "empresa-a",
  "email": "admin@empresa-a.com",
  "password": "Demo123!"
}
```

Resultado observado:

- token emitido;
- esquema Bearer funcional;
- `/auth/me` autorizado.

### 8.4 Prueba manual de ingesta

Solicitud:

```http
POST /api/v1/inventories
Authorization: Bearer <JWT>
```

Body utilizado:

```json
{
  "hostname": "pc-reily-01",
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

Resultado observado:

- dispositivo almacenado;
- software relacionado;
- datos visibles desde el tenant correcto.

### 8.5 Prueba de aislamiento

Se registró el mismo hostname en dos tenants:

```text
Empresa A → Windows 11 Pro.
Empresa B → Ubuntu 24.04.
```

Resultado observado:

- el token de Empresa A solo mostró Windows;
- el token de Empresa B solo mostró Ubuntu;
- PostgreSQL conservó ambos registros.

### 8.6 Prueba de propiedades no autorizadas

Se envió `tenantId` dentro del body.

Resultado observado:

```text
400 Bad Request
```

### 8.7 Validación de Docker

Primera construcción:

```bash
docker compose -f ./compose.yaml up --build
```

Ejecución posterior:

```bash
docker compose -f ./compose.yaml up -d
```

Estado esperado y observado:

```text
db       Up (healthy)
migrate  Exited (0)
api      Up (healthy)
```

### 8.8 Health check

```bash
curl http://localhost:3000/api/v1/health
```

Respuesta:

```json
{"status":"ok"}
```

### 8.9 Swagger

URL:

```text
http://localhost:3000/api/docs
```

Se verificaron:

- login;
- autorización Bearer;
- ingesta;
- consulta.

### 8.10 Revisión previa al commit

Comandos definidos:

```bash
git check-ignore .env
git ls-files .env
```

Resultado esperado:

- el primer comando muestra `.env`;
- el segundo no devuelve resultados.

---

## 9. Evidencia y responsabilidad humana

La asistencia de IA permitió acelerar el análisis, la generación de alternativas, la explicación de conceptos y la resolución de errores.

Sin embargo, una respuesta generada por IA no se utilizó como evidencia de funcionamiento.

La aceptación de cada cambio dependió de:

- mi lectura del código;
- mi comprensión de la propuesta;
- la adaptación a los archivos reales;
- la compilación;
- la ejecución;
- la inspección de logs;
- las pruebas HTTP;
- las pruebas end-to-end;
- la revisión de PostgreSQL;
- la ejecución dentro de Docker.

Personalmente realicé la integración, ejecuté los comandos, detecté errores, compartí evidencia, apliqué correcciones y comprobé los resultados.

La IA no tuvo acceso autónomo al entorno ni tomó decisiones finales de publicación.

La responsabilidad final sobre:

- diseño;
- seguridad;
- código;
- secretos;
- validación;
- documentación;
- entrega;

corresponde al desarrollador.

Una prueba aprobada demuestra únicamente el comportamiento cubierto por dicha prueba y no garantiza la ausencia absoluta de vulnerabilidades.

---

## 10. Limitaciones y mejoras futuras

### Limitaciones actuales

- Los usuarios se crean mediante seed.
- No existe administración de tenants.
- No existe administración de usuarios.
- No hay recuperación de contraseña.
- No se implementó refresh token.
- No existe revocación de JWT.
- No se realizaron pruebas de carga.
- No se configuró observabilidad.
- No existe CI/CD.
- No se desplegó en nube.
- Swagger no está restringido por ambiente.
- Existen vulnerabilidades moderadas reportadas por npm que requieren revisión controlada.

### Mejoras de seguridad

- Rate limiting.
- Helmet.
- Configuración CORS explícita.
- Refresh tokens.
- Revocación de sesiones.
- Secret manager.
- Rotación periódica de secretos.
- Registro de eventos de autenticación.
- Bloqueo temporal por intentos fallidos.
- Desactivar Swagger en producción.

### Mejoras de rendimiento

- Paginación basada en cursor.
- Pruebas de carga.
- Índices basados en métricas reales.
- Procesamiento por lotes.
- Caché para consultas frecuentes.
- Separación de base de pruebas.

### Pruebas adicionales

- Token expirado.
- Issuer incorrecto.
- Audience incorrecta.
- Usuario inexistente o desactivado.
- Límites de paginación.
- Software vacío.
- Fallo dentro de la transacción.
- Migración desde base limpia.
- Pruebas en Linux.
- Pruebas de concurrencia.

### Posibles ampliaciones

- Agentes reales de recolección.
- API keys por dispositivo.
- Historial de inventarios.
- Consulta por software.
- Alertas por aplicaciones no autorizadas.
- Exportación de datos.
- Panel administrativo.
- Registro de auditoría.
- Métricas y alertas operativas.

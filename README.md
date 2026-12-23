<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

Backend API for agricultural management system built with [NestJS](https://github.com/nestjs/nest) framework.

### Features

- User authentication and management
- Cow (cattle) management with tracking
- Body Condition Score (BCS) tracking
- Cow ownership transfer history
- Data synchronization for offline-first mobile apps

### API Documentation

Once the application is running, you can access the interactive Swagger API documentation at:
- Local: `http://localhost:3000/api/docs`

## Project setup

```bash
$ pnpm install
```

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Sesión web con cookies httpOnly

Contrato para el cliente web. La app Android sigue usando `Authorization: Bearer` sin cambios.

| Endpoint | Comportamiento |
| --- | --- |
| `POST /api/auth/login` con header `X-Client: web` | Además del JSON de siempre, setea `odc_at` (JWT, httpOnly, Secure, SameSite=Lax, `Path=/`, max-age 1 h) y `odc_rt` (token opaco, httpOnly, Secure, SameSite=Lax, `Path=/api/auth`, 30 días). Sin el header no hay cookies. |
| `POST /api/auth/refresh` | Lee `odc_rt`, lo rota y setea cookies nuevas. `200 { success: true }`; `401` si es inválido, expirado o reutilizado (limpia las cookies). |
| `POST /api/auth/logout` | Con access token válido: revoca los refresh tokens, sube `tokenVersion` y borra ambas cookies. Con solo `odc_rt` válido (access vencido o ausente): revoca esa familia y borra las cookies. `401` si no hay credenciales válidas. |

- El refresh token se guarda hasheado (SHA-256) con rotación. Si se presenta un token ya rotado se considera robo y se revoca toda la familia. Ventana de gracia de 30 s: si un token recién rotado se presenta de nuevo (segunda pestaña), no se revoca nada y se emite un par hermano en la misma familia (una sola vez por token, solo si la familia no fue revocada por logout y su sucesor sigue vigente). Pasados los 30 s, reutilizar un token rotado revoca toda la familia.
- Cambiar la contraseña o hacer logout invalida también los refresh tokens.
- El JWT se acepta por `Authorization: Bearer` o por la cookie `odc_at` (gana el Bearer).
- **CSRF:** todo request que cambie estado (POST/PUT/PATCH/DELETE) autenticado solo por cookies (incluye `/auth/refresh` y `/auth/logout`) debe llevar `X-Requested-With: XMLHttpRequest`, si no responde `403`. Login, registro y recuperación de contraseña quedan exentos.
- CORS: `CORS_ORIGINS` con credenciales; se permiten los headers `X-Client` y `X-Requested-With`. Usá `fetch(..., { credentials: 'include' })`.
- `Secure` se activa solo con `NODE_ENV=production`; en desarrollo las cookies andan por http. Como son `SameSite=Lax`, la web y la API tienen que ser del mismo sitio (mismo dominio registrable).

## Refresh tokens para Android

Aditivo: sin el header `X-Client: android` todo funciona como antes (access token de 1 h, sin refresh).

| Endpoint | Comportamiento |
| --- | --- |
| `POST /api/auth/login` y `/register` con `X-Client: android` | Mismo JSON de siempre más `data.refreshToken` (opaco, 60 días, rotativo). No se setean cookies. |
| `POST /api/auth/refresh` con `X-Client: android` y body `{ "refreshToken": "..." }` | `200 { data: { accessToken, refreshToken } }`. Hay que guardar el nuevo `refreshToken` (el anterior queda gastado). `401` si es inválido, vencido, revocado o reutilizado. No requiere `X-Requested-With` (no hay credenciales ambientales). Límite: 30 req/min por IP. |
| `POST /api/auth/logout` con `X-Client: android` y body `{ "refreshToken": "..." }` | Revoca esa familia aunque el access token esté vencido. Con un Bearer válido además sube `tokenVersion` y revoca todas las familias, como hoy. |

- Mismo almacenamiento hasheado, familia, rotación, ventana de gracia de 30 s (un solo uso) y detección de reutilización que la sesión web. Cada vida del token se renueva en cada rotación (60 días desde el último uso).
- Un token solo sirve en el modo del cliente que lo recibió: un token web no se acepta en el body y viceversa.
- Cambiar o restablecer la contraseña y borrar la cuenta revocan todas las familias del usuario.
- Reintentos de red: si el cliente no llega a guardar la respuesta de un refresh, reenviar el mismo token dentro de los 30 s devuelve un par nuevo (una vez); pasado ese plazo hay que volver a iniciar sesión.

## Otros endpoints nuevos

- `POST /api/cows/:id/transfer` crea una solicitud `pending`; el destinatario la ve en `GET /api/cows/transfers/incoming` y la resuelve con `POST /api/cows/transfers/:id/accept|reject` (el dueño puede `cancel`). La vaca cambia de dueño solo al aceptar.
- `GET /api/user/me/export` devuelve perfil, vacas, análisis, vínculos y devoluciones del usuario (sin hashes ni datos privados de terceros).
- Un cron diario (3 AM) borra desafíos de recuperación de contraseña vencidos/usados y refresh tokens vencidos.
- Las caravanas son únicas por dueño (`userId`, `tagNumber`).

## Sentry

Se inicializa solo si `SENTRY_DSN` está definido. Variables: `SENTRY_ENVIRONMENT` (default `production`), `SENTRY_TRACES_SAMPLE_RATE` (default `0.1` en producción, `1.0` en el resto), `SENTRY_RELEASE` (default: contenido del archivo `REVISION` en la raíz, si existe). Se reportan errores no manejados y 5xx (cualquier excepción no-HTTP o con status >= 500 que atrape el filtro global) más trazas de performance. Se quitan headers `Authorization`/`Cookie`, cookies, bodies, query strings y datos de usuario (con `@sentry/nestjs` 11 la opción `sendDefaultPii` se reemplazó por `dataCollection`, que dejamos todo apagado).

## Tests e2e y CI

`pnpm test:e2e` corre contra un Postgres local descartable (arma el esquema con las migraciones reales; se niega a correr contra un host que no sea local).

```bash
docker run -d --rm --name odc-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=odc_e2e -p 5432:5432 postgres:17
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/odc_e2e pnpm test:e2e
```

Con `NODE_ENV=test` el rate limiting se desactiva. `.github/workflows/ci.yml` corre lint, tsc, tests unitarios, e2e (servicio `postgres:17`) y `docker build` en cada PR y push a `develop`/`main`. Para un Postgres local sin TLS usá `DATABASE_SSL_DISABLED=true` (solo se permite con host localhost).

## Deployment

The Docker image runs the pending migrations and then starts the API. If they fail, the database is left as it was, the log says `MIGRATIONS FAILED` and the API starts anyway: check the log after every deploy, and do not publish code that cannot work without its migration until that migration has run. Today only the metrics panel needs a pending migration (`AddMetrics`); signing in works without it. This only works if the platform uses the image's own start command. If it overrides it, run `node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js` before starting the API. Run a single instance while migrating.

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

---

## API Endpoints

### Authentication
- `POST /auth/login` - User login
- `POST /auth/register` - User registration
- `POST /auth/password-reset/request` - Request password recovery without revealing account existence
- `POST /auth/password-reset/verify` - Verify the six-digit challenge and obtain a one-use reset token
- `POST /auth/password-reset/confirm` - Change the password and revoke existing JWTs

Password recovery uses a PostgreSQL-backed cooldown and attempt counter as the
authoritative protection across replicas. HTTP throttling is in-memory per
instance; distributed deployments should add a shared Throttler storage. Set
`TRUST_PROXY_HOPS` to the exact reverse-proxy hop count (secure default `0`;
set `1` only when there is exactly one trusted proxy). The fixed response delay reduces timing
differences, but a durable email outbox is the recommended next step for
stronger timing uniformity and delivery retries.
Expired and consumed challenge rows should be removed by the deployment's
scheduled retention job.

### Users
- `GET /user` - Get the authenticated profile
- `GET /user/:id` - Get the profile only when `id` is the authenticated user
- `PUT /user` - Update the authenticated profile (account role is immutable)
- `DELETE /user/:id` - Delete only the authenticated profile

### Cows
- `GET /cows` - Get all cows for authenticated user
- `GET /cows/:id` - Get cow by ID
- `GET /cows/tag/:tagNumber` - Get cow by tag number
- `POST /cows` - Create new cow
- `PUT /cows/:id` - Update cow
- `DELETE /cows/:id` - Delete cow
- `POST /cows/synchronize` - Synchronize cows data (offline-first)
- `POST /cows/:id/transfer` - Transfer cow ownership
- `GET /cows/:id/history` - Get ownership history
- `POST /cows/:id/bcs` - Add body condition score
- `GET /cows/:id/bcs` - Get body condition score history
- `DELETE /cows/bcs/:bcsId` - Delete body condition score
- `PATCH /cows/bcs/:bcsId/override` - Override the effective score while preserving the model score
- `DELETE /cows/bcs/:bcsId/override` - Restore the immutable model score

### Professional access

- `POST /professional-access/requests` - Producer requests access by professional email
- `GET /professional-access` - Producer lists professional relationships
- `GET /professional-access/requests` - Professional lists pending requests
- `POST /professional-access/:id/accept` - Professional accepts a request
- `POST /professional-access/:id/reject` - Professional rejects a request
- `DELETE /professional-access/:id` - Producer revokes a relationship
- `GET /professional-access/clients` - Professional lists active clients
- `GET /professional-access/clients/:producerId/cows` - Read-only client cows and BCS results

### Professional reviews

- `POST /professional-reviews` - Professional creates a draft or published review for an accessible result
- `GET /professional-reviews` - Producer lists own published reviews; professional lists own authored reviews
- `PATCH /professional-reviews/:id` - Author edits or publishes a review
- `POST /professional-reviews/:id/apply-score` - Producer applies a published suggested score

### Metrics

- `POST /metrics/events` - Public. The website reports anonymous events (page views, clicks, contact form). No IP, user agent or account is stored
- `GET /metrics/summary?days=7|30|90` - Admins only. Website and account totals
- `GET /metrics/accounts?page=1&search=` - Admins only. Accounts with name, email and usage, newest first

Give access to the panel with `pnpm run admin:grant -- <email>`, or `node dist/scripts/admin-grant.js <email>` in production (`revoke` as second argument removes it).

### Early access

- `POST /early-access` - Public. The website form to try the app before its launch: `{ email, wantsToTest }`. Always answers 204
- `GET /early-access` - Admins only. Everyone who signed up, newest first
- `DELETE /early-access/:id` - Admins only. Removes a request (for example, when the person asks for it)

### Current tenancy boundary

Until farms are introduced as first-class tenants, each `producer` account represents one field/tenant. Cows and BCS results remain owned by that producer's `userId`. A veterinarian or professional can only read another producer's data through an `active` professional-access relationship. Access never transfers ownership and never enables edits to client cattle or results. All cross-account lookups return a not-found response when the relationship or ownership check fails.

### Cow Data Structure

```json
{
  "id": "uuid",
  "tagNumber": "string",
  "breed": "string (optional)",
  "weight": "number",
  "userId": "uuid",
  "bodyConditionScores": [],
  "createdAt": "timestamp",
  "updatedAt": "timestamp"
}
```

**Note**: The `breed` field was added to store the cattle breed/race (e.g., "Holstein", "Angus", "Jersey"). It's optional and supports up to 100 characters.

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from '@jest/globals';
import {
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';


describe('Inventory Gateway (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let tenantAId: string;
  let tenantBId: string;

  let tenantASlug: string;
  let tenantBSlug: string;

  let emailA: string;
  let emailB: string;

  let tokenA: string;
  let tokenB: string;

  const password = 'Testing123!';
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;

  beforeAll(async () => {
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();

    /*
     * La aplicación de prueba debe utilizar la misma configuración HTTP
     * que src/main.ts.
     */
    app.setGlobalPrefix('api/v1');

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();

    prisma = app.get(PrismaService);

    tenantASlug = `test-a-${suffix}`;
    tenantBSlug = `test-b-${suffix}`;

    emailA = `admin-a-${suffix}@test.local`;
    emailB = `admin-b-${suffix}@test.local`;

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const tenantA = await prisma.tenant.create({
      data: {
        name: `Test Empresa A ${suffix}`,
        slug: tenantASlug,
        users: {
          create: {
            email: emailA,
            passwordHash,
            isActive: true,
          },
        },
      },
    });

    const tenantB = await prisma.tenant.create({
      data: {
        name: `Test Empresa B ${suffix}`,
        slug: tenantBSlug,
        users: {
          create: {
            email: emailB,
            passwordHash,
            isActive: true,
          },
        },
      },
    });

    tenantAId = tenantA.id;
    tenantBId = tenantB.id;

    tokenA = await login(tenantASlug, emailA);
    tokenB = await login(tenantBSlug, emailB);
  });

  afterAll(async () => {
    /*
     * Solo eliminamos los tenants creados por esta ejecución.
     * Las relaciones Cascade limpian usuarios, dispositivos y software.
     */
    if (prisma && tenantAId && tenantBId) {
      await prisma.tenant.deleteMany({
        where: {
          id: {
            in: [tenantAId, tenantBId],
          },
        },
      });
    }

    if (app) {
      await app.close();
    }
  });

  async function login(
    tenantSlug: string,
    email: string,
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        tenantSlug,
        email,
        password,
      })
      .expect(200);

    return String(response.body.accessToken);
  }

  it('rechaza una ruta protegida sin token', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/devices')
      .expect(401);
  });

  it('rechaza credenciales incorrectas', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        tenantSlug: tenantASlug,
        email: emailA,
        password: 'ContraseñaIncorrecta123!',
      })
      .expect(401);
  });

  it('rechaza un token manipulado', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${tokenA}x`)
      .expect(401);
  });

  it('tenant B no puede ver un inventario registrado por tenant A', async () => {
    const hostname = `private-${suffix}`;

    await request(app.getHttpServer())
      .post('/api/v1/inventories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        hostname,
        operatingSystem: 'Windows 11 Pro',
        software: [
          {
            name: 'Google Chrome',
            version: '126.0',
            publisher: 'Google',
          },
        ],
      })
      .expect(201);

    const responseB = await request(app.getHttpServer())
      .get('/api/v1/devices?limit=100&offset=0')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const leakedDevice = responseB.body.items.find(
      (device: { hostname: string }) =>
        device.hostname === hostname,
    );

    expect(leakedDevice).toBeUndefined();
  });

  it('permite el mismo hostname en tenants diferentes sin mezclar datos', async () => {
    const hostname = `shared-${suffix}`;

    await request(app.getHttpServer())
      .post('/api/v1/inventories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        hostname,
        operatingSystem: 'Windows 11 Pro',
        software: [
          {
            name: 'Visual Studio Code',
            version: '1.92',
            publisher: 'Microsoft',
          },
        ],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventories')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        hostname,
        operatingSystem: 'Ubuntu 24.04',
        software: [
          {
            name: 'Mozilla Firefox',
            version: '128.0',
            publisher: 'Mozilla',
          },
        ],
      })
      .expect(201);

    const responseA = await request(app.getHttpServer())
      .get('/api/v1/devices?limit=100&offset=0')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const responseB = await request(app.getHttpServer())
      .get('/api/v1/devices?limit=100&offset=0')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const deviceA = responseA.body.items.find(
      (device: { hostname: string }) =>
        device.hostname === hostname,
    );

    const deviceB = responseB.body.items.find(
      (device: { hostname: string }) =>
        device.hostname === hostname,
    );

    expect(deviceA).toBeDefined();
    expect(deviceA.operatingSystem).toBe('Windows 11 Pro');
    expect(deviceA.software).toHaveLength(1);
    expect(deviceA.software[0].name).toBe(
      'Visual Studio Code',
    );

    expect(deviceB).toBeDefined();
    expect(deviceB.operatingSystem).toBe('Ubuntu 24.04');
    expect(deviceB.software).toHaveLength(1);
    expect(deviceB.software[0].name).toBe(
      'Mozilla Firefox',
    );
  });

  it('rechaza tenantId enviado en el body', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/inventories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        tenantId: tenantBId,
        hostname: `malicious-${suffix}`,
        operatingSystem: 'Windows 11',
        software: [],
      })
      .expect(400);
  });

  it('reemplaza el software anterior durante una reingesta', async () => {
    const hostname = `replace-${suffix}`;

    await request(app.getHttpServer())
      .post('/api/v1/inventories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        hostname,
        operatingSystem: 'Windows 10',
        software: [
          {
            name: 'Programa Antiguo A',
            version: '1.0',
          },
          {
            name: 'Programa Antiguo B',
            version: '2.0',
          },
        ],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        hostname,
        operatingSystem: 'Windows 11',
        software: [
          {
            name: 'Programa Nuevo',
            version: '3.0',
          },
        ],
      })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get('/api/v1/devices?limit=100&offset=0')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const device = response.body.items.find(
      (item: { hostname: string }) =>
        item.hostname === hostname,
    );

    expect(device).toBeDefined();
    expect(device.operatingSystem).toBe('Windows 11');
    expect(device.software).toHaveLength(1);
    expect(device.software[0].name).toBe(
      'Programa Nuevo',
    );
  });
});
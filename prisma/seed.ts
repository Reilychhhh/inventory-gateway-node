import 'dotenv/config';
import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value || value.trim() === '') {
    throw new Error(`${name} no está configurada`);
  }

  return value;
}

const connectionString = getRequiredEnv('DATABASE_URL');
const demoPassword = getRequiredEnv('DEMO_PASSWORD');

const adapter = new PrismaPg({
  connectionString,
});

const prisma = new PrismaClient({
  adapter,
});

async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

async function main(): Promise<void> {
  /*
   * Upsert permite ejecutar el seed varias veces:
   * - Si el registro existe, lo actualiza.
   * - Si no existe, lo crea.
   */

  const tenantA = await prisma.tenant.upsert({
    where: {
      slug: 'empresa-a',
    },
    update: {
      name: 'Empresa A',
    },
    create: {
      name: 'Empresa A',
      slug: 'empresa-a',
    },
  });

  const tenantB = await prisma.tenant.upsert({
    where: {
      slug: 'empresa-b',
    },
    update: {
      name: 'Empresa B',
    },
    create: {
      name: 'Empresa B',
      slug: 'empresa-b',
    },
  });

  /*
   * Se generan hashes separados aunque ambos usuarios tengan la misma
   * contraseña de demostración. Argon2 genera una sal aleatoria.
   */
  const passwordHashA = await hashPassword(demoPassword);
  const passwordHashB = await hashPassword(demoPassword);

  await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: tenantA.id,
        email: 'admin@empresa-a.com',
      },
    },
    update: {
      passwordHash: passwordHashA,
      isActive: true,
    },
    create: {
      tenantId: tenantA.id,
      email: 'admin@empresa-a.com',
      passwordHash: passwordHashA,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: tenantB.id,
        email: 'admin@empresa-b.com',
      },
    },
    update: {
      passwordHash: passwordHashB,
      isActive: true,
    },
    create: {
      tenantId: tenantB.id,
      email: 'admin@empresa-b.com',
      passwordHash: passwordHashB,
      isActive: true,
    },
  });

  console.log('Seed ejecutado correctamente.');
  console.log('');
  console.log('Empresa A:');
  console.log('  tenantSlug: empresa-a');
  console.log('  email: admin@empresa-a.com');
  console.log('');
  console.log('Empresa B:');
  console.log('  tenantSlug: empresa-b');
  console.log('  email: admin@empresa-b.com');
  console.log('');
  console.log('La contraseña se obtiene desde DEMO_PASSWORD.');
}

main()
  .catch((error: unknown) => {
    console.error('Error ejecutando el seed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
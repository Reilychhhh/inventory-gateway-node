import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { CreateInventoryDto } from './dto/create-inventory.dto';

export interface InventoryIngestionResult {
  id: string;
  hostname: string;
  operatingSystem: string;
  softwareCount: number;
  updatedAt: Date;
}

@Injectable()
export class InventoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async ingest(
    tenantId: string,
    dto: CreateInventoryDto,
  ): Promise<InventoryIngestionResult> {
    const device = await this.prisma.$transaction(async (tx) => {
      /*
       * La búsqueda utiliza tenantId + hostname.
       * Dos tenants pueden tener el mismo hostname sin compartir datos.
       */
      const savedDevice = await tx.device.upsert({
        where: {
          tenantId_hostname: {
            tenantId,
            hostname: dto.hostname,
          },
        },
        update: {
          operatingSystem: dto.operatingSystem,
        },
        create: {
          tenantId,
          hostname: dto.hostname,
          operatingSystem: dto.operatingSystem,
        },
        select: {
          id: true,
          hostname: true,
          operatingSystem: true,
          updatedAt: true,
        },
      });

      /*
       * Eliminamos únicamente el software del dispositivo y tenant
       * autenticados.
       */
      await tx.software.deleteMany({
        where: {
          tenantId,
          deviceId: savedDevice.id,
        },
      });

      if (dto.software.length > 0) {
        await tx.software.createMany({
          data: dto.software.map((item) => ({
            tenantId,
            deviceId: savedDevice.id,
            name: item.name,
            version: item.version ?? null,
            publisher: item.publisher ?? null,
          })),
        });
      }

      return savedDevice;
    });

    return {
      ...device,
      softwareCount: dto.software.length,
    };
  }
}
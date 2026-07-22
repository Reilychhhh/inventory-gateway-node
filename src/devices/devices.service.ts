import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { ListDevicesQueryDto } from './dto/list-devices-query.dto';

export interface SoftwareResponse {
  id: string;
  name: string;
  version: string | null;
  publisher: string | null;
}

export interface DeviceResponse {
  id: string;
  hostname: string;
  operatingSystem: string;
  createdAt: Date;
  updatedAt: Date;
  software: SoftwareResponse[];
}

export interface DeviceListResponse {
  items: DeviceResponse[];
  total: number;
  limit: number;
  offset: number;
}

@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    tenantId: string,
    query: ListDevicesQueryDto,
  ): Promise<DeviceListResponse> {
    const [total, items] = await this.prisma.$transaction([
      this.prisma.device.count({
        where: {
          tenantId,
        },
      }),

      this.prisma.device.findMany({
        where: {
          tenantId,
        },
        orderBy: {
          hostname: 'asc',
        },
        skip: query.offset,
        take: query.limit,
        select: {
          id: true,
          hostname: true,
          operatingSystem: true,
          createdAt: true,
          updatedAt: true,
          software: {
            orderBy: {
              name: 'asc',
            },
            select: {
              id: true,
              name: true,
              version: true,
              publisher: true,
            },
          },
        },
      }),
    ]);

    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }
}
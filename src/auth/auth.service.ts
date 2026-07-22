import {
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './interfaces/authenticated-user.interface';

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(dto: LoginDto): Promise<LoginResponse> {
    const tenant = await this.prisma.tenant.findUnique({
      where: {
        slug: dto.tenantSlug,
      },
      select: {
        id: true,
      },
    });

    /*
     * Se usa el mismo mensaje para tenant, usuario o contraseña incorrectos.
     * Así evitamos revelar qué parte de las credenciales existe.
     */
    if (!tenant) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const user = await this.prisma.user.findUnique({
      where: {
        tenantId_email: {
          tenantId: tenant.id,
          email: dto.email,
        },
      },
      select: {
        id: true,
        tenantId: true,
        email: true,
        passwordHash: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const validPassword = await argon2.verify(
      user.passwordHash,
      dto.password,
    );

    if (!validPassword) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const expiresIn = Number(
      this.getRequiredConfig('JWT_EXPIRES_IN_SECONDS'),
    );

    if (!Number.isInteger(expiresIn) || expiresIn <= 0) {
      throw new InternalServerErrorException(
        'JWT_EXPIRES_IN_SECONDS tiene una configuración inválida',
      );
    }

    const payload: JwtPayload = {
      sub: user.id,
      tenantId: user.tenantId,
      email: user.email,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.getRequiredConfig('JWT_SECRET'),
      algorithm: 'HS256',
      issuer: this.getRequiredConfig('JWT_ISSUER'),
      audience: this.getRequiredConfig('JWT_AUDIENCE'),
      expiresIn,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
    };
  }

  private getRequiredConfig(name: string): string {
    const value = this.configService.get<string>(name);

    if (!value || value.trim() === '') {
      throw new InternalServerErrorException(
        `${name} no está configurada`,
      );
    }

    return value;
  }
}
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../../database/prisma.service';
import {
  AuthenticatedUser,
  JwtPayload,
} from '../interfaces/authenticated-user.interface';

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();

    const token = this.extractBearerToken(request);

    if (!token) {
      throw new UnauthorizedException('Token requerido');
    }

    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.getRequiredConfig('JWT_SECRET'),
        algorithms: ['HS256'],
        issuer: this.getRequiredConfig('JWT_ISSUER'),
        audience: this.getRequiredConfig('JWT_AUDIENCE'),
      });
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.tenantId !== 'string' ||
      typeof payload.email !== 'string'
    ) {
      throw new UnauthorizedException('Token inválido');
    }

    /*
     * No confiamos únicamente en los datos del JWT.
     * Confirmamos que el usuario siga activo y pertenezca al tenant.
     */
    const user = await this.prisma.user.findFirst({
      where: {
        id: payload.sub,
        tenantId: payload.tenantId,
        email: payload.email,
        isActive: true,
      },
      select: {
        id: true,
        tenantId: true,
        email: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Usuario no autorizado');
    }

    request.user = user;

    return true;
  }

  private extractBearerToken(request: Request): string | undefined {
    const authorization = request.headers.authorization;

    if (!authorization) {
      return undefined;
    }

    const [type, token] = authorization.split(' ');

    if (type !== 'Bearer' || !token) {
      return undefined;
    }

    return token;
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
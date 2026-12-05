import type { Request } from 'express';

export type UserRole = 'recipient' | 'reception' | 'admin';

// Lo que el resto de la app ve de quien está autenticado (req.user), sea cual sea el proveedor.
export interface AuthPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
}

// Contrato común: cambiar de proveedor no toca servicios, rutas ni requireRole.
export interface AuthProvider {
  authenticate(req: Request): Promise<AuthPayload>;
}

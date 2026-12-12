import type { Request } from 'express';

// Lo que el resto de la app ve de quien está autenticado (req.user), venga el token del login
// local o, en el futuro, del de Microsoft.
// No lleva rol: solo hay uno (recepción) y el proveedor ya rechaza con 403 a quien no lo tiene.
export interface AuthPayload {
  sub: string;
  email: string;
  name: string;
}

// Contrato común: cambiar de proveedor no toca servicios ni rutas.
// Todo proveedor debe aplicar la misma regla de acceso: usuario existente, activo y de recepción.
export interface AuthProvider {
  authenticate(req: Request): Promise<AuthPayload>;
}

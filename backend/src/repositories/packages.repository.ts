import { prisma } from '../db.js'
import type { CreatePackageInput } from '../schemas/packages.schema.js'

// Qué datos devuelve la API de un paquete: el paquete + resumen del destinatario y la ubicación
// (sin password_hash ni otros campos internos de users).
const packageInclude = {
  owner: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  location: { select: { id: true, code: true } },
} as const

// Datos del alta (los del esquema zod) + el usuario de recepción que lo registra (req.user).
type CreateReceivedData = CreatePackageInput & { receptorId: number }

export const packagesRepository = {
  // Paquete por id o null si no existe.
  findById: (id: number) =>
    prisma.package.findUnique({ where: { id }, include: packageInclude }),

  // Crea el paquete. Quién lo recibió y cuándo queda en el propio paquete
  // (personal_receptor_id y received_at): no hay tabla de eventos.
  create: (data: CreateReceivedData) =>
    prisma.package.create({
      data: {
        ownerId: data.ownerId,
        locationId: data.locationId,
        trackingCode: data.trackingCode ?? null,
        sender: data.sender ?? null,
        personalReceptorId: data.receptorId,
        // status = stored y received_at = now() los pone la BD por defecto
      },
      include: packageInclude,
    }),
}

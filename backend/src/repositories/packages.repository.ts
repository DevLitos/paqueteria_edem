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

export const packagesRepository = {
  // Paquete por id o null si no existe.
  findById: (id: number) =>
    prisma.package.findUnique({ where: { id }, include: packageInclude }),

  // Crea el paquete y su código de recogida en una transacción: se guardan los dos o ninguno.
  // `tx` es el cliente que participa en la transacción. Solo se guarda el hash del código.
  createWithPickupCode: (
    data: CreatePackageInput & { receptorId: number },
    codeHash: string,
    expiresAt: Date,
  ) =>
    prisma.$transaction(async tx => {
      const created = await tx.package.create({
        data: {
          ownerId: data.ownerId,
          locationId: data.locationId,
          sender: data.sender ?? null,
          personalReceptorId: data.receptorId,
          // status = stored y received_at = now() los pone la BD por defecto
        },
      })
      await tx.pickupCode.create({
        data: { packageId: created.id, codeHash, expiresAt },
      })
      return tx.package.findUniqueOrThrow({
        where: { id: created.id },
        include: packageInclude,
      })
    }),

  // Para el reenvío: hace caducar los códigos vigentes y sin usar, y crea uno nuevo.
  replacePickupCode: (packageId: number, codeHash: string, expiresAt: Date) =>
    prisma.$transaction(async tx => {
      await tx.pickupCode.updateMany({
        where: { packageId, usedAt: null, expiresAt: { gt: new Date() } },
        data: { expiresAt: new Date() },
      })
      await tx.pickupCode.create({ data: { packageId, codeHash, expiresAt } })
    }),
}

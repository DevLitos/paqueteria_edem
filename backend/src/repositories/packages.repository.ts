import { prisma } from '../db.js'
import { ConflictError } from '../errors/app-error.js'
import type {
  CreatePackageInput,
  ListPackagesQuery,
  PackageSort,
} from '../schemas/packages.schema.js'

// Orden del listado según `sort`. Siempre con desempate por id: sin él, dos paquetes con la
// misma fecha podrían salir en páginas distintas o repetidos al paginar.
const LIST_ORDER_BY = {
  '-receivedAt': [{ receivedAt: 'desc' }, { id: 'desc' }],
  receivedAt: [{ receivedAt: 'asc' }, { id: 'asc' }],
} as const satisfies Record<PackageSort, object>

// Qué datos devuelve la API de un paquete: el paquete + resumen del destinatario y la ubicación
// (sin password_hash ni otros campos internos de users).
const packageInclude = {
  owner: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  location: { select: { id: true, code: true } },
} as const

// Detalle (GET /packages/:id): además, quién recibió y quién entregó (solo nombre) y el último
// aviso enviado. Se usa solo aquí para no cambiar las respuestas de POST /packages ni de verify-code.
const packageDetailInclude = {
  ...packageInclude,
  personalReceptor: { select: { firstName: true, lastName: true } },
  personalDeliveredBy: { select: { firstName: true, lastName: true } },
  emailNotifications: {
    orderBy: { id: 'desc' },
    take: 1,
    select: { status: true, sentAt: true },
  },
} as const

export const packagesRepository = {
  // Paquete por id o null si no existe.
  findById: (id: number) =>
    prisma.package.findUnique({ where: { id }, include: packageDetailInclude }),

  // Listado (GET /packages): una página de paquetes y el total con los mismos filtros, en la
  // misma transacción para que cuadren. Un filtro `undefined` no filtra.
  findMany: (
    filters: { status?: ListPackagesQuery['status']; ownerId?: number; id?: number },
    { skip, take, sort }: { skip: number; take: number; sort: PackageSort },
  ) => {
    const where = { status: filters.status, ownerId: filters.ownerId, id: filters.id }
    return prisma.$transaction([
      prisma.package.findMany({
        where,
        include: packageInclude, // destinatario y ubicación, sin datos internos de users
        orderBy: [...LIST_ORDER_BY[sort]],
        skip,
        take,
      }),
      prisma.package.count({ where }),
    ])
  },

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

  findUnusedPickupCode: (codeHash: string) =>
    prisma.pickupCode.findFirst({
      where: { codeHash, usedAt: null },
      include: { package: { include: packageInclude } },
    }),

  existsUsedPickupCode: async (codeHash: string) =>
    (await prisma.pickupCode.count({ where: { codeHash, usedAt: { not: null } } })) > 0,

  deliver: (codeId: number, packageId: number, deliveredById: number) =>
    prisma.$transaction(async tx => {
      const now = new Date()

      const code = await tx.pickupCode.updateMany({
        where: { id: codeId, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      })
      if (code.count === 0) throw new ConflictError('Pickup code already used')

      const pkg = await tx.package.updateMany({
        where: { id: packageId, status: 'stored' },
        data: { status: 'delivered', deliveredAt: now, personalDeliveredById: deliveredById },
      })
      if (pkg.count === 0) throw new ConflictError('Package already delivered')

      return { id: packageId, status: 'delivered' as const, deliveredAt: now }
    }),

  updateLocation: async (id: number, locationId: number) => {
    const { count } = await prisma.package.updateMany({
      where: { id, status: 'stored' },
      data: { locationId },
    })
    return count > 0
  },

  // Para el reenvío: hace caducar los códigos vigentes y sin usar, y crea uno nuevo.
  replacePickupCode: (packageId: number, codeHash: string, expiresAt: Date) =>
    prisma.$transaction(async tx => {
      // Bloquea el paquete: dos reenvíos a la vez se ejecutan en fila y solo queda un código vigente.
      await tx.$queryRaw`SELECT id FROM packages WHERE id = ${packageId} FOR UPDATE`
      await tx.pickupCode.updateMany({
        where: { packageId, usedAt: null, expiresAt: { gt: new Date() } },
        data: { expiresAt: new Date() },
      })
      await tx.pickupCode.create({ data: { packageId, codeHash, expiresAt } })
    }),
}

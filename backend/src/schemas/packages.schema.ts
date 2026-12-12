import { z } from 'zod'

// Los ids son `Int` de Postgres: un número mayor haría fallar a Prisma con un 500.
// Con este tope, la validación lo convierte en un 400.
export const MAX_INT4 = 2_147_483_647

// POST /packages: qué datos manda recepción al dar de alta un paquete.
export const createPackageSchema = z.object({
  ownerId: z.number().int().positive(), // destinatario (debe existir en users)
  locationId: z.number().int().positive(), // dónde se guarda (debe existir en locations)
  sender: z.string().trim().min(1).max(150).optional(), // remitente
})

// GET /packages/:id: el id llega como texto en la URL, se convierte a número entero positivo.
export const packageIdParamsSchema = z.object({
  id: z.coerce.number().int().positive().max(MAX_INT4),
})

export const updatePackageLocationSchema = z.strictObject({
  locationId: z.number().int().positive(),
})

export const pickupCodeSchema = z.object({
  code: z.string().regex(/^\d{7}$/),
})

// Tipo del body del alta, derivado del esquema.
export type CreatePackageInput = z.infer<typeof createPackageSchema>

// GET /packages: listado con filtros, orden y paginación. Todo llega como texto en la query;
// z.coerce lo convierte. Un parámetro repetido llega como array y falla (400).
// El front no debe enviar parámetros vacíos: "" se convierte en 0 y falla con positive().
export const PACKAGE_SORTS = ['-receivedAt', 'receivedAt'] as const

export const listPackagesQuerySchema = z.object({
  status: z.enum(['stored', 'delivered']).optional(),
  owner: z.coerce.number().int().positive().max(MAX_INT4).optional(), // id del destinatario
  search: z.coerce.number().int().positive().max(MAX_INT4).optional(), // id del paquete, sin "P-"
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20), // tope: nunca se devuelve todo
  sort: z.enum(PACKAGE_SORTS).default('-receivedAt'), // "-" = descendente
})

export type ListPackagesQuery = z.infer<typeof listPackagesQuerySchema>
export type PackageSort = ListPackagesQuery['sort']

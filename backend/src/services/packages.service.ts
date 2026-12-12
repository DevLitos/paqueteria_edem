import { ConflictError, GoneError, NotFoundError } from '../errors/app-error.js'
import { locationsRepository } from '../repositories/locations.repository.js'
import { packagesRepository } from '../repositories/packages.repository.js'
import { usersRepository } from '../repositories/users.repository.js'
import type {
  CreatePackageInput,
  ListPackagesQuery,
} from '../schemas/packages.schema.js'
import { notificationsService } from './notifications.service.js'
import {
  PICKUP_CODE_TTL_MS,
  generatePickupCode,
  hashPickupCode,
} from './pickup-code.js'

const MAX_ATTEMPTS = 3
const newExpiry = () => new Date(Date.now() + PICKUP_CODE_TTL_MS)
// P2002 = violación de unicidad: ese código ya existía, se genera otro.
const isUniqueViolation = (err: unknown) =>
  (err as { code?: string } | null)?.code === 'P2002'

async function checkPickupCode(code: string) {
  const codeHash = hashPickupCode(code)
  const found = await packagesRepository.findUnusedPickupCode(codeHash)

  if (!found) {
    if (await packagesRepository.existsUsedPickupCode(codeHash)) {
      throw new ConflictError('Package already delivered')
    }
    throw new NotFoundError('Pickup code')
  }
  if (found.package.status === 'delivered') {
    throw new ConflictError('Package already delivered')
  }
  if (found.expiresAt <= new Date()) throw new GoneError('Pickup code expired')

  return found
}

export const packagesService = {
  // POST /packages. `receptorId` = id del usuario autenticado (req.user.sub), que queda como
  // quien recibió el paquete.
  async create(input: CreatePackageInput, receptorId: number) {
    const owner = await usersRepository.findById(input.ownerId)
    if (!owner) throw new NotFoundError('Owner') // 404: el destinatario no existe

    const location = await locationsRepository.findById(input.locationId)
    if (!location) throw new NotFoundError('Location') // 404

    for (let attempt = 1; ; attempt++) {
      const code = generatePickupCode()
      try {
        const created = await packagesRepository.createWithPickupCode(
          { ...input, receptorId },
          hashPickupCode(code),
          newExpiry(),
        )
        // Tras el commit y sin await: el email no retrasa ni rompe la respuesta.
        void notificationsService.sendPickupCode(
          created.id,
          created.owner.email,
          code,
        )
        return created // el código NO se devuelve en la respuesta HTTP
      } catch (err) {
        if (isUniqueViolation(err) && attempt < MAX_ATTEMPTS) continue
        throw err
      }
    }
  },

  // GET /packages: una página del listado. Una página que no existe devuelve `items: []`.
  async list({ status, owner, search, page, pageSize, sort }: ListPackagesQuery) {
    const [items, total] = await packagesRepository.findMany(
      { status, ownerId: owner, id: search },
      { skip: (page - 1) * pageSize, take: pageSize, sort },
    )
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    }
  },

  // GET /packages/:id
  async getById(id: number) {
    const found = await packagesRepository.findById(id)
    if (!found) throw new NotFoundError('Package') // 404
    return found
  },

  async updateLocation(id: number, locationId: number) {
    if (!(await packagesRepository.findById(id))) throw new NotFoundError('Package')
    if (!(await locationsRepository.findById(locationId))) throw new NotFoundError('Location')
    if (!(await packagesRepository.updateLocation(id, locationId))) {
      throw new ConflictError('Package already delivered')
    }
    return this.getById(id)
  },

  async verifyCode(code: string) {
    const { package: pkg } = await checkPickupCode(code)
    return {
      id: pkg.id,
      receivedAt: pkg.receivedAt,
      owner: { firstName: pkg.owner.firstName, lastName: pkg.owner.lastName },
      location: pkg.location ? { code: pkg.location.code } : null,
    }
  },

  async deliver(code: string, deliveredById: number) {
    const found = await checkPickupCode(code)
    return packagesRepository.deliver(found.id, found.packageId, deliveredById)
  },

  // POST /packages/:id/resend-notification
  async resendNotification(id: number) {
    const pkg = await packagesRepository.findById(id)
    if (!pkg) throw new NotFoundError('Package')
    if (pkg.status === 'delivered') throw new ConflictError('Package already delivered')

    for (let attempt = 1; ; attempt++) {
      const code = generatePickupCode()
      try {
        await packagesRepository.replacePickupCode(
          id,
          hashPickupCode(code),
          newExpiry(),
        )
        void notificationsService.sendPickupCode(pkg.id, pkg.owner.email, code)
        return
      } catch (err) {
        if (isUniqueViolation(err) && attempt < MAX_ATTEMPTS) continue
        throw err
      }
    }
  },
}

import { ConflictError } from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import type { CreateUserInput } from '../schemas/users.schema.js'

const SEARCH_LIMIT = 10
const IMPORT_BATCH_SIZE = 100

export const usersService = {
  search(search = '') {
    const words = search.split(/\s+/).filter(Boolean)
    if (words.length === 0) return usersRepository.search([])
    return usersRepository.search(words, SEARCH_LIMIT)
  },

  async create(input: CreateUserInput) {
    if (await usersRepository.findByEmail(input.email)) {
      throw new ConflictError('User already exists')
    }
    return usersRepository.create(input)
  },

  async importMany(users: CreateUserInput[]) {
    const unique = new Map<string, CreateUserInput>()
    for (const user of users) if (!unique.has(user.email)) unique.set(user.email, user)
    const existing = await usersRepository.findExistingEmails([...unique.keys()])
    for (const { email } of existing) unique.delete(email.toLowerCase())

    const created = await usersRepository.createManyInBatches([...unique.values()], IMPORT_BATCH_SIZE)
    return { created, skipped: users.length - created }
  },
}

import { ConflictError } from '../errors/app-error.js'
import { usersRepository } from '../repositories/users.repository.js'
import type { CreateUserInput } from '../schemas/users.schema.js'

const SEARCH_LIMIT = 10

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
}

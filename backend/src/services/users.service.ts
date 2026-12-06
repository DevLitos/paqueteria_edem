import { usersRepository } from '../repositories/users.repository.js'

const SEARCH_LIMIT = 10

export const usersService = {
  search(search = '') {
    const words = search.split(/\s+/).filter(Boolean)
    if (words.length === 0) return usersRepository.search([])
    return usersRepository.search(words, SEARCH_LIMIT)
  },
}

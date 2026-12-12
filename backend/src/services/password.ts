import argon2 from 'argon2'

// Argon2id: recomendación actual de OWASP. argon2.hash genera la sal automáticamente.
export const hashPassword = (plain: string) =>
  argon2.hash(plain, { type: argon2.argon2id })

export const verifyPassword = (plain: string, hash: string) =>
  argon2.verify(hash, plain)

// Los destinatarios guardan "!" (sin contraseña). No es un hash Argon2 y argon2.verify
// lanzaría, así que antes de verificar se comprueba con esto.
export const isPasswordHash = (hash: string) => hash.startsWith('$argon2')

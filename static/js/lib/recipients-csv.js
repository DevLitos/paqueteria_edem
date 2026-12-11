const TYPES = { alumno: 'student', personal: 'staff', emprendedor: 'entrepreneur' }
export const IMPORT_CHUNK_SIZE = 500

function optional(value = '') {
  const text = value.trim()
  return text === '' ? undefined : text
}

export function parseRecipientsCsv(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  if (!lines[0].trim().toLowerCase().startsWith('nombre')) {
    return {
      users: [],
      errors: ['La primera línea debe ser la cabecera: nombre;apellidos;email;tipo;telefono'],
    }
  }
  const separator = lines[0].includes(';') ? ';' : ','
  const users = []
  const errors = []

  lines.slice(1).forEach((line, index) => {
    if (line.trim() === '') return
    const lineNumber = index + 2
    const [firstName = '', lastName, email = '', type = '', phone] = line.split(separator)
    const mappedType = TYPES[type.trim().toLowerCase()]

    if (firstName.trim() === '') errors.push(`Línea ${lineNumber}: falta el nombre.`)
    else if (!email.includes('@')) errors.push(`Línea ${lineNumber}: el email no es válido.`)
    else if (!mappedType) errors.push(`Línea ${lineNumber}: el tipo debe ser alumno, personal o emprendedor.`)
    else {
      users.push({
        firstName: firstName.trim(),
        lastName: optional(lastName),
        email: email.trim(),
        type: mappedType,
        phone: optional(phone),
      })
    }
  })

  return { users, errors }
}

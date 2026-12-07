export async function loadLocations(select) {
  const res = await fetch('/api/v1/locations')
  if (!res.ok) throw new Error(`Error al cargar ubicaciones (${res.status})`)
  const locations = await res.json()

  const placeholder = new Option('Elige una ubicación', '')
  placeholder.disabled = true
  placeholder.selected = true

  select.replaceChildren(
    placeholder,
    ...locations.map(location => new Option(location.code, String(location.id))),
  )
}

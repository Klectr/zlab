export function isImageCompanionText(plain: string, fileNames: Set<string>, uriList: string): boolean {
  const lines = plain.split(/\r?\n/).map((l) => l.trim()).filter((l) => !!l && !l.startsWith("#"))
  if (!lines.length) return false
  const names = new Set(Array.from(fileNames).map((n) => n.toLowerCase()))
  const uriPaths = new Set<string>()
  for (const raw of uriList.split(/\r?\n/)) {
    const uri = raw.trim()
    if (!uri.startsWith("file://")) continue
    let path = uri.slice("file://".length)
    if (!path.startsWith("/")) {
      const slash = path.indexOf("/")
      if (slash < 0) continue
      path = path.slice(slash)
    }
    let decoded = path
    try { decoded = decodeURIComponent(path) } catch { decoded = path }
    path = decoded
    uriPaths.add(path.toLowerCase())
    uriPaths.add(path.replace(/^\//, "").toLowerCase())
  }
  return lines.every((line) => {
    if (plainTextIsImageAddress(line, uriList)) return true
    const lower = line.toLowerCase()
    if (names.has(lower)) return true
    if (uriPaths.has(lower) || uriPaths.has(lower.replace(/\\/g, "/"))) return true
    if (/[/\\]/.test(line)) {
      const base = line.split(/[/\\]/).pop()?.toLowerCase() ?? ""
      if (base && names.has(base)) return true
    }
    return false
  })
}

export function plainTextIsImageAddress(plain: string, uriList: string): boolean {
  const trimmed = plain.trim()
  if (!trimmed) return false
  const firstUri = uriList.split(/\r?\n/).map((l) => l.trim()).find((l) => !!l && !l.startsWith("#")) ?? ""
  if (!/[\r\n]/.test(trimmed) && (trimmed === firstUri || /^(https?|data|blob):\S+$/i.test(trimmed))) return true
  const lines = plain.split(/\r?\n/).map((l) => l.trim()).filter((l) => !!l && !l.startsWith("#"))
  return lines.length > 0 && lines.every((l) => l.startsWith("file://") || /^(https?|data|blob|file):\S+$/i.test(l))
}

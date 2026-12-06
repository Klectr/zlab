export function createFileCompliantDateString() {
  const now = new Date()
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-")
  return `${now.toDateString().split(" ").join("_")}_${time}`
}

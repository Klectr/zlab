const BLOCK_TAGS = new Set(["DIV", "P", "LI", "PRE", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "TR", "TD", "TH", "DT", "DD", "ADDRESS", "ARTICLE", "ASIDE", "CAPTION", "DETAILS", "DL", "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "HEADER", "HGROUP", "HR", "MAIN", "NAV", "OL", "SECTION", "SUMMARY", "TABLE", "UL"])

export function residualTextFromHtml(html: string): string {
  const template = document.createElement("template")
  template.innerHTML = html.replace(/<img[\s/>][^>]*>/gi, "")
  let text = ""
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      text += node.textContent ?? ""
      return
    }
    if (node.nodeType !== 1) return
    const el = node as HTMLElement
    if (el.tagName === "BR") {
      text += "\n"
      return
    }
    const isBlock = BLOCK_TAGS.has(el.tagName)
    if (isBlock && text && !text.endsWith("\n")) text += "\n"
    node.childNodes.forEach(walk)
    if (isBlock && text && !text.endsWith("\n")) text += "\n"
  }
  template.content.childNodes.forEach(walk)
  return text.trim()
}

import { onMount, signal } from "kiru"
import notes, { NoteCardType } from "../signals/notes"
import { canvasDimentsion, focusedItem } from "../signals"
import { LayerEnum } from "../utils/enums"
import images, { ImageCardType } from "../signals/images"
import texts, { TextCardType } from "../signals/texts"
import { imageCardName, noteCardName } from "../utils/cardName"
import { activeDragChecks, activeDragDisarmers } from "../utils/activeDrag"

const _MAP_OFFSET = 20
const _MAP_SCALE_FACTOR = 10

function _scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
}

export function MiniMap() {
  const scrollX = signal(0)
  const scrollY = signal(0)
  const resizeTick = signal(0)
  let dragEnd: (() => void) | null = null

  function _disarmMinimapDrag() {
    if (dragEnd) dragEnd()
  }

  function _isMinimapDragArmed() {
    return dragEnd !== null
  }

  onMount(() => {
    function _handleScroll() {
      scrollX.value = window.scrollX
      scrollY.value = window.scrollY
    }
    function _handleResize() {
      resizeTick.value++
    }
    _handleScroll()
    window.addEventListener('scroll', _handleScroll)
    window.addEventListener('resize', _handleResize)
    activeDragDisarmers.add(_disarmMinimapDrag)
    activeDragChecks.add(_isMinimapDragArmed)
    window.addEventListener('blur', _disarmMinimapDrag)
    window.addEventListener('touchcancel', _disarmMinimapDrag)

    return () => {
      window.removeEventListener('scroll', _handleScroll)
      window.removeEventListener('resize', _handleResize)
      window.removeEventListener('blur', _disarmMinimapDrag)
      window.removeEventListener('touchcancel', _disarmMinimapDrag)
      activeDragDisarmers.delete(_disarmMinimapDrag)
      activeDragChecks.delete(_isMinimapDragArmed)
      _disarmMinimapDrag()
    }
  })

  return () => {
    void resizeTick.value
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight
    const scaleFactor = Math.max(
      _MAP_SCALE_FACTOR,
      canvasDimentsion.value.width / (viewportWidth / 2),
      canvasDimentsion.value.height / (viewportHeight / 2)
    )
    const width = canvasDimentsion.value.width / scaleFactor
    const height = canvasDimentsion.value.height / scaleFactor
    const innerWidth = Math.max(1, width - 2)
    const innerHeight = Math.max(1, height - 2)
    const scaleX = canvasDimentsion.value.width / innerWidth
    const scaleY = canvasDimentsion.value.height / innerHeight
    const xPos = Math.max(0, viewportWidth - width - _MAP_OFFSET)
    const yPos = Math.max(0, viewportHeight - height - _MAP_OFFSET)
    const indicatorWidth = Math.min(viewportWidth / scaleX, innerWidth)
    const indicatorHeight = Math.min(viewportHeight / scaleY, innerHeight)
    const indicatorTop = Math.max(0, Math.min(scrollY.value / scaleY, innerHeight - indicatorHeight))
    const indicatorLeft = Math.max(0, Math.min(scrollX.value / scaleX, innerWidth - indicatorWidth))

    return (
      <div
        id="minimap"
        role="region"
        aria-label="Minimap"
        onmousedown={(e: Kiru.MouseEvent<HTMLDivElement>) => {
          if (e.button !== 0) return
          if (e.target !== e.currentTarget) return
          const startFocusedItem = focusedItem.value
          focusedItem.value = null
          const mapEl = e.currentTarget
          const startScrollX = window.scrollX
          const startScrollY = window.scrollY
          function _navigate(clientX: number, clientY: number, behavior: ScrollBehavior) {
            const rect = mapEl.getBoundingClientRect()
            const vw = document.documentElement.clientWidth || window.innerWidth
            const vh = document.documentElement.clientHeight || window.innerHeight
            const sf = Math.max(
              _MAP_SCALE_FACTOR,
              canvasDimentsion.value.width / (vw / 2),
              canvasDimentsion.value.height / (vh / 2)
            )
            const liveScaleX = rect.width > 2
              ? canvasDimentsion.value.width / (rect.width - 2)
              : canvasDimentsion.value.width / Math.max(1, canvasDimentsion.value.width / sf - 2)
            const liveScaleY = rect.height > 2
              ? canvasDimentsion.value.height / (rect.height - 2)
              : canvasDimentsion.value.height / Math.max(1, canvasDimentsion.value.height / sf - 2)
            window.scrollTo({
              left: (clientX - rect.left - 1) * liveScaleX - vw / 2,
              top: (clientY - rect.top - 1) * liveScaleY - vh / 2,
              behavior
            })
          }
          _navigate(e.clientX, e.clientY, _scrollBehavior())
          function _handleMouseMove(ev: MouseEvent) {
            if ((ev.buttons & 1) === 0) {
              _handleMouseUp()
              return
            }
            _navigate(ev.clientX, ev.clientY, "auto")
          }
          function _handleDragEscape(ev: KeyboardEvent) {
            if (ev.key !== "Escape" || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return
            ev.preventDefault()
            ev.stopPropagation()
            window.scrollTo({ left: startScrollX, top: startScrollY, behavior: "auto" })
            focusedItem.value = startFocusedItem
            _handleMouseUp()
          }
          function _handleMouseUp(ev?: MouseEvent) {
            if (ev && ev.button !== 0 && ev.buttons !== 0) return
            dragEnd = null
            window.removeEventListener('mousemove', _handleMouseMove)
            window.removeEventListener('mouseup', _handleMouseUp)
            window.removeEventListener('keydown', _handleDragEscape, true)
          }
          dragEnd = () => _handleMouseUp()
          window.addEventListener('mousemove', _handleMouseMove)
          window.addEventListener('mouseup', _handleMouseUp)
          window.addEventListener('keydown', _handleDragEscape, true)
        }}
        className="dark:bg-[#ffffff11] bg-[#0001] fixed rounded border border-[#5c5c5c] touch-none"
        style={{
          width: `${width}px`,
          height: `${height}px`,
          translate: `${xPos}px ${yPos}px`,
          zIndex: `${LayerEnum.MINIMAP}`,
        }}>

        {Object.keys(notes.notes.value).map((noteKey: NoteCardType['id']) => {
          const note = notes.notes.value[noteKey]

          function _handleItemClick() {
            focusedItem.value = noteKey
            const vw = document.documentElement.clientWidth || window.innerWidth
            const vh = document.documentElement.clientHeight || window.innerHeight
            const newLeft = note.position.x - ((vw / 2) - (note.dimensions.w / 2))
            const newTop = note.position.y - ((vh / 2) - (note.dimensions.h / 2))
            window.scrollTo({
              left: newLeft,
              top: newTop,
              behavior: _scrollBehavior()
            })
          }

          const newWidth = note.dimensions.w / scaleX
          const newHeight = note.dimensions.h / scaleY
          const newTop = Math.max(0, Math.min(note.position.y / scaleY, innerHeight - newHeight))
          const newLeft = Math.max(0, Math.min(note.position.x / scaleX, innerWidth - newWidth))
          const newZIndex = focusedItem.value === noteKey ? LayerEnum.MINIMAP + 2 : LayerEnum.MINIMAP + 1

          return (
            <button type="button" data-minimap-card={noteKey} aria-current={focusedItem.value === noteKey ? "true" : undefined} aria-label={noteCardName(note.title, note.contents) ? `Scroll to note: ${noteCardName(note.title, note.contents)}` : "Scroll to note"} key={noteKey} className={"absolute bg-gray-500 hover:bg-blue-500 cursor-pointer border dark:border-gray-400 border-gray-400 rounded"}
              onclick={_handleItemClick}
              style={{
                width: `${newWidth}px`,
                height: `${newHeight}px`,
                top: `${newTop}px`,
                left: `${newLeft}px`,
                zIndex: `${newZIndex}`
              }}
            ></button>
          )
        })}


        {Object.keys(images.images.value).map((imageKey: ImageCardType['id']) => {
          const image = images.images.value[imageKey]

          function _handleItemClick() {
            focusedItem.value = imageKey
            const vw = document.documentElement.clientWidth || window.innerWidth
            const vh = document.documentElement.clientHeight || window.innerHeight
            const newLeft = image.position.x - ((vw / 2) - (image.dimensions.w / 2))
            const newTop = image.position.y - ((vh / 2) - (image.dimensions.h / 2))

            window.scrollTo({
              left: newLeft,
              top: newTop,
              behavior: _scrollBehavior()
            })
          }

          const newWidth = image.dimensions.w / scaleX
          const newHeight = image.dimensions.h / scaleY
          const newTop = Math.max(0, Math.min(image.position.y / scaleY, innerHeight - newHeight))
          const newLeft = Math.max(0, Math.min(image.position.x / scaleX, innerWidth - newWidth))
          const newZIndex = focusedItem.value === imageKey ? LayerEnum.MINIMAP + 2 : LayerEnum.MINIMAP + 1

          return (
            <button type="button" data-minimap-card={imageKey} aria-current={focusedItem.value === imageKey ? "true" : undefined} aria-label={imageCardName(image.title) ? `Scroll to image: ${imageCardName(image.title)}` : "Scroll to image"} key={imageKey} className={"absolute dark:bg-green-500 bg-green-700 dark:hover:bg-blue-500 hover:bg-blue-500 cursor-pointer border dark:border-green-500 border-green-500 rounded"}
              onclick={_handleItemClick}
              style={{
                width: `${newWidth}px`,
                height: `${newHeight}px`,
                top: `${newTop}px`,
                left: `${newLeft}px`,
                zIndex: `${newZIndex}`
              }}
            ></button>
          )
        })}


        {Object.keys(texts.texts.value).map((textKey: TextCardType['id']) => {
          const text = texts.texts.value[textKey]

          function _handleItemClick() {
            focusedItem.value = textKey
            const vw = document.documentElement.clientWidth || window.innerWidth
            const vh = document.documentElement.clientHeight || window.innerHeight
            window.scrollTo({
              left: text.position.x - ((vw / 2) - (text.dimensions.w / 2)),
              top: text.position.y - ((vh / 2) - (text.dimensions.h / 2)),
              behavior: _scrollBehavior()
            })
          }

          const newWidth = text.dimensions.w / scaleX
          const newHeight = text.dimensions.h / scaleY
          const newTop = Math.max(0, Math.min(text.position.y / scaleY, innerHeight - newHeight))
          const newLeft = Math.max(0, Math.min(text.position.x / scaleX, innerWidth - newWidth))
          const snippet = text.contents.replace(/\s+/g, " ").trim()
          const textLabel = snippet ? `Scroll to text item: ${snippet.slice(0, 40)}${snippet.length > 40 ? "…" : ""}` : "Scroll to text item"

          return (
            <button type="button" data-minimap-card={textKey} aria-current={focusedItem.value === textKey ? "true" : undefined} aria-label={textLabel} key={textKey} className={"bg-indigo-500 hover:bg-blue-500 cursor-pointer rounded border border-[#222] dark:border-indigo-300"}
              onclick={_handleItemClick}
              style={{
                position: 'absolute',
                width: `${newWidth}px`,
                height: `${newHeight}px`,
                top: `${newTop}px`,
                left: `${newLeft}px`,
                zIndex: `${focusedItem.value === textKey ? LayerEnum.MINIMAP + 2 : LayerEnum.MINIMAP + 1}`
              }}
            ></button>
          )
        })}

        <div
          className={'pointer-events-none absolute bg-blue-500/10 border border-blue-500 rounded'}
          style={{
            width: `${indicatorWidth}px`,
            height: `${indicatorHeight}px`,
            top: `${indicatorTop}px`,
            left: `${indicatorLeft}px`,
            zIndex: `${LayerEnum.MINIMAP * 1000}`,
          }}></div>
      </div >
    )
  }
}

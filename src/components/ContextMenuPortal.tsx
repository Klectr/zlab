import { effect, onMount, Portal, ref, signal, untrack, type Signal } from "kiru"
import { initMouseTracking, mouse } from "../utils/mouse"

const noopClick = () => {}

const iosNoopCounts = new Map<Element, number>()

function acquireIosNoop(el: Element) {
  const count = iosNoopCounts.get(el) ?? 0
  if (count === 0) el.addEventListener("click", noopClick)
  iosNoopCounts.set(el, count + 1)
}

function releaseIosNoop(el: Element) {
  const count = iosNoopCounts.get(el) ?? 0
  if (count <= 1) {
    iosNoopCounts.delete(el)
    el.removeEventListener("click", noopClick)
  } else {
    iosNoopCounts.set(el, count - 1)
  }
}

function eventMenuTriggerId(e: Event): string | null {
  const t = e.target as HTMLElement | null
  if (t && typeof t.closest === "function") {
    const el = t.closest("[data-menu-trigger]")
    if (el) return el.getAttribute("data-menu-trigger")
  }
  if (typeof e.composedPath === "function") {
    for (const n of e.composedPath()) {
      if (n instanceof Element && n.hasAttribute("data-menu-trigger"))
        return n.getAttribute("data-menu-trigger")
    }
  }
  return null
}

function eventHitsOwnMenuTrigger(e: Event, menuId: string | undefined): boolean {
  const id = eventMenuTriggerId(e)
  if (id === null) return false
  if (menuId === undefined) return true
  return id === menuId
}

const closeHandlers = new Set<() => void>()

const openPortals = new Set<Signal<boolean>>()

let lastMenuRestore: {
  menuId: string | undefined
  target: WeakRef<HTMLElement>
} | null = null
let lastMenuRestoreAt = 0

export function isAnyContextMenuOpen(): boolean {
  return openPortals.size > 0
}

const pendingItemFocus = new Map<string | undefined, "first" | "last">()

export function requestMenuItemFocus(
  menuId: string | undefined,
  which: "first" | "last"
) {
  pendingItemFocus.set(menuId, which)
}

interface ContextMenuPortalProps {
  children: JSX.Children
  open: Signal<boolean>
  closeAction: (() => void) | null | undefined
  label?: string
  menuId?: string
}

export function ContextMenuPortal({
  open,
  closeAction,
  menuId,
}: ContextMenuPortalProps) {
  initMouseTracking()
  let dismissedWithoutFocusRestore = false
  let pointerStartedOutside = true
  let pointerStartedInsideMenu = false
  const pos = signal({ x: 0, y: 0 })
  const ready = signal(false)
  const elRef = ref<HTMLDivElement>(null)
  const closeSelf = () => closeAction?.()

  onMount(() => {
    closeHandlers.add(closeSelf)
    function _handlePointerDown(e: PointerEvent) {
      if (eventHitsOwnMenuTrigger(e, menuId)) {
        pointerStartedOutside = true
        pointerStartedInsideMenu = false
        return
      }
      const el = elRef.current
      pointerStartedInsideMenu = !!el && e.composedPath().includes(el)
      pointerStartedOutside = !!el && !pointerStartedInsideMenu
      if (el && pointerStartedOutside) {
        dismissedWithoutFocusRestore = true
        closeAction?.()
      }
    }
    function _handleClickOutside(e: MouseEvent) {
      if (eventHitsOwnMenuTrigger(e, menuId)) return
      const el = elRef.current
      if (!el || e.target === el || e.composedPath().includes(el)) return
      if (e.detail === 0) pointerStartedOutside = true
      if (!pointerStartedOutside && !pointerStartedInsideMenu) {
        pointerStartedOutside = true
        return
      }
      pointerStartedInsideMenu = false
      dismissedWithoutFocusRestore = true
      closeAction?.()
    }
    function _handleContextMenuOutside(e: MouseEvent) {
      const el = elRef.current
      if (el && e.composedPath().includes(el)) {
        e.preventDefault()
        return
      }
      dismissedWithoutFocusRestore = true
      closeAction?.()
    }
    document.addEventListener("click", _handleClickOutside, {
      capture: true,
      passive: true,
    })
    document.addEventListener("contextmenu", _handleContextMenuOutside, {
      capture: true,
      passive: false,
    })
    document.addEventListener("pointerdown", _handlePointerDown, {
      passive: true,
    })
    const isIOS =
      /iP(ad|hone|od)/.test(window.navigator.userAgent) ||
      (window.navigator.maxTouchPoints > 2 &&
        /iPad|Macintosh/.test(window.navigator.userAgent))
    const iosNoopTargets: Element[] = isIOS
      ? [...Array.from(document.body.children), document.documentElement]
      : []
    iosNoopTargets.forEach(acquireIosNoop)
    return () => {
      iosNoopTargets.forEach(releaseIosNoop)
      closeHandlers.delete(closeSelf)
      openPortals.delete(open)
      document.removeEventListener("click", _handleClickOutside, {
        capture: true,
      })
      document.removeEventListener("contextmenu", _handleContextMenuOutside, {
        capture: true,
      })
      document.removeEventListener("pointerdown", _handlePointerDown)
    }
  })

  effect(() => {
    if (!open.value) {
      openPortals.delete(open)
      ready.value = false
      return
    }
    dismissedWithoutFocusRestore = false
    pointerStartedOutside = true
    pointerStartedInsideMenu = false
    const activeAtOpen = document.activeElement as HTMLElement | null
    const chainedRestore =
      !!lastMenuRestore &&
      lastMenuRestore.menuId !== menuId &&
      activeAtOpen === lastMenuRestore.target.deref() &&
      !!activeAtOpen?.closest?.("[data-menu-trigger]") &&
      Date.now() - lastMenuRestoreAt < 1000
    const previouslyFocused =
      activeAtOpen &&
      !activeAtOpen.closest?.("#context-menu-portal") &&
      !chainedRestore
        ? activeAtOpen
        : ((Array.from(document.querySelectorAll("[data-menu-trigger]")).find(
            (el) => el.getAttribute("data-menu-trigger") === menuId
          ) as HTMLElement | undefined) ?? activeAtOpen)
    openPortals.add(open)
    for (const close of [...closeHandlers]) {
      if (close !== closeSelf) close()
    }
    pos.value = untrack(() => ({
      x: Math.max(0, mouse.value.x),
      y: Math.max(0, mouse.value.y),
    }))
    function _handleMenuKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
        closeAction?.()
        e.stopImmediatePropagation()
        return
      }
      if (e.key === "Tab") {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        const el = elRef.current
        const active = document.activeElement as HTMLElement | null
        if (!el || !active || !el.contains(active)) return
        const items = Array.from(el.querySelectorAll("button"))
        const idx = items.indexOf(active as HTMLButtonElement)
        if (e.shiftKey) {
          if (idx > 0) {
            items[idx - 1].focus({ preventScroll: true })
            e.preventDefault()
            return
          }
        } else if (idx < 0 && items.length) {
          items[0].focus({ preventScroll: true })
          e.preventDefault()
          return
        } else if (idx >= 0 && idx < items.length - 1) {
          items[idx + 1].focus({ preventScroll: true })
          e.preventDefault()
          return
        }
        const trigger = Array.from(
          document.querySelectorAll("[data-menu-trigger]")
        ).find(
          (t) => t.getAttribute("data-menu-trigger") === menuId
        ) as HTMLElement | undefined
        closeAction?.()
        if (trigger) trigger.focus({ preventScroll: true })
        e.preventDefault()
        return
      }
      if (e.key === " " || e.key === "PageUp" || e.key === "PageDown") {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        const el = elRef.current
        const active = document.activeElement as HTMLElement | null
        if (!el || !active) return
        if (e.key === " " ? active === el : el.contains(active))
          e.preventDefault()
        return
      }
      if (
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp" &&
        e.key !== "Home" &&
        e.key !== "End"
      )
        return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      const el = elRef.current
      if (!el) return
      const active = document.activeElement as HTMLElement | null
      const inside = !!active && el.contains(active)
      if (!inside) {
        const triggerEl =
          active && typeof active.closest === "function"
            ? active.closest("[data-menu-trigger]")
            : null
        const onOwnTrigger =
          !!triggerEl &&
          (menuId === undefined ||
            triggerEl.getAttribute("data-menu-trigger") === menuId)
        const onBody = !active || active === document.body
        if (!onOwnTrigger && !onBody) return
      }
      const items = Array.from(el.querySelectorAll("button"))
      if (items.length === 0) return
      e.preventDefault()
      e.stopPropagation()
      const idx = inside ? items.indexOf(active as HTMLButtonElement) : -1
      let next: number
      if (e.key === "Home") next = 0
      else if (e.key === "End") next = items.length - 1
      else if (e.key === "ArrowDown")
        next = idx < 0 ? 0 : (idx + 1) % items.length
      else next = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length
      items[next].focus({ preventScroll: true })
    }
    function _noteDismissalFocus() {
      const el = elRef.current
      const active = document.activeElement as HTMLElement | null
      const activeInPortal =
        !!active &&
        (!!el?.contains(active) ||
          !!active.closest?.("#context-menu-portal"))
      if (!activeInPortal) dismissedWithoutFocusRestore = true
    }
    function _handleViewportChange() {
      _noteDismissalFocus()
      closeAction?.()
    }
    function _handleScroll(e: Event) {
      const el = elRef.current
      if (el && e.target instanceof Node && el.contains(e.target)) return
      _noteDismissalFocus()
      closeAction?.()
    }
    function _handleWheel(e: Event) {
      const el = elRef.current
      if (el && e.target instanceof Node && el.contains(e.target)) {
        e.preventDefault()
        return
      }
      _noteDismissalFocus()
      closeAction?.()
    }
    function _handleFocusIn(e: FocusEvent) {
      const el = elRef.current
      if (!el) return
      if (eventHitsOwnMenuTrigger(e, menuId)) return
      const target = e.target as HTMLElement | null
      if (target && el.contains(target)) return
      if (target?.closest?.("#context-menu-portal")) return
      closeAction?.()
    }
    document.addEventListener("keydown", _handleMenuKey)
    document.addEventListener("focusin", _handleFocusIn)
    window.addEventListener("scroll", _handleScroll, {
      capture: true,
      passive: true,
    })
    window.addEventListener("wheel", _handleWheel, {
      capture: true,
      passive: false,
    })
    window.addEventListener("resize", _handleViewportChange)
    window.addEventListener("blur", _handleViewportChange)
    const frame = requestAnimationFrame(() => {
      const el = elRef.current
      if (!el || !open.value) return
      el.focus({ preventScroll: true })
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) {
        ready.value = true
      } else {
        untrack(() => {
          const viewportWidth = document.documentElement.clientWidth || window.innerWidth
          const viewportHeight = document.documentElement.clientHeight || window.innerHeight
          const x = Math.max(0, Math.min(pos.value.x, Math.max(0, viewportWidth - rect.width)))
          const y = Math.max(0, Math.min(pos.value.y, Math.max(0, viewportHeight - rect.height)))
          if (x !== pos.value.x || y !== pos.value.y) pos.value = { x, y }
        })
        ready.value = true
      }
      const which = pendingItemFocus.get(menuId)
      if (which) {
        pendingItemFocus.delete(menuId)
        const items = Array.from(el.querySelectorAll("button"))
        const target = which === "first" ? items[0] : items[items.length - 1]
        if (target) target.focus({ preventScroll: true })
      }
    })
    return () => {
      openPortals.delete(open)
      pendingItemFocus.delete(menuId)
      document.removeEventListener("keydown", _handleMenuKey)
      document.removeEventListener("focusin", _handleFocusIn)
      window.removeEventListener("scroll", _handleScroll, {
        capture: true,
      })
      window.removeEventListener("wheel", _handleWheel, {
        capture: true,
      })
      window.removeEventListener("resize", _handleViewportChange)
      window.removeEventListener("blur", _handleViewportChange)
      cancelAnimationFrame(frame)
      const active = document.activeElement as HTMLElement | null
      const activeInPortal =
        !!active &&
        (!!elRef.current?.contains(active) ||
          !!active.closest?.("#context-menu-portal"))
      const activeIsBody = !active || active === document.body
      const skipRestore = dismissedWithoutFocusRestore
      dismissedWithoutFocusRestore = false
      if (
        !skipRestore &&
        previouslyFocused &&
        previouslyFocused !== active &&
        document.contains(previouslyFocused) &&
        !previouslyFocused.closest("#context-menu-portal") &&
        (activeInPortal || activeIsBody)
      ) {
        previouslyFocused.focus({ preventScroll: true })
        lastMenuRestore = { menuId, target: new WeakRef(previouslyFocused) }
        lastMenuRestoreAt = Date.now()
      }
    }
  })

  return ({ children, label, menuId: renderMenuId }: ContextMenuPortalProps) => {
    if (!open.value) return null

    return (
      <Portal
        container={() => document.querySelector("#context-menu-portal")!}
      >
        <div
          ref={elRef}
          id={renderMenuId}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          className="fixed z-10 select-none shadow-md rounded min-w-[150px]"
          style={{
            left: `${pos.value.x}px`,
            top: `${pos.value.y}px`,
            zIndex: `1000`,
            minWidth: "min(150px, 100%)",
            maxWidth: "100%",
            maxHeight: "100%",
            overflowX: "auto",
            overflowY: "auto",
            opacity: ready.value ? "1" : "0",
            pointerEvents: ready.value ? "auto" : "none",
          }}
        >
          {children}
        </div>
      </Portal>
    )
  }
}

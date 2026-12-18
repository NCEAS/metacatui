"use strict";

/**
 * Rotates the map's heading with a pointer drag while it is locked to a
 * top-down view: right-drag, or Ctrl+left-drag for a one-button mouse or
 * trackpad. Dragging to the right turns the map clockwise.
 * @module HeadingDrag
 * @classcategory Views/Maps/Export
 * @since 0.0.0
 */
define(["views/maps/export/constants"], (constants) => {
  const { EXPORT_HEADING_RAD_PER_PX } = constants;

  /**
   * The pointer gestures that rotate the heading. Each entry has a `matches`
   * function that takes the pointerdown event.
   * @type {object[]}
   */
  const BINDINGS = [
    { name: "right-drag", matches: (event) => event.button === 2 },
    {
      name: "ctrl-left-drag",
      matches: (event) => event.button === 0 && event.ctrlKey,
    },
  ];

  /**
   * Listen for the gestures in `BINDINGS` on the map and rotate its heading
   * while they are dragged. Also stops the context menu, which right-click
   * and Ctrl+click would otherwise open.
   * @param {ExportSurface} surface The map.
   * @param {object} [options] Options.
   * @param {function(): boolean} [options.isEnabled] Whether a drag may
   * start, e.g. false while the image is being created.
   * @returns {function(): void} Removes the listeners.
   */
  function bindHeadingDrag(surface, { isEnabled = () => true } = {}) {
    const el = surface.inputEl;
    const drag = { pointerId: null, x: 0 };

    const onDown = (event) => {
      if (!isEnabled() || drag.pointerId !== null) return;
      if (!BINDINGS.some((b) => b.matches(event))) return;
      drag.pointerId = event.pointerId;
      drag.x = event.clientX;
      try {
        el.setPointerCapture(event.pointerId);
      } catch (e) {
        // Pointer capture is optional.
      }
    };
    const onMove = (event) => {
      if (event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.x;
      drag.x = event.clientX;
      surface.rotateHeadingBy(-dx * EXPORT_HEADING_RAD_PER_PX);
    };
    const onUp = (event) => {
      if (event.pointerId !== drag.pointerId) return;
      drag.pointerId = null;
      try {
        el.releasePointerCapture(event.pointerId);
      } catch (e) {
        // The capture may already be released.
      }
    };
    const onContextMenu = (event) => event.preventDefault();

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("contextmenu", onContextMenu);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("contextmenu", onContextMenu);
    };
  }

  return { BINDINGS, bindHeadingDrag };
});

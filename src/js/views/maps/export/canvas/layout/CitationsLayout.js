"use strict";

/**
 * Pure layout math for the sources text below the frame.
 * @module CitationsLayout
 * @classcategory Views/Maps/Export/Canvas/Layout
 * @since 0.0.0
 */
define(["common/CanvasTextUtilities", "views/maps/export/constants"], (
  CanvasTextUtilities,
  constants,
) => {
  const { wrapText } = CanvasTextUtilities;
  const { STYLE } = constants;

  /**
   * Lays out the sources text, then the attribution, with the logo at the
   * bottom right.
   * @param {object} options Options.
   * @param {string[]} options.citations One string per source.
   * @param {number} options.width The band width.
   * @param {object} [options.style] The style.
   * @param {Function} options.measure The `measure` function.
   * @param {HTMLImageElement} [options.logo] The loaded logo, if any.
   * @param {string} [options.attribution] The text shown below the citations.
   * @returns {{title: (string|null), lines: string[],
   * attributionLines: string[], titleY: number, linesY: number,
   * attributionY: number, logo: ({image: HTMLImageElement, width: number,
   * height: number}|null), fontPx: number, lineHeight: number,
   * padding: number, height: number}|null} The layout, or null when there is
   * nothing to show.
   */
  function layoutCitations({
    citations,
    width,
    style = STYLE,
    measure,
    logo = null,
    attribution = "",
  }) {
    const C = style.citations;
    const hasCitations = !!citations?.length;
    const hasLogo = !!(logo?.naturalWidth && logo?.naturalHeight);
    if (!hasCitations && !attribution && !hasLogo) return null;

    const innerWidth = width - 2 * C.padding;
    let logoLayout = null;
    if (hasLogo) {
      const aspect = logo.naturalWidth / logo.naturalHeight;
      // A wide logo is scaled down so that it leaves room for the text and
      // stays inside the band.
      const maxLogoWidth =
        hasCitations || attribution
          ? (innerWidth - C.padding) * C.logoMaxWidthShare
          : innerWidth;
      const logoWidth = Math.max(
        0,
        Math.min(C.logoHeight * aspect, maxLogoWidth),
      );
      logoLayout = {
        image: logo,
        width: logoWidth,
        height: logoWidth / aspect,
      };
    }
    const textWidth =
      innerWidth - (logoLayout ? logoLayout.width + C.padding : 0);
    const maxWidth = Math.max(textWidth, C.fontPx * 4);
    const wrap = (text) =>
      wrapText(text, maxWidth, (t) => measure(t, C.fontPx, false));
    const lineHeight = C.fontPx * C.lineHeight;

    const lines = hasCitations ? wrap(citations.join("  \u2022  ")) : [];
    const attributionLines = attribution ? wrap(attribution) : [];
    const citationsHeight = hasCitations ? (lines.length + 1) * lineHeight : 0;
    const gap = hasCitations && attributionLines.length ? C.attributionGap : 0;
    const textHeight =
      citationsHeight + gap + attributionLines.length * lineHeight;

    return {
      title: hasCitations ? C.title : null,
      lines,
      attributionLines,
      titleY: C.padding,
      linesY: C.padding + lineHeight,
      attributionY: C.padding + citationsHeight + gap,
      logo: logoLayout,
      fontPx: C.fontPx,
      lineHeight,
      padding: C.padding,
      height: Math.max(textHeight, logoLayout?.height ?? 0) + 2 * C.padding,
    };
  }

  return { layoutCitations };
});

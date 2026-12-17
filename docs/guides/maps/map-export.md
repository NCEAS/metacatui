---
layout: guide
title: Map export
id: map-export
toc: true
---

The map export tool lets users download a PNG of the [Cesium map]({{site.url}}/guides/maps/cesium) they are looking at. The image includes a legend, scale bar, north arrow, and a band of data citations below the map. This guide describes how to enable and customize the tool.

## Enabling the tool

The tool is off by default. Set `showExportMap` to `true` in the map configuration. The map toolbar and layer list must also be shown, because the **Export Map** link lives in the toolbar and the export panel is docked beneath the layer list.

```json
{
  "showToolbar": true,
  "showLayerList": true,
  "showExportMap": true
}
```

- For a portal, set these in the `mapConfig` option of the visualization section.
- For the Catalog Search, set them in the map config in your theme's configuration file. See the [Catalog Search View Guide]({{site.url}}/guides/catalog-view-config).

`enableCesium` must be `true` in your configuration file. See [Enabling Cesium]({{site.url}}/guides/maps/cesium#enabling-cesium).

Complete documentation for the option is in the [API docs `MapConfig` section]({{site.url}}/docs/MapConfig).

## Using the tool

An **Export Map** link appears in the map toolbar, below **Download Partial Data**. Selecting it opens an export panel and draws a dashed frame over the map. Only what is inside the frame is saved. The camera is locked to a top-down view, and users can pan, zoom and rotate the map. **Save PNG** downloads a file named `map-export-YYYYMMDD-HHMMSS.png`, rendered at up to twice the on-screen resolution. The panel then stays open with the file name and a **Download it again** link, in case the browser blocked the download. Pressing Escape or selecting the panel's close (X) button leaves export mode.

## Scale bar and North arrow
The scale bar is measured near its own position and the north arrow follows the camera heading, so both may only be accurate for part of the export frame. In wide or polar views, scale and north vary across the image (with a pole in view, north points toward it from every side). If the map is zoomed out far enough to show outer space, the scale bar is hidden. 

## Data citations

The band below the map lists the sources of the visible layers. Each citation comes from the layer's `attribution` in the map config. If a layer has no `attribution`, the imagery provider's own credit is used. Layers with identical text are grouped together.

Set `attribution` on each layer to control the citation text:

```json
{
  "layers": [
    {
      "label": "Permafrost extent",
      "type": "WebMapTileServiceImageryProvider",
      "attribution": "Example Lab (2024)",
      "cesiumOptions": { "url": "https://example.org/wmts" }
    }
  ]
}
```

## Attribution and logo

The citations band ends with an attribution line, below the last citation, and a logo at its bottom right. Both are sourced dynamically from the repository and portal, not from the map config:

- The attribution names the repository (`repositoryName` in your configuration file) and, for a portal map, the portal and its URL. It is left out when `repositoryName` is not set.
- The logo is the portal's logo. Maps outside a portal have no logo.

The logo is drawn into the image, so it must be served with CORS headers (`Access-Control-Allow-Origin`) when it is on a different origin from MetacatUI. If the logo cannot be loaded, the export is still created without it.

## Troubleshooting

- **No Export Map link:** check that `showExportMap`, `showToolbar` and `showLayerList` are all `true`.
- **The file did not download:** some browsers block downloads that a page starts by itself, or ask for permission first. Select **Download it again** in the export panel, and allow downloads from the site if the browser asks.
- **The scale bar is missing from the image:** the scale cannot be determined when the frame does not show the ground, for example when it shows space. Zoom in and try again.
- **A warning says parts of the image may be missing:** the map was still loading data when the time limit was reached. The file is still downloaded. Wait for the layers to finish loading and save again.
- **A warning says some layers could not be loaded:** a layer that is switched on, or the terrain, failed to load, so it is missing from the image, although it may still be listed in the legend or citations. Check the layer's error in the layer list, fix its configuration or source, and save again.
- **The logo is missing from the image:** check that the portal has a logo, and that the logo's server sends CORS headers.
- **The resolution is lower than expected:** the output is limited by the device's graphics memory. The export panel shows the size that will be produced.
- **Credits from the on-screen map are missing:** credits shown only in the page (for example Google's) are not captured. Add an `attribution` to the layer instead.

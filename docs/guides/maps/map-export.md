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

An **Export Map** link appears in the map toolbar, below **Download**. Selecting it opens an export panel and draws a dashed frame over the map. Only what is inside the frame is saved. The camera is locked to a top-down view, and users can pan, zoom and rotate the map. **Save PNG** downloads a file named `map-export-YYYYMMDD-HHMMSS.png`, rendered at up to twice the on-screen resolution. Pressing Escape or selecting **Cancel** leaves export mode.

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

Every export has an attribution line below the last citation, and a logo at the bottom right of the citations band. By default these are for the Permafrost Discovery Gateway. They are not part of the map config. To change them, edit these constants in [constants.js](https://github.com/NCEAS/metacatui/blob/develop/src/js/views/maps/export/constants.js):

| Constant | Description |
| -------- | ----------- |
| `EXPORT_ATTRIBUTION` | The attribution text. Set it to an empty string to remove it. |
| `EXPORT_LOGO_PATH` | The path to the logo image, relative to the MetacatUI root. Defaults to `/img/pdg-logo.png`. |
| `STYLE.citations.logoHeight` | The logo's height in pixels. Its width follows the image's aspect ratio. |

The logo image must be served from the same origin as MetacatUI. If it cannot be loaded, the export is still created without it.

## Troubleshooting

- **No Export Map link:** check that `showExportMap`, `showToolbar` and `showLayerList` are all `true`.
- **The scale bar is missing from the image:** the scale cannot be determined when the frame does not show the ground, for example when it shows space. Zoom in and try again.
- **A warning says parts of the image may be missing:** the map was still loading data when the time limit was reached. The file is still downloaded. Wait for the layers to finish loading and save again.
- **The resolution is lower than expected:** the output is limited by the device's graphics memory. The export panel shows the size that will be produced.
- **Credits from the on-screen map are missing:** credits shown only in the page (for example Google's) are not captured. Add an `attribution` to the layer instead.

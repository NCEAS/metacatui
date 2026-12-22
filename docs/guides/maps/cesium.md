---
layout: guide
title: Cesium map
id: cesium
toc: true
---

<div style="display:grid; grid-template-columns:1fr 2fr">

  <div>
  <p>MetacatUI uses <a href="https://github.com/CesiumGS/cesium">CesiumJS</a> to create map visualization sections in <a href="https://www.dataone.org/plus/">Portals</a> and in the <a href="/docs/CatalogSearchView.html">Catalog Search</a>. This guide summarizes the models, views, and collections that create and control the Cesium widget and the surrounding UI.</p>
  
  <p>For information on how to configure the Cesium map in portals, see <a href="{{site.url}}/guides/maps/cesium-for-portals">Cesium map for Portals</a>.</p>
  
  <p>For information on how to configure the Cesium map in the Catalog Search, see <a href="{{site.url}}/guides/catalog-view-config">Catalog Search View Guide</a>.</p>
  </div>
  <figure style="margin-top:-50px; ">
    <img src="{{site.url}}/screenshots/views/maps/MapView.png" style="width:100%; max-width:800px;"/>
    <figcaption>A screenshot of the <code>MapView</code>, which uses the <code>CesiumJS</code> library</figcaption>
  </figure>

</div>

## Enabling Cesium

To enable Cesium for portals and/or for the data catalog, set the `enableCesium` property to true in your configuration file. To enable displaying [layers from Cesium Ion](https://cesium.com/learn/ion/global-base-layers/) in maps, the `cesiumToken` property must also be set to a Cesium Ion token. Sign up for a token [here](https://ion.cesium.com/signup/). This is optional, and by default, `NaturalEarthII` imagery will be displayed, even without a Cesium token.

## Configuration

When a new Map model is created, an object with configuration options can be passed to the model, e.g. `var myMapModel = new Map(MapConfig)`.
The `MapConfig` object specifies the source of layer and terrain data to show on the map (and properties of these assets), whether UI elements like the toolbar and scalebar are rendered, and the location the map should display initially.

Complete documentation for the map configuration can be found in the [API docs `MapConfig` section]({{site.url}}/docs/MapConfig).

### Minimal example

No configuration is required to render a Cesium map, but with no config options specified, only an empty blue sphere representing the Earth in space will be rendered, along with a scalebar and a toolbar with an empty layer list. In the minimal example below, satellite imagery is rendered directly from Bing maps (thus a Cesium token is not required), and all of the extra UI elements are not rendered. The map will be positioned at the default location set in the `MapModel`.

```json
{
  "layers": [
    {
      "label": "Satellite imagery",
      "icon": "urn:uuid:77d43f50-c947-4600-889a-73c714aba54b",
      "type": "BingMapsImageryProvider",
      "cesiumOptions": {
        "key": "someBingMapsAPIKeyHere",
        "url": "https://dev.virtualearth.net"
      }
    }
  ],
  "showToolbar": false,
  "showScaleBar": false,
  "showFeatureInfo": false
}
```

### Add a Color by menu to Layer Details

Set `colorPalettes` on a layer in `layers` or `layerCategories[].layers`.
Add one [colour palette]({{site.url}}/docs/MapConfig#ColorPaletteConfig) per feature `property`.
The **Color by** menu lists the palettes in array order. Each option shows the palette's `label` or, if omitted, the property name.
The map uses the first palette when it opens and when the viewer chooses **Reset**.
If you supply just one palette, the map uses it without showing the menu.

In this example, the tileset starts with a blue **Count** scale from 0 to 100.
Choosing **Percent coverage (%)** switches the features and legend to a green scale from 0% to 10%.

```json
{
  "label": "Thaw slumps",
  "type": "Cesium3DTileset",
  "cesiumOptions": { "url": "https://example.org/tileset.json" },
  "colorPalettes": [
    {
      "property": "count",
      "label": "Count",
      "paletteType": "continuous",
      "colors": [
        { "value": 0, "color": "#deebf7" },
        { "value": 25, "color": "#9ecae1" },
        { "value": 100, "color": "#3182bd" }
      ]
    },
    {
      "property": "percent_cover",
      "label": "Percent coverage (%)",
      "paletteType": "continuous",
      "colors": [
        { "value": 0, "color": "#e5f5e0" },
        { "value": 5, "color": "#a1d99b" },
        { "value": 10, "color": "#31a354" }
      ]
    }
  ]
}
```

Palettes set the colours of vector features and 3D Tiles. For imagery, they affect only the legend.
A categorical filter can use the choices and labels from its property's palette even when the viewer colours the layer by another property.

Choosing a different **Color by** property turns the layer on, subject to its zoom range.
Like the eye in the Layers list, it keeps partial filter selections and nonzero opacity, restores cleared filters and raises 0% opacity to 50%.
Opening or searching the menu leaves visibility unchanged.
The layer remembers the viewer's choice when they close and reopen Layer Details.
Saving the map or portal keeps the original palettes and their order. It doesn't save the viewer's choice.

`colorPalettes` takes precedence over `colorPalette`. If the list is empty or property names are missing or repeated, MetacatUI logs a warning and uses `colorPalette` or the layer's usual styling.

### Layer zoom ranges

Set the camera heights in metres on each [layer]({{site.url}}/docs/MapConfig#MapAssetConfig) in `layers` or `layerCategories[].layers`.

- `minCameraHeight` is inclusive. The layer is available at or above this height.
- `maxCameraHeight` is exclusive. The layer is available below this height.

Omit either limit to leave that end open. Omit both to allow all heights. For example, set `"maxCameraHeight": 20000` on a detailed layer and `"minCameraHeight": 20000` on an overview. At exactly 20,000 m, only the overview is available.

Use numbers for the heights. If you set both limits, the minimum must be less than the maximum. A layer with an invalid range stays in the Layers list marked **Unavailable** with a crossed-out eye. Viewers can open its details, but the map skips loading the data.

The eye shows whether the layer is on or off. In lists without categories, the layer type's default icon appears beside the name. A custom `icon` replaces it once loaded. Categorized lists hide both default and custom layer icons. The funnel appears only when a filter limits a visible layer.

Status text appears below the name. Outside the zoom range, the eye turns grey and the status reads **Available when zoomed in** or **Available when zoomed out**. A crossed-out eye indicates an error. A configured notification badge stays beside the layer name in every state.

Outside its range, a layer disappears from the map and legend. The map keeps the viewer's visibility, opacity and filter settings. Only layers the viewer left on reappear when the camera returns to range.

**Zoom to layer** turns on the layer and tries to fit its full extent. If that would put the camera too high, the map centres on the extent and shows as much as the range allows. If the camera would be too low, the map zooms out until the layer is in range.

Set `cesiumOptions.rectangle` to `[west, south, east, north]` in degrees to give Zoom a destination before the data loads. With this config, a viewer above 20,000 m can zoom to the trees without downloading the GeoJSON file first.

```json
{
  "type": "GeoJsonDataSource",
  "label": "Trees",
  "maxCameraHeight": 20000,
  "cesiumOptions": {
    "data": "trees.geojson",
    "rectangle": [-123.13, 49.27, -123.1, 49.29]
  }
}
```

For vectors and 3D Tiles, the rectangle guides navigation without clipping the data. For imagery, it also limits the provider's geographic extent.

Without a rectangle, Zoom can use the imagery provider's bounds or the 3D Tiles manifest. For GeoJSON and CZML layers outside their range, Zoom stays disabled until the layer has loaded points, lines or polygons. For CZML, Zoom uses only geometry available at the time the map opened.

### Compound layers

Use a `CompoundLayer` to show one or more views of a dataset in a single Layers row. Add it to `layers` or to a category's `layers` array. The views can be ordinary imagery, vector data or 3D Tiles. They can appear together at every height, or you can give each view a [zoom range](#layer-zoom-ranges).

The portal editor lets you rename, describe or move a dataset. Edit individual views in the JSON configuration.

| Dataset field                         | Required? | Effect                                                                                                                                                                                                      |
| ------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`                                | Yes       | Use `"CompoundLayer"`.                                                                                                                                                                                      |
| `label`                               | Yes       | Give the dataset a display name.                                                                                                                                                                            |
| `layerId`                             | No        | The portal editor assigns the dataset an ID if you omit it. Use unique IDs across the map for datasets, views and standalone layers.                                                                        |
| `assets`                              | Yes       | Supply an array of one or more [layer configurations]({{site.url}}/docs/MapConfig#MapAssetConfig) in display order. Give each view a label and a source. Set its `layerId` for shared links and Viewfinder. |
| `visible`                             | No        | Defaults to `true` independently for the dataset and each view. Switching the dataset off preserves the selected views.                                                                                     |
| `opacity`                             | No        | Omit for individual sliders. Set a number from 0 to 1 for one shared slider that overrides all view opacities, including an explicit zero on a view.                                                        |
| `zoomToLayerId`                       | No        | Set to one of the dataset's view IDs. **Zoom to layer** enables that view and the dataset and uses the view's bounds and height limits. Omitting the ID or naming a view outside this dataset hides Zoom.   |
| `icon`, `notification`, `description` | No        | Describe the dataset once. Each view can also have a description.                                                                                                                                           |
| `downloadLink`, `moreInfoLink`        | No        | Supply HTTP or HTTPS links for the dataset's shared actions.                                                                                                                                                |
| `attribution`                         | No        | **Cite** combines this credit with distinct credits from all views, including hidden ones.                                                                                                                  |
| `hideInLayerList`                     | No        | Set to `true` to hide the dataset row. This leaves the map unchanged.                                                                                                                                       |

If `assets` is missing, empty or not an array, the dataset is unavailable. The same applies if any entry is not a layer object or is itself a `CompoundLayer`. Other layers remain usable.

Set styling, [Color by](#add-a-color-by-menu-to-layer-details), filters, `hideInLegend`, feature templates, custom properties and click actions on each view. An active view with a palette can have its own legend. Its filter affects only that view.

Turning off the last selected view closes the dataset eye. Turning the dataset back on restores the previous selection, or selects all views if none remain. Setting shared opacity to zero hides the dataset and keeps the selections. Raising the slider uses the chosen value. Turning it back on with the eye restores 50% if it was at zero. **Reset** restores configured selections, opacities, filter values and the first palette of each view.

#### DARTS example

This example shows one **DARTS** row in the Layers list. At 20,000 m and above, the map shows **Hex Summary**. Zoom in below 20,000 m to see **Year Outlines**. The year filter applies only to the outlines.

Copy this JSON into the portal's [mapConfig option](cesium-for-portals#how-to-configure-a-cesium-map-section-within-a-portal-document). Replace the example URLs and years with values from your data.

```json
{
  "showShareUrl": true,
  "layers": [
    {
      "type": "CompoundLayer",
      "label": "DARTS",
      "layerId": "darts",
      "assets": [
        {
          "type": "Cesium3DTileset",
          "label": "Hex Summary",
          "layerId": "darts-hex",
          "minCameraHeight": 20000,
          "cesiumOptions": { "url": "https://example.org/tileset.json" }
        },
        {
          "type": "GeoJsonDataSource",
          "label": "Year Outlines",
          "layerId": "darts-outlines",
          "maxCameraHeight": 20000,
          "cesiumOptions": { "data": "https://example.org/outlines.geojson" },
          "filters": [{ "property": "year", "allValues": [2020, 2021] }]
        }
      ]
    }
  ]
}
```

#### Shared links and Viewfinder

Use standalone layer IDs and **view IDs** in the URL's `el` parameter and each Viewfinder map action's `layerIds`. Both can select views outside the current zoom range. The map ignores dataset IDs.

A link without `el` uses the portal defaults. For layers and views with IDs, `el` switches on only those listed. An empty `el=` switches them all off. Layers and views without IDs keep their configured visibility.

Viewfinder map actions switch off all unlisted layers and views, including those without IDs.

For example, `el=darts-outlines,darts-hex` enables both views so the map can switch between them as you zoom. The URL's `f` parameter pairs each selected feature's ID with its view ID.

To select an outline, set the Viewfinder card's `featureLayerId` to `darts-outlines` and its `featureId` to the outline's ID. Include `darts-outlines` in the map action's `layerIds`.

A shared link omits the views of a switched-off dataset. Filter values, opacity and Color by choices stay in the current session. Saving the portal keeps the configured defaults.

### Detailed example

Below is an example of a detailed map configuration (descriptions have been shortened):

```json
{
  "homePosition": {
    "heading": 356,
    "height": 15375560,
    "latitude": 84.23277,
    "longitude": -106.79526,
    "pitch": -89.83940540045835,
    "roll": 0
  },
  "layers": [
    {
      "label": "Ice Wedge Polygons",
      "icon": "urn:uuid:77d43f50-c947-4600-889a-73c714aba54b",
      "type": "Cesium3DTileset",
      "visible": true,
      "description": "Ice wedges form polygonal ice networks that enclose cells of frozen...",
      "cesiumOptions": {
        "ionAssetId": "634562"
      },
      "colorPalette": {
        "colors": [
          {
            "color": "#4fffb9"
          }
        ]
      }
    },
    {
      "label": "Surface Water",
      "icon": "urn:uuid:d31ccc09-bf4b-477c-b299-d64d710f470e",
      "type": "Cesium3DTileset",
      "description": "This sub-meter resolution surface water layer was derived from the high...",
      "attribution": "Kaiser S, Grosse G, Boike J, Langer M. Monitoring the Transformation of Arctic Landscapes: Automated Shoreline Change Detection of Lakes Using Very High Resolution Imagery. Remote Sensing. 2021; 13(14):2802. https://doi.org/10.3390/rs13142802",
      "moreInfoLink": "https://doi.org/10.3390/rs13142802",
      "cesiumOptions": {
        "ionAssetId": "634566"
      },
      "colorPalette": {
        "colors": [
          {
            "color": "#33b1ff"
          }
        ]
      },
      "filters": [
        {
          "filterType": "categorical",
          "property": "year",
          "values": [2021],
          "allValues": [2019, 2020, 2021]
        }
      ]
    },
    {
      "label": "Lakes",
      "icon": "urn:uuid:d31ccc09-bf4b-477c-b299-d64d710f470e",
      "type": "Cesium3DTileset",
      "description": "The data quantify the abundance and distribution of...",
      "moreInfoLink": "https://doi.pangaea.de/10.1594/PANGAEA.922808",
      "downloadLink": "https://apgc.awi.de/dataset?tags=Lakes&product=Permafrost+Region+Disturbance&tags=Landsat",
      "attribution": "Nitze, Ingmar; Grosse, Guido; Jones, Benjamin M; Romanovsky, Vladimir E; Boike, Julia (2018): Remote sensing quantifies widespread abundance of permafrost region disturbances across the Arctic and Subarctic, Datasets. PANGAEA, https://doi.org/10.1594/PANGAEA.894755",
      "id": "https://doi.org/10.1594/PANGAEA.922808",
      "cesiumOptions": {
        "ionAssetId": "634564"
      },
      "colorPalette": {
        "paletteType": "categorical",
        "colors": [
          {
            "color": "#33b1ff"
          }
        ]
      }
    },
    {
      "label": "Biophysical Permafrost Zones",
      "icon": "urn:uuid:6277300f-d580-4a12-945d-aeb68ffab490",
      "type": "Cesium3DTileset",
      "visible": false,
      "opacity": 0.4,
      "description": "This biophysical permafrost zonation map was produced...",
      "moreInfoLink": "https://iopscience.iop.org/article/10.1088/1748-9326/ac20f3",
      "downloadLink": "https://doi.org/10.11888/Geocry.tpdc.271659",
      "attribution": "Y.Ran, Y.; M. Torre Jorgenson.; Li, X.; Jin, H.; Wu, T.; Li, R.; Cheng, G. (2021): A biophysical permafrost zonation map in the Northern Hemisphere (2000-2016). National Tibetan Plateau Data Center, https://doi.org/10.11888/Geocry.tpdc.271659",
      "cesiumOptions": {
        "ionAssetId": "634560"
      },
      "colorPalette": {
        "paletteType": "categorical",
        "property": "Type",
        "label": "Zone type",
        "colors": [
          {
            "value": "Climate-driven",
            "color": "#FF3720"
          },
          {
            "value": "Climate-driven/ecosystem-modified",
            "color": "#0370FE"
          },
          {
            "value": "Climate-driven/ecosystem protected",
            "color": "#BFD1FF"
          },
          {
            "value": "Ecosystem-driven",
            "color": "#4DE603"
          },
          {
            "value": "Ecosystem-protected",
            "color": "#267301"
          },
          {
            "color": "#ffffff"
          }
        ]
      }
    },
    {
      "label": "Satellite imagery",
      "icon": "urn:uuid:4177c2e1-3037-4964-bf00-5f13182308d9",
      "type": "IonImageryProvider",
      "description": "Global satellite imagery down to 15 cm resolution in urban areas",
      "attribution": "Data provided by Bing Maps © 2021 Microsoft Corporation",
      "moreInfoLink": "https://www.microsoft.com/maps",
      "cesiumOptions": {
        "ionAssetId": "2"
      }
    },
    {
      "label": "Some Test GeoJSON",
      "type": "GeoJsonDataSource",
      "description": "A single point specified using GeoJSON",
      "customProperties": {
        "year": {
          "type": "date",
          "property": "dateAndTime",
          "format": "YYYY"
        }
      },
      "featureTemplate": {
        "template": "story",
        "label": "year",
        "options": {
          "description": "summary"
        }
      },
      "cesiumOptions": {
        "data": {
          "type": "FeatureCollection",
          "features": [
            {
              "type": "Feature",
              "geometry": {
                "type": "Point",
                "coordinates": [102.0, 0.5]
              },
              "properties": {
                "prop0": "value0",
                "dateAndTime": "2007-03-01T13:00:00Z",
                "summary": "This is an example point!"
              }
            }
          ]
        }
      }
    }
  ],
  "terrains": [
    {
      "label": "Arctic DEM",
      "type": "CesiumTerrainProvider",
      "cesiumOptions": {
        "ionAssetId": "3956",
        "requestVertexNormals": true
      }
    }
  ],
  "showToolbar": true,
  "showScaleBar": true,
  "showFeatureInfo": true
}
```

## Views, models & collections

In the [API Docs]({{site.url}}/docs/), views, models, and collections for the map are categorized under `Views/Maps` , `Models/Maps` , `Collections/Maps` , respectively. Models that contain information about map layers and terrain data are further grouped under `Models/Maps/Assets` .

### Views

Generally, the Map views are organized such that the `CesiumWidgetView` could be easily interchanged with some other map widget: The UI views like the `LayerDetailsView` , `ScalebarView` , etc., receive data from and send updates to the Map models independent of the `CesiumWidgetView` . For example, rather than `Cesium` directly updating the longitude and latitude in the `scaleBarView`, it instead updates the `Map` model's `currentPosition` attribute. The `MapView` listens to changes in `Map` 's `currentPosition` and then updates the `ScaleBarView` accordingly. If in the future the `CesiumWidgetView` is replaced with a new map widget, it would simply need to update the `Map.currentPosition` attribute and the `ScaleBarView` would work as it did before.

<figure>
  <a href="https://github.com/NCEAS/metacatui-design/raw/main/cesium/images/cesium-view.png"><img src="https://github.com/NCEAS/metacatui-design/raw/main/cesium/images/cesium-view.png" style="width:100%; max-width:1300px"/></a>
  <figcaption>The views that build the CesiumWidget and the the UI surrounding it. From the <a href="https://github.com/NCEAS/metacatui-design">MetacatUI Design repo</a>.</figcaption>
</figure>

### Models & collections

All layer and and terrain models are extensions of the more generic `MapAsset` model, which comprises attributes that are common to most of the layer/terrain models. As with the views, models and collections are designed to be as independent from the `Cesium` widget as possible, with the exception of some of the terrain and layer models.

`MapModel.getAllLayers()` returns the rows used by the list and portal editor. `MapModel.getRenderLayers()` expands each compound into its existing child models for rendering, loading, feature lookup and legends.

#### Cesium asset models

The [ `Cesium3DTileset` ]({{site.url}}/docs/Cesium3DTileset), [ `CesiumVectorData` ]({{site.url}}/docs/CesiumVectorData), [ `CesiumImagery` ]({{site.url}}/docs/CesiumImagery), and [ `CesiumTerrain` ]({{site.url}}/docs/CesiumTerrain) asset models are very closely tied to the `Cesium` architecture. Separating these `Cesium` assets from the `CesiumWidgetView` makes it easier to write new assets in the future, and keeps the `CesiumWidgetView` from becoming too expansive.

All three of these Cesium asset models have the common `createCesiumModel()` function, which constructs the appropriate `cesiumModel` for the type, given the `cesiumOptions` set on the model. The `cesiumModel` is then used by the `CesiumWidgetView` to render the data on the map. In addition, the `type` attribute used in each of these asset models directly corresponds to the Cesium constructor function that creates the `cesiumModel` .

<figure>
  <a href="https://github.com/NCEAS/metacatui-design/raw/main/cesium/images/cesium-model.png"><img src="https://github.com/NCEAS/metacatui-design/raw/main/cesium/images/cesium-model.png" style="width:100%; max-width:1300px"/></a>
  <figcaption>The models and collections that control the cesium map. From the <a href="https://github.com/NCEAS/metacatui-design">MetacatUI Design repo</a>.</figcaption>
</figure>

## Useful links

- [CesiumJS on GitHub](https://github.com/CesiumGS/cesium)
- [CesiumJS website](https://cesium.com/platform/cesiumjs/) - Overview of Cesium, including information about Cesium Ion
- [Cesium documentation](https://cesium.com/learn/cesiumjs/ref-doc/)
- [Cesium sandcastle](https://sandcastle.cesium.com/) - For experimenting with Cesium, includes helpful examples and demos
- [TerriaJS on GitHub](https://github.com/TerriaJS/terriajs) - a large application that also uses the CesiumWidget. Although Terria uses a customized and older version of Cesium, it can serve as a good reference.
- [Planned features & known issues related to the Cesium Map in MetacatUI](https://github.com/NCEAS/metacatui/issues?q=is%3Aopen+is%3Aissue+label%3Acesium)

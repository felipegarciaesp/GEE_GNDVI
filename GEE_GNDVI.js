/**** CONFIGURACIÓN GENERAL ****/

// 1) IMPORTA TU SHAPEFILE EN GEE
// En el panel "Imports", sube tu shapefile y asegúrate de que quede
// como una variable tipo FeatureCollection.
// Ejemplo: var subcuenca = ee.FeatureCollection("users/tu_usuario/tu_asset");
//
// Si ya lo importaste manualmente desde el panel izquierdo, usa ese nombre aquí.
var subcuenca = table;   // <- CAMBIA "table" por el nombre de tu shapefile importado si corresponde

// 2) PERIODO DE ANÁLISIS
var fechaInicio = '2018-01-01';
var fechaFin    = '2018-12-31';

// 3) UMBRAL DE VEGETACIÓN PARA GNDVI
var umbralGNDVI = 0.2;

// 4) PORCENTAJE MÁXIMO DE NUBES A NIVEL DE ESCENA
var maxNubes = 20;


/**** GEOMETRÍA DE TRABAJO ****/
var roi = subcuenca.geometry();

Map.centerObject(roi, 10);
Map.addLayer(subcuenca, {color: 'red'}, 'Subcuenca');


/**** COLECCIÓN SENTINEL-2 ESA/COPERNICUS ****/
// Colección SR armonizada
var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterDate(fechaInicio, fechaFin)
  .filterBounds(roi)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', maxNubes));


/**** FUNCIÓN DE MÁSCARA DE NUBES ****/
// Usamos la banda SCL (Scene Classification Layer)
function maskS2clouds(image) {
  var scl = image.select('SCL');
  
  // Mantener píxeles válidos excluyendo:
  // 3 = cloud shadow
  // 7 = unclassified
  // 8 = cloud medium probability
  // 9 = cloud high probability
  // 10 = thin cirrus
  // 11 = snow or ice
  var mask = scl.neq(3)
    .and(scl.neq(7))
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));
  
  return image.updateMask(mask);
}


/**** FUNCIÓN PARA CALCULAR GNDVI ****/
// GNDVI = (NIR - GREEN) / (NIR + GREEN)
// En Sentinel-2:
// NIR   = B8
// GREEN = B3
function addGNDVI(image) {
  var gndvi = image.normalizedDifference(['B8', 'B3']).rename('GNDVI');
  return image.addBands(gndvi);
}


/**** PREPARAR COLECCIÓN ****/
var s2GNDVI = s2
  .map(maskS2clouds)
  .map(addGNDVI)
  .select(['GNDVI']);


/**** VISUALIZACIÓN DE EJEMPLO ****/
var primera = ee.Image(s2GNDVI.first()).clip(roi);

Map.addLayer(
  primera,
  {min: -1, max: 1, palette: ['brown', 'yellow', 'green']},
  'Primer GNDVI'
);


/**** CÁLCULO DE SUPERFICIE DE VEGETACIÓN POR FECHA ****/
// Área de píxel en m²
var pixelArea = ee.Image.pixelArea();

// Función que calcula superficie vegetada por imagen
var estadisticasPorFecha = s2GNDVI.map(function(image) {
  var gndvi = image.select('GNDVI').clip(roi);
  
  // Máscara de vegetación según umbral
  var vegetacion = gndvi.gt(umbralGNDVI);
  
  // Área de vegetación en m²
  var areaVegetacion = pixelArea.updateMask(vegetacion).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: roi,
    scale: 10,       // Sentinel-2 B3 y B8 trabajan a 10 m
    maxPixels: 1e13
  });
  
  // Área total del polígono en m²
  var areaTotal = roi.area();
  
  // Extraer valor de área vegetada
  var areaVeg_m2 = ee.Number(areaVegetacion.get('area'));
  
  // En caso de imagen sin datos válidos
  areaVeg_m2 = ee.Algorithms.If(areaVeg_m2, areaVeg_m2, 0);
  areaVeg_m2 = ee.Number(areaVeg_m2);
  
  // Convertir a hectáreas y km²
  var areaVeg_ha = areaVeg_m2.divide(10000);
  var areaVeg_km2 = areaVeg_m2.divide(1e6);
  
  // Porcentaje respecto al área total
  var porcentajeVeg = areaVeg_m2.divide(areaTotal).multiply(100);
  
  return ee.Feature(null, {
    'fecha': image.date().format('YYYY-MM-dd'),
    'timestamp': image.date().millis(),
    'gndvi_umbral': umbralGNDVI,
    'area_vegetacion_m2': areaVeg_m2,
    'area_vegetacion_ha': areaVeg_ha,
    'area_vegetacion_km2': areaVeg_km2,
    'area_total_m2': areaTotal,
    'porcentaje_vegetacion': porcentajeVeg
  });
});

// Convertir a tabla
var tablaResultados = ee.FeatureCollection(estadisticasPorFecha);

// Mostrar en consola
print('Tabla de superficie de vegetación por fecha', tablaResultados);


/**** RESUMEN DEL PERIODO COMPLETO ****/
// Opción 1: promedio temporal de GNDVI para todo el periodo
var gndviPromedio = s2GNDVI.mean().clip(roi);

Map.addLayer(
  gndviPromedio,
  {min: -1, max: 1, palette: ['brown', 'yellow', 'green']},
  'GNDVI promedio periodo'
);

// Vegetación en el promedio temporal
var vegetacionPromedio = gndviPromedio.gt(umbralGNDVI);

var areaVegetacionPeriodo = pixelArea.updateMask(vegetacionPromedio).reduceRegion({
  reducer: ee.Reducer.sum(),
  geometry: roi,
  scale: 10,
  maxPixels: 1e13
});

var areaVegPeriodo_m2 = ee.Number(areaVegetacionPeriodo.get('area'));
areaVegPeriodo_m2 = ee.Algorithms.If(areaVegPeriodo_m2, areaVegPeriodo_m2, 0);
areaVegPeriodo_m2 = ee.Number(areaVegPeriodo_m2);

var resumenPeriodo = ee.FeatureCollection([
  ee.Feature(null, {
    'fecha_inicio': fechaInicio,
    'fecha_fin': fechaFin,
    'gndvi_umbral': umbralGNDVI,
    'area_vegetacion_periodo_m2': areaVegPeriodo_m2,
    'area_vegetacion_periodo_ha': areaVegPeriodo_m2.divide(10000),
    'area_vegetacion_periodo_km2': areaVegPeriodo_m2.divide(1e6),
    'area_total_m2': roi.area(),
    'porcentaje_vegetacion_periodo': areaVegPeriodo_m2.divide(roi.area()).multiply(100)
  })
]);

print('Resumen del periodo completo', resumenPeriodo);


/**** EXPORTAR TABLA A EXCEL/CSV ****/
// En GEE normalmente se exporta como CSV.
// Luego puedes abrirlo directamente en Excel.

Export.table.toDrive({
  collection: tablaResultados,
  description: 'Superficie_vegetacion_GNDVI_por_fecha',
  fileFormat: 'CSV'
});

Export.table.toDrive({
  collection: resumenPeriodo,
  description: 'Resumen_periodo_GNDVI',
  fileFormat: 'CSV'
});
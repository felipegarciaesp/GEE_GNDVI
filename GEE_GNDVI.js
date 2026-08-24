/**** CONFIGURACIÓN GENERAL ****/

// IMPORTA TU SHAPEFILE EN GEE
var subcuenca = table;   // Cambiar si tu importación tiene otro nombre

// PERIODO DE ANÁLISIS
var fechaInicio = '2018-01-01';
var fechaFin    = '2018-12-31';

// UMBRAL DE VEGETACIÓN
var umbralGNDVI = 0.2;

// PORCENTAJE MÁXIMO DE NUBES
var maxNubes = 20;


/**** GEOMETRÍA DE TRABAJO ****/
var roi = subcuenca.geometry();

Map.centerObject(roi, 10);
Map.addLayer(subcuenca, {color: 'red'}, 'Subcuenca');


/**** COLECCIÓN SENTINEL-2 ****/
var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterDate(fechaInicio, fechaFin)
  .filterBounds(roi)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', maxNubes));


/**** MÁSCARA DE NUBES ****/
function maskS2clouds(image) {
  var scl = image.select('SCL');

  var mask = scl.neq(3)   // cloud shadow
    .and(scl.neq(7))      // unclassified
    .and(scl.neq(8))      // cloud medium probability
    .and(scl.neq(9))      // cloud high probability
    .and(scl.neq(10))     // thin cirrus
    .and(scl.neq(11));    // snow/ice

  return image.updateMask(mask);
}


/**** CÁLCULO DE GNDVI ****/
// GNDVI = (B8 - B3) / (B8 + B3)
function addGNDVI(image) {
  var gndvi = image.normalizedDifference(['B8', 'B3']).rename('GNDVI');
  return image.addBands(gndvi);
}


/**** PREPARAR COLECCIÓN ****/
var s2GNDVI = s2
  .map(maskS2clouds)
  .map(addGNDVI);


/**** FUNCIÓN PARA CALCULAR SUPERFICIE DE VEGETACIÓN POR IMAGEN ****/
var pixelArea = ee.Image.pixelArea();
var areaTotal = roi.area();

function areaVegetacionPorImagen(image) {
  var gndvi = image.select('GNDVI').clip(roi);
  var vegetacion = gndvi.gt(umbralGNDVI);

  var areaDict = pixelArea.updateMask(vegetacion).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: roi,
    scale: 10,
    maxPixels: 1e13
  });

  var areaVeg_m2 = ee.Number(areaDict.get('area'));
  areaVeg_m2 = ee.Algorithms.If(areaVeg_m2, areaVeg_m2, 0);
  areaVeg_m2 = ee.Number(areaVeg_m2);

  return ee.Feature(null, {
    'fecha': image.date().format('YYYY-MM-dd'),
    'year': image.date().get('year'),
    'month': image.date().get('month'),
    'area_vegetacion_m2': areaVeg_m2,
    'area_vegetacion_ha': areaVeg_m2.divide(10000),
    'area_vegetacion_km2': areaVeg_m2.divide(1e6),
    'porcentaje_vegetacion': areaVeg_m2.divide(areaTotal).multiply(100)
  });
}


/**** CALCULAR SUPERFICIE PARA CADA IMAGEN ****/
var porImagen = ee.FeatureCollection(s2GNDVI.map(areaVegetacionPorImagen));

print('Superficie por imagen', porImagen);


/**** GENERAR LISTA DE MESES ENTRE FECHAS ****/
var inicio = ee.Date(fechaInicio);
var fin = ee.Date(fechaFin);

var nMeses = fin.difference(inicio, 'month').round();
var listaMeses = ee.List.sequence(0, nMeses.subtract(1));


/**** PROMEDIO MENSUAL DE SUPERFICIE DE VEGETACIÓN ****/
var resumenMensual = ee.FeatureCollection(
  listaMeses.map(function(m) {
    var mesInicio = inicio.advance(m, 'month');
    var mesFin = mesInicio.advance(1, 'month');

    var coleccionMes = s2GNDVI.filterDate(mesInicio, mesFin);

    var featuresMes = ee.FeatureCollection(coleccionMes.map(areaVegetacionPorImagen));
    var nImagenes = featuresMes.size();

    var promedio_m2 = ee.Algorithms.If(
      nImagenes.gt(0),
      ee.Number(featuresMes.aggregate_mean('area_vegetacion_m2')),
      null
    );

    var promedio_ha = ee.Algorithms.If(
      nImagenes.gt(0),
      ee.Number(featuresMes.aggregate_mean('area_vegetacion_ha')),
      null
    );

    var promedio_km2 = ee.Algorithms.If(
      nImagenes.gt(0),
      ee.Number(featuresMes.aggregate_mean('area_vegetacion_km2')),
      null
    );

    var promedio_pct = ee.Algorithms.If(
      nImagenes.gt(0),
      ee.Number(featuresMes.aggregate_mean('porcentaje_vegetacion')),
      null
    );

    return ee.Feature(null, {
      'year': mesInicio.get('year'),
      'month': mesInicio.get('month'),
      'periodo': mesInicio.format('YYYY-MM'),
      'n_imagenes': nImagenes,
      'gndvi_umbral': umbralGNDVI,
      'superficie_promedio_m2': promedio_m2,
      'superficie_promedio_ha': promedio_ha,
      'superficie_promedio_km2': promedio_km2,
      'porcentaje_promedio_vegetacion': promedio_pct,
      'area_total_m2': areaTotal
    });
  })
);

print('Resumen mensual', resumenMensual);


/**** VISUALIZACIÓN OPCIONAL ****/
var gndviPromedio = s2GNDVI.select('GNDVI').mean().clip(roi);
Map.addLayer(
  gndviPromedio,
  {min: -1, max: 1, palette: ['brown', 'yellow', 'green']},
  'GNDVI promedio periodo'
);


/**** EXPORTAR TABLA MENSUAL ****/
Export.table.toDrive({
  collection: resumenMensual,
  description: 'Superficie_promedio_mensual_GNDVI',
  fileFormat: 'CSV'
});
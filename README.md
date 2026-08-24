# GEE_GNDVI

Código para calcular el índice **GNDVI** en **Google Earth Engine (GEE)** usando imágenes **Sentinel-2** y un polígono de entrada correspondiente a una **subcuenca** delimitada mediante un archivo **Shapefile**.

## Descripción general

Este script fue desarrollado para evaluar la vegetación dentro de una subcuenca específica, utilizando imágenes satelitales de la **Agencia Espacial Europea (ESA)**, particularmente la misión **Sentinel-2**.

El flujo general del script es:

1. Cargar un polígono de análisis desde un shapefile importado a Google Earth Engine.
2. Filtrar imágenes Sentinel-2 para el período de interés.
3. Enmascarar nubes usando la banda de clasificación de escena.
4. Calcular el índice **GNDVI** para cada imagen.
5. Identificar la superficie con vegetación dentro del polígono a partir de un umbral de GNDVI.
6. Exportar una tabla con la superficie de vegetación por fecha.
7. Exportar un resumen general del período analizado.

---

## Objetivo

El objetivo del código es cuantificar la **superficie de vegetación** presente dentro de una subcuenca para cada fecha disponible en la serie temporal, y también obtener un resumen del período completo.

Este tipo de análisis puede ser útil en estudios de:

- monitoreo de cobertura vegetal,
- análisis de dinámica temporal de la vegetación,
- seguimiento de subcuencas,
- evaluación territorial,
- estudios hidrológicos y ambientales.

---

## Fuente de datos satelitales

El script utiliza la colección:

`COPERNICUS/S2_SR_HARMONIZED`

Esta colección corresponde a imágenes **Sentinel-2 Surface Reflectance Harmonized**, disponibles en Google Earth Engine.

### Características relevantes

- **Misión:** Sentinel-2
- **Proveedor:** ESA / Copernicus
- **Resolución espacial usada en este análisis:** 10 metros
- **Bandas utilizadas para GNDVI:**
  - **B3** = Green
  - **B8** = NIR

---

## Cálculo del índice GNDVI

El **GNDVI** (Green Normalized Difference Vegetation Index) se calcula mediante la fórmula:

```text
GNDVI = (NIR - GREEN) / (NIR + GREEN)
```

En Sentinel-2 esto se implementa como:

```text
GNDVI = (B8 - B3) / (B8 + B3)
```

Donde:

- **B8** corresponde al infrarrojo cercano (**NIR**)
- **B3** corresponde a la banda verde (**GREEN**)

### Interpretación general

Valores más altos de GNDVI suelen asociarse con mayor vigor o presencia de vegetación fotosintéticamente activa.  
Sin embargo, la interpretación exacta depende del tipo de cobertura, época del año, condiciones atmosféricas y objetivo del estudio.

---

## Entrada requerida

Para ejecutar el script, se necesita:

### 1. Un shapefile de la subcuenca

El usuario debe importar a Google Earth Engine un archivo shapefile que delimite el área de estudio.

Ese shapefile debe quedar disponible como un objeto tipo `FeatureCollection`, por ejemplo:

```javascript
var subcuenca = table;
```

> **Importante:** en algunos casos GEE nombra automáticamente el shapefile importado como `table`.  
> Si el nombre es distinto, debe reemplazarse en el script.

### 2. Un período de análisis

El usuario debe definir:

- `fechaInicio`
- `fechaFin`

Por ejemplo:

```javascript
var fechaInicio = '2018-01-01';
var fechaFin    = '2018-12-31';
```

### 3. Un umbral de GNDVI para clasificar vegetación

Por defecto, el script usa:

```javascript
var umbralGNDVI = 0.2;
```

Esto significa que se considera vegetación todo píxel con:

```text
GNDVI > 0.2
```

> Este valor puede modificarse según el tipo de vegetación, la zona de estudio y el criterio técnico del análisis.

---

## Metodología del script

## 1. Delimitación espacial

El análisis se realiza **solamente dentro del polígono del shapefile**.  
Todas las operaciones se restringen a esa geometría.

## 2. Filtrado de imágenes

La colección Sentinel-2 se filtra por:

- rango de fechas,
- intersección espacial con la subcuenca,
- porcentaje máximo de nubes por escena.

Ejemplo:

```javascript
.filterDate(fechaInicio, fechaFin)
.filterBounds(roi)
.filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', maxNubes))
```

## 3. Enmascaramiento de nubes

Se utiliza la banda **SCL** (Scene Classification Layer) para excluir clases no deseadas, tales como:

- sombras de nubes,
- nubes de probabilidad media,
- nubes de probabilidad alta,
- cirros,
- nieve/hielo,
- píxeles no clasificados.

Esto mejora la calidad del cálculo del índice.

## 4. Cálculo de GNDVI

A cada imagen se le agrega una banda llamada `GNDVI` a partir de:

```javascript
image.normalizedDifference(['B8', 'B3']).rename('GNDVI')
```

## 5. Identificación de vegetación

Se genera una máscara binaria donde:

- `1` = vegetación
- `0` = no vegetación

usando el umbral definido:

```javascript
gndvi.gt(umbralGNDVI)
```

## 6. Cálculo de superficie

La superficie vegetada se calcula con `ee.Image.pixelArea()`, sumando únicamente los píxeles clasificados como vegetación dentro del polígono.

---

## Unidades de superficie

El script entrega resultados en tres unidades:

- **m²** = metros cuadrados
- **ha** = hectáreas
- **km²** = kilómetros cuadrados

### Conversión de unidades

- **1 ha = 10,000 m²**
- **1 km² = 1,000,000 m²**

---

## Resultados generados

El script genera dos salidas principales:

### 1. Tabla por fecha

Una tabla con la superficie de vegetación calculada para cada imagen/fecha disponible en el período analizado.

#### Campos exportados

- `fecha`: fecha de la imagen
- `timestamp`: fecha en milisegundos
- `gndvi_umbral`: umbral usado para definir vegetación
- `area_vegetacion_m2`: superficie vegetada en metros cuadrados
- `area_vegetacion_ha`: superficie vegetada en hectáreas
- `area_vegetacion_km2`: superficie vegetada en kilómetros cuadrados
- `area_total_m2`: superficie total del polígono en metros cuadrados
- `porcentaje_vegetacion`: porcentaje del polígono clasificado como vegetación

### 2. Resumen del período completo

Además, el script calcula una síntesis del período usando el **GNDVI promedio** de toda la colección.

#### Campos del resumen

- `fecha_inicio`
- `fecha_fin`
- `gndvi_umbral`
- `area_vegetacion_periodo_m2`
- `area_vegetacion_periodo_ha`
- `area_vegetacion_periodo_km2`
- `area_total_m2`
- `porcentaje_vegetacion_periodo`

---

## Exportación de resultados

La exportación se realiza desde Google Earth Engine a Google Drive mediante:

```javascript
Export.table.toDrive({
  collection: tablaResultados,
  description: 'Superficie_vegetacion_GNDVI_por_fecha',
  fileFormat: 'CSV'
});
```

y

```javascript
Export.table.toDrive({
  collection: resumenPeriodo,
  description: 'Resumen_periodo_GNDVI',
  fileFormat: 'CSV'
});
```

### Sobre el formato Excel

Google Earth Engine exporta la tabla como **CSV**.  
Este archivo puede abrirse directamente en **Microsoft Excel** o en otros programas de hoja de cálculo, y luego guardarse como `.xlsx` si se desea.

---

## Visualización en el mapa

El script también agrega capas al visor de Google Earth Engine para facilitar la interpretación:

- límite de la subcuenca,
- primer GNDVI disponible,
- GNDVI promedio del período.

Esto permite revisar visualmente el comportamiento espacial del índice dentro del área de estudio.

---

## Parámetros que se pueden modificar

El usuario puede ajustar fácilmente los siguientes parámetros:

### Fechas

```javascript
var fechaInicio = '2018-01-01';
var fechaFin    = '2018-12-31';
```

### Umbral de vegetación

```javascript
var umbralGNDVI = 0.2;
```

### Máximo porcentaje de nubes

```javascript
var maxNubes = 20;
```

Estos valores deben adaptarse según:

- la zona de estudio,
- la época del año,
- la disponibilidad de imágenes,
- el objetivo técnico del análisis.

---

## Consideraciones importantes

### 1. El resultado depende del umbral definido

La superficie de vegetación no se obtiene de manera automática “absoluta”, sino según el criterio:

```text
GNDVI > umbral
```

Por lo tanto, diferentes umbrales pueden producir diferentes superficies.

### 2. La presencia de nubes puede afectar el análisis

Aunque el script enmascara nubes con la banda SCL, en algunas escenas todavía pueden quedar píxeles problemáticos o pérdida de cobertura válida.

### 3. Puede haber múltiples imágenes por mes

Si el período es largo, la tabla final puede contener muchas filas, ya que se genera un registro por imagen.  
Si se requiere, el script puede adaptarse para generar resultados:

- mensuales,
- quincenales,
- estacionales,
- anuales.

### 4. El resumen del período usa GNDVI promedio

La superficie de vegetación del período completo se calcula a partir de la imagen promedio de GNDVI de toda la colección, no como suma directa de áreas por fecha.

### 5. La calidad del shapefile es fundamental

Si el polígono está mal definido, tiene geometrías inválidas o contiene errores topológicos, los resultados pueden verse afectados.

---

## Requisitos para usar el script

- Cuenta en **Google Earth Engine**
- Acceso al **Code Editor**
- Shapefile de la subcuenca cargado en GEE
- Permisos para exportar resultados a Google Drive

---

## Uso recomendado

Este script es apropiado como base para análisis de vegetación en subcuencas, pero se recomienda:

- validar el umbral de GNDVI según el área de estudio,
- revisar visualmente las imágenes,
- inspeccionar la calidad del enmascaramiento de nubes,
- comparar resultados con otras fuentes si el estudio requiere alta precisión.

---

## Posibles mejoras futuras

Algunas extensiones posibles del código son:

- exportar resultados mensuales en lugar de por imagen,
- calcular estadísticas adicionales del GNDVI (media, mínimo, máximo, desviación estándar),
- comparar diferentes índices de vegetación,
- aplicar filtros temporales más robustos,
- mejorar el enmascaramiento de nubes,
- exportar mapas raster además de tablas.

---

## Autor

Repositorio desarrollado para análisis de vegetación mediante Google Earth Engine y Sentinel-2.


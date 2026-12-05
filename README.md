# Revela

Editor de fotos para el móvil que se instala como una app (PWA). Funciona sin conexión y las fotos se quedan en el dispositivo.

## Funciones
- Biblioteca de fotos con ediciones guardadas y no destructivas (la original no se toca).
- Luz: exposición, contraste, altas luces, sombras, blancos, negros.
- Color: temperatura, matiz, intensidad, saturación.
- Mezcla de color: tono, saturación y luminancia de 8 colores.
- Gradación de color con ruedas para sombras, medios tonos, luces y global, con fusión y equilibrio.
- Máscaras (hasta 8 por foto), cada una con sus propios ajustes de Luz, Color y Textura: seleccionar objeto con un toque, personas, y detección de cielo, vegetación, edificios, agua, montañas y suelo con IA de comprensión de escenas (en el propio móvil), pincel, degradado lineal, degradado radial y rango de luminancia. Se pueden invertir, duplicar y retocar con pincel.
- Efectos: claridad, quitar neblina, viñeta, grano, desvanecer.
- Detalle: enfoque y reducción de ruido.
- Curva de tonos RGB y por canal.
- Recorte por proporciones, giro, volteo, enderezado y corrección de perspectiva vertical y horizontal.
- Corrector: borra manchas y objetos pequeños tocándolos; elige solo de dónde copiar (modo corregir o clonar).
- Filtros incluidos y filtros propios; copiar y pegar ajustes, también en varias fotos a la vez.
- Comparar con el original, zoom con pellizco, histograma, deshacer y rehacer.
- Exportar en JPEG o PNG a varios tamaños, directo a Fotos con la hoja de compartir.

## Instalar en iPhone
1. Abre la web de la app en **Safari**.
2. Pulsa **Compartir** y luego **Añadir a pantalla de inicio**.

## Publicar
Es una web estática sin compilación. En GitHub: Settings → Pages → Deploy from a branch → `main` / `(root)`.
Al cambiar archivos, sube el número de `CACHE` en `sw.js` para que los móviles reciban la versión nueva.

## Créditos
La detección de personas y objetos usa MediaPipe Tasks Vision y los modelos selfie_multiclass y magic_touch de Google (licencia Apache 2.0). La detección de cielo, vegetación, edificios, agua, montañas y suelo usa el modelo DeepLab v3 (MobileNetV2, ADE20K) de TensorFlow Models (Apache 2.0), convertido a ONNX y ejecutado con ONNX Runtime Web (licencia MIT). Todo va incluido en `vendor/` y `models/`.

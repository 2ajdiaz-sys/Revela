# Revela

Editor de fotos para el móvil que se instala como una app (PWA). Funciona sin conexión y las fotos se quedan en el dispositivo.

## Funciones
- Biblioteca de fotos con ediciones guardadas y no destructivas (la original no se toca).
- Luz: exposición, contraste, altas luces, sombras, blancos, negros.
- Color: temperatura, matiz, intensidad, saturación.
- Mezcla de color: tono, saturación y luminancia de 8 colores.
- Efectos: claridad, quitar neblina, viñeta, grano, desvanecer.
- Detalle: enfoque y reducción de ruido.
- Curva de tonos RGB y por canal.
- Recorte por proporciones, giro, volteo y enderezado.
- Filtros incluidos y filtros propios; copiar y pegar ajustes, también en varias fotos a la vez.
- Comparar con el original, zoom con pellizco, histograma, deshacer y rehacer.
- Exportar en JPEG o PNG a varios tamaños, directo a Fotos con la hoja de compartir.

## Instalar en iPhone
1. Abre la web de la app en **Safari**.
2. Pulsa **Compartir** y luego **Añadir a pantalla de inicio**.

## Publicar
Es una web estática sin compilación. En GitHub: Settings → Pages → Deploy from a branch → `main` / `(root)`.
Al cambiar archivos, sube el número de `CACHE` en `sw.js` para que los móviles reciban la versión nueva.

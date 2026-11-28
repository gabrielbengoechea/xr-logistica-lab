# Artigas-1 WebXR: exterior sin piezas que se atraviesan y Tierra más liviana

Alcance: solo el recorrido web (`web-dashboard/public/artigas1`). No toca Unity, el contrato de telemetría ni las texturas.

## Cómo se encontraron

Cada pieza que suma `Armado` en `js/exterior.js` se registró con la línea de código que la crea. Después se cruzaron todas contra todas con un árbol de volúmenes (three-mesh-bvh, solo para el análisis, no queda en el repo):

- piezas fijas contra piezas fijas;
- las alas solares en todo su giro;
- las dos antenas en todo el rango de acimut y elevación que recorren.

Los contactos de montaje (una pieza apoyada o abulonada sobre otra) no cuentan. Lo demás se revisó caso por caso con capturas de cámara libre.

## Qué se corrigió

| Pieza | Problema | Arreglo |
|---|---|---|
| Antena secundaria (fondo de Tacuarembó) | El plato, al girar, se metía en la tapa del módulo | Va en la punta de un brazo fijo de 0,69 m, con su colisión |
| Antena principal | La base giraba entre los conductos de la viga | Pedestal fijo de 7 cm; los conductos y el travesaño se cortan ahí |
| Viga dorsal | Su base cortaba los aros y los bulones de los módulos de 2,10 m | Menos alta: la base queda en 2,165 m, por encima de los bulones (2,156 m) |
| Aros entre módulos | Donde cambia el radio, el aro del módulo chico atravesaba la tapa anular del grande | Se corre 4 cm hacia su propio módulo |
| Aro del Nodo | Cruzaba la escotilla de la esclusa | Deja libre ese arco |
| Pasamanos de la esclusa | Cruzaban el aro amarillo de la puerta | Por fuera del aro (z 1,36 y 2,86; el de arriba a 0,80 m) |
| Anclaje del cable y señal A1 | El anclaje se metía en el aro amarillo; la señal flotaba | Anclaje sobre la puerta, entre los dos aros; señal apoyada en la puerta |
| Pasamanos del radiador | El último cruzaba el conector | Ángulos 74°, 52° y 30° |
| Panel de protección de babor | Lo atravesaba el brazo del radiador | Dividido para dejarle lugar |
| Líneas de fluido del radiador | Cruzaban las hojas en diagonal | Por fuera de los marcos (z 4,03 y 6,37) |
| Anclaje 6 | Sobre un aro | Corrido a z 4,88 |
| Conductos de la viga | Atravesaban el mástil solar, las antenas, el rastreador de estrellas y la cámara | Se cortan en cada equipo (`tramosLibres`) |
| Conductos del casco | Pasaban por adentro de los aros | A 8,5 cm del casco; las abrazaderas esquivan los aros |
| Placas de mantenimiento y accesorio de captura | Encima de un aro | Corridos entre aros |
| Cámaras laterales | La carcasa quedaba metida en el casco; una, sobre un aro | A 2,30 m del eje, con poste hasta el casco |
| Luz de navegación roja | Dentro del panel de protección | Sobre el panel |
| Bajo el Nodo | Hueco de 68 cm entre el casco abierto y la Cúpula: se veía el interior | Faldón: paredes, tapas y una placa con el hueco de la Cúpula; colisión por tramos que deja libre la Cúpula |

Quedan contactos de montaje a propósito: las alas sobre su mástil y las piezas de cada conjunto entre sí.

## Renderizado desde afuera

Se midió qué cuesta cada parte, escondiéndola de a una:

- La estación (unas 53 llamadas de dibujo y 87.000 triángulos) es barata.
- Lo caro es la Tierra: desde afuera ocupa media pantalla, y su shader leía 4 texturas y calculaba nubes y brillo en todos los píxeles.

Cambios en `js/entorno.js`, sin cambiar el aspecto:

- La capa de detalle (Uruguay y el Río de la Plata) se lee solo donde se usa. Se usa `textureGrad`, con las derivadas tomadas antes del `if`.
- La capa base se sigue leyendo siempre, fuera del `if`, para que el horizonte conserve su filtrado.
- Nubes, brillo y bruma se calculan solo dentro del disco, no en la franja de atmósfera.

Tiempo por cuadro en la PC de pruebas, sin GPU (SwiftShader, 960 × 600). **Sirve para comparar antes y después, no para saber los FPS del Quest.**

| Vista | Antes | Después |
|---|---|---|
| Estribor, 14 m | 1544 ms | 638 ms |
| Tres cuartos | 1484 ms | 712 ms |
| Desde proa | 1842 ms | 785 ms |
| Antena principal | 856 ms | 397 ms |
| Horizonte | 1747 ms | 610 ms |
| Mirando abajo, al nadir | 2288 ms | 1689 ms |
| Desde la Cúpula, adentro | 2447 ms | 1742 ms |

Comparación píxel por píxel con el shader anterior:

- Estribor, antena y horizonte: iguales.
- Las otras vistas: difieren unos cientos de píxeles en ríos de la zona de detalle. Es una diferencia leve de filtrado: el emulador no aplica el filtrado anisotrópico con `textureGrad`.

**Pendiente de mirar en el visor:** que esa zona se vea igual de nítida. Una GPU real sí aplica el filtrado anisotrópico con `textureGrad`.

También se probó y se descartó:

- Dibujar solo las caras de adelante (`FrontSide`): no cambia el tiempo de forma apreciable y arriesga caras faltantes.
- Apagar el Nodo interior desde afuera: se ve por las ventanas en vistas normales, así que se deja.

## Pruebas

- Vitest: 149, incluidas 5 nuevas en `src/artigas1/exterior.test.js` (tramos de los conductos y lugar del anclaje).
- `juego.py`: 309 de 309.
- `fisica.py`: 41 de 41.
- `vision.py`: 11 de 11.
- Lint: sin errores ni advertencias.

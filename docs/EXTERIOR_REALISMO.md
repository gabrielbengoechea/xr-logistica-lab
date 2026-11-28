# Artigas-1 WebXR: exterior más realista

Primera parte del pedido "exterior más realista + misión". Alcance: solo el recorrido web (`web-dashboard/public/artigas1`).

## Por qué se veía caricaturesco

1. **El sol era anaranjado.** Se copiaba el color del atardecer del suelo. Pero a 400 km el horizonte baja unos 20°: la estación ve el sol a ~17° y su luz no cruza la atmósfera de canto, así que llega casi blanca.
2. **La caminata pasaba a la sombra.** Con el sol de atardecer, desde el oeste, el lado de la esclusa (este) quedaba en sombra.
3. **Casi nada proyectaba sombra.** Solo los cilindros del casco, con una cuenta en el shader. En órbita, la sombra dura es lo que más da volumen.
4. **Superficies lisas y colores de juguete.** El dorso de las alas era un naranja liso, el amarillo estaba saturado y las mantas térmicas no tenían relieve.
5. **El cable de seguridad era una línea de un píxel** con una curva fija.

## Qué cambió

| Tema | Cambio | Archivo |
|---|---|---|
| Color del sol | Blanco cálido (1,0 · 0,965 · 0,915), con la explicación de la altura | `js/entorno.js` |
| Hora de la caminata | Al salir, la órbita pasa a día orbital (`FASE_EVA`), con el sol alto del lado de la esclusa. Al volver, vuelve el atardecer. Pasa con la pantalla en negro de la esclusa: preparar el traje y despresurizar lleva tiempo de órbita | `js/entorno.js`, `recorrido.js` |
| Sol y eclipse | El exterior sigue al sol de la órbita, también acelerada. Cuando la Tierra lo tapa, se apaga y solo queda el resplandor terrestre | `js/sombra.js` (`luzDelSol`), `recorrido.js` |
| Sombras | Mapa de profundidad visto desde el sol (2048², cámara ortográfica ajustada a la estación). Lo proyectan la viga, las alas, las antenas, los radiadores, los equipos y el cable. Se combina con la sombra exacta de los cascos | `js/sombra.js`, `js/exterior.js` |
| Contraste | La sombra queda casi negra, con el resplandor azulado de la Tierra (más fuerte de día) | `js/exterior.js` |
| Mantas térmicas | Arrugas y acolchado con relieve en el shader, que se apaga de lejos para no titilar | `js/exterior.js` |
| Metal y radiadores | Reflejan la Tierra de abajo y el negro del espacio, más de canto | `js/exterior.js` |
| Dorso de las alas | Kapton bronce apagado, con la huella de las celdas y las pistas del cableado | `js/exterior.js` |
| Amarillo de pasamanos y aros | Menos saturado | `js/exterior.js` |
| Cable de seguridad | Cuerda de 44 nodos con física (Verlet): inercia, ondula al frenar, se apoya sobre el casco y los equipos. Sale de un carrete que recoge lo que sobra, como en una EVA real. Recibe sol y sombra, y proyecta sombra | `js/cuerda.js`, `js/eva.js` |

## Costo

El mapa de sombra se vuelve a dibujar solo cuando cambia algo (el sol, las alas, las antenas), como mucho 5 veces por segundo. Es un pase de solo profundidad.

Medido en la PC de pruebas, sin GPU (SwiftShader, 960 × 600). **Estimación relativa, no FPS del Quest.**

| Medida | Valor |
|---|---|
| Pase de sombra | 7 llamadas de dibujo, 34.426 triángulos, ~25 ms en SwiftShader. A 5 por segundo, casi nada |
| Leer la sombra en el shader | De +1 % a +21 % por cuadro según la vista (estribor 688 → 835 ms; esclusa 467 → 472 ms) |
| Cuerda | 44 nodos × 10 iteraciones en la CPU; una malla de 264 vértices que se actualiza en cada cuadro |
| Memoria del mapa | 16 MB de profundidad + 4 MB de color |

## Pruebas

- **Vitest:** 9 nuevas en `src/artigas1/realismo-exterior.test.js`.
  - La cuerda queda fija en sus extremos y con poca holgura.
  - Tiene inercia y después se calma.
  - Rodea un cilindro en lugar de atravesarlo.
  - Se rearma recta después de un salto.
  - Luz blanca del sol.
  - Eclipse.
  - Sol de día durante la caminata.
  - La firma del mapa cambia solo cuando algo se mueve.
- **`vision.py` 11 de 11.** Al principio fallaron dos controles, y los dos detectaron problemas reales:
  - el casco a pleno sol se saturaba en blanco: se bajó la intensidad del sol;
  - aparecían parpadeos porque el traje en tercera persona hacía redibujar la sombra con cada movimiento de cabeza: se lo sacó de la lista de lo que se mueve.
- **`juego.py`:** 312 de 312.
- **`fisica.py`:** 41 de 41.
